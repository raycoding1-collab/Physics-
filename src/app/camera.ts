import { clamp, type Vec3 } from '../sim/math';
import { invert, lookAt, multiply, perspective, type Mat4 } from '../render/mat4';

export type CameraMode = 'orbit' | 'fly';

export interface CameraView {
  pos: Vec3; forward: Vec3; right: Vec3; up: Vec3;
  view: Mat4; proj: Mat4; viewProj: Mat4; invViewProj: Mat4;
  fovY: number; aspect: number; near: number; far: number;
}

const NEAR = 0.2, FAR = 60000;

/** Orbit and free-fly camera. Input sets targets; the camera eases towards them. */
export class Camera {
  mode: CameraMode = 'orbit';
  target: Vec3 = { x: 22.5, y: 1.3, z: 84 };
  yaw = 0.22; pitch = 0.15; dist = 16;
  pos: Vec3 = { x: 0, y: 0, z: 0 };
  /** Orbit centre drifts along with the boat until the user moves it. */
  follow = true;
  private anchor: Vec3 | null = null;
  /** Held movement keys, -1..1 per axis: strafe, rise, forward. */
  move = { x: 0, y: 0, z: 0, fast: false };

  private cur = { yaw: this.yaw, pitch: this.pitch, dist: this.dist, target: { ...this.target } };
  private flyPos: Vec3 = { x: 0, y: 0, z: 0 };
  private vel: Vec3 = { x: 0, y: 0, z: 0 };

  constructor() { this.placeOrbit(); }

  /** Unit vector the camera looks along. Yaw 0 looks towards -Z. */
  private dir(): Vec3 {
    const { yaw, pitch } = this.cur, c = Math.cos(pitch);
    return { x: -Math.sin(yaw) * c, y: -Math.sin(pitch), z: -Math.cos(yaw) * c };
  }

  private placeOrbit(): void {
    const d = this.dir(), t = this.cur.target, r = this.cur.dist;
    this.pos = { x: t.x - d.x * r, y: t.y - d.y * r, z: t.z - d.z * r };
  }

  setMode(mode: CameraMode): void {
    if (mode === this.mode) return;
    if (mode === 'fly') {
      this.flyPos = { ...this.pos };
      this.vel = { x: 0, y: 0, z: 0 };
    } else {
      // Keep the view: orbit around a point in front of the camera.
      const d = this.dir();
      const r = clamp(d.y < -0.05 ? this.pos.y / -d.y : 30, 6, 60);
      this.dist = this.cur.dist = r;
      this.target = { x: this.pos.x + d.x * r, y: this.pos.y + d.y * r, z: this.pos.z + d.z * r };
      this.cur.target = { ...this.target };
    }
    this.mode = mode;
  }

  snap(): void {
    Object.assign(this.cur, { yaw: this.yaw, pitch: this.pitch, dist: this.dist, target: { ...this.target } });
    if (this.mode === 'orbit') this.placeOrbit();
  }

  /** Drag in pixels. */
  rotate(dx: number, dy: number): void {
    const s = this.mode === 'orbit' ? 0.005 : 0.0035;
    this.yaw -= dx * s;
    this.pitch = clamp(this.pitch + dy * s, this.mode === 'orbit' ? -0.35 : -1.5, 1.5);
  }

  /** Pan in pixels. */
  pan(dx: number, dy: number): void {
    const s = (this.mode === 'orbit' ? this.dist : 20) * 0.0016;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const mx = -dx * s, mz = -dy * s;
    this.follow = false;
    const p = this.mode === 'orbit' ? this.target : this.flyPos;
    p.x += mx * cy + mz * sy;
    p.z += -mx * sy + mz * cy;
    if (this.mode === 'orbit') {
      p.x = clamp(p.x, -400, 400); p.z = clamp(p.z, -400, 400);
    }
  }

  /** factor < 1 moves closer. */
  zoom(factor: number): void {
    if (this.mode === 'orbit') this.dist = clamp(this.dist * factor, 4, 350);
    else {
      const d = this.dir(), k = -Math.log(factor) * 25;
      this.flyPos.x += d.x * k; this.flyPos.y += d.y * k; this.flyPos.z += d.z * k;
    }
  }

  /** Moves the orbit centre with something that drifts, smoothly enough not to cause seasickness. */
  track(p: Vec3, dt: number): void {
    if (!this.follow || this.mode !== 'orbit') { this.anchor = null; return; }
    if (this.move.x || this.move.z) this.follow = false;
    if (!this.anchor) { this.anchor = { ...p }; return; }
    const k = 1 - Math.exp(-dt * 0.9);
    for (const c of ['x', 'y', 'z'] as const) {
      const d = (p[c] - this.anchor[c]) * k * (c === 'y' ? 0.5 : 1);
      this.anchor[c] += d;
      this.target[c] += d;
    }
  }

  /** `floor` is the lowest allowed camera height at a position. */
  update(dt: number, floor: (x: number, z: number) => number): void {
    const k = 1 - Math.exp(-dt * 12), c = this.cur;
    c.yaw += (this.yaw - c.yaw) * k;
    c.pitch += (this.pitch - c.pitch) * k;
    c.dist += (this.dist - c.dist) * k;
    const d = this.dir(), m = this.move;
    const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw);
    if (this.mode === 'orbit') {
      // Movement keys slide the orbit centre.
      const s = this.dist * 0.9 * dt * (m.fast ? 3 : 1);
      this.target.x += (m.x * cy - m.z * sy) * s;
      this.target.z += (-m.x * sy - m.z * cy) * s;
      this.dist = clamp(this.dist * Math.exp(m.y * dt), 4, 350);
      c.target.x += (this.target.x - c.target.x) * k;
      c.target.y += (this.target.y - c.target.y) * k;
      c.target.z += (this.target.z - c.target.z) * k;
      this.placeOrbit();
    } else {
      const s = m.fast ? 60 : 14, e = 1 - Math.exp(-dt * 7), v = this.vel;
      v.x += ((d.x * m.z + cy * m.x) * s - v.x) * e;
      v.y += ((d.y * m.z + m.y) * s - v.y) * e;
      v.z += ((d.z * m.z - sy * m.x) * s - v.z) * e;
      const p = this.flyPos;
      p.x = clamp(p.x + v.x * dt, -2000, 2000);
      p.z = clamp(p.z + v.z * dt, -2000, 2000);
      p.y = clamp(p.y + v.y * dt, floor(p.x, p.z), 600);
      this.pos = { ...p };
    }
    // Soft floor: the camera rides up over waves rather than cutting through them.
    const f = floor(this.pos.x, this.pos.z), h = this.pos.y - f;
    this.pos.y = f + (h + Math.sqrt(h * h + 0.16)) * 0.5;
  }

  view(aspect: number): CameraView {
    // Widen the vertical angle on narrow screens so portrait phones still see the scene.
    const fovY = aspect > 1 ? 0.87 : clamp(0.87 / Math.sqrt(aspect), 0.87, 1.2);
    const forward = this.dir();
    const right = { x: Math.cos(this.cur.yaw), y: 0, z: -Math.sin(this.cur.yaw) };
    const up = {
      x: right.y * forward.z - right.z * forward.y,
      y: right.z * forward.x - right.x * forward.z,
      z: right.x * forward.y - right.y * forward.x,
    };
    const at = { x: this.pos.x + forward.x, y: this.pos.y + forward.y, z: this.pos.z + forward.z };
    const view = lookAt(this.pos, at, up);
    const proj = perspective(fovY, aspect, NEAR, FAR);
    const viewProj = multiply(proj, view);
    return { pos: { ...this.pos }, forward, right, up, view, proj, viewProj, invViewProj: invert(viewProj), fovY, aspect, near: NEAR, far: FAR };
  }
}
