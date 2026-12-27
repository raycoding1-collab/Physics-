import type { Floater } from '../sim/buoyancy';
import type { Body } from '../sim/physics/body';
import type { Splash } from '../sim/simulation';
import { hdrTexture, Program, shaderSource, Target, type GL, type Tex, type Uniforms } from './gl';

export const FOAM_SIZE = 120; // metres covered
const TICK = 1 / 60;
const MAX_STAMPS = 256;

/**
 * Foam and ripples left by objects. The map lives in the water's rest
 * coordinates, so foam rides along with the waves.
 */
export class FoamMap {
  private maps!: [Target, Target];
  private readonly sim: Program;
  private readonly stamp: Program;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private data = new Float32Array(MAX_STAMPS * 6);
  private count = 0;
  private res = 0;
  private rest = 0;
  private lastSub = new Map<Body, number>();
  center: [number, number] = [0, 0];

  constructor(private gl: GL, private draw: (p: Program, ...u: Uniforms[]) => void, res: number) {
    this.sim = new Program(gl, 'foamsim', shaderSource('fullscreen.vert.glsl'), shaderSource('foamsim.frag.glsl'));
    this.stamp = new Program(gl, 'stamp', shaderSource('stamp.vert.glsl'), shaderSource('stamp.frag.glsl'));
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [4, 2].forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, 24, i * 16);
      gl.vertexAttribDivisor(i, 1);
    });
    gl.bindVertexArray(null);
    this.setResolution(res);
  }

  get texture(): Tex { return this.maps[0].color!; }

  setResolution(res: number): void {
    if (res === this.res) return;
    const old = this.maps, oldRes = this.res;
    this.res = res;
    const make = () => {
      const t = new Target(this.gl, hdrTexture(this.gl, res, res));
      t.bind();
      this.gl.clearColor(0, 0, 0, 1);
      this.gl.clear(this.gl.COLOR_BUFFER_BIT);
      return t;
    };
    this.maps = [make(), make()];
    if (!old) return;
    // Keep the foam that is already there.
    const gl = this.gl;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old[0].fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.maps[0].fbo);
    gl.blitFramebuffer(0, 0, oldRes, oldRes, 0, 0, res, res, gl.COLOR_BUFFER_BIT, gl.LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    old.forEach((m) => m.dispose());
  }

  private push(x: number, z: number, r: number, ring: number, foam: number, ripple: number): void {
    if (this.count >= MAX_STAMPS || Math.max(Math.abs(x - this.center[0]), Math.abs(z - this.center[1])) > FOAM_SIZE / 2) return;
    this.data.set([x, z, r, ring, foam, ripple], this.count++ * 6);
  }

  update(dt: number, focus: { x: number; z: number }, floaters: Iterable<Floater>, splashes: Splash[]): void {
    this.rest = Math.min(this.rest + dt, 4 * TICK);
    const steps = Math.floor(this.rest / TICK);
    this.rest -= steps * TICK;
    // Splashes are one-off, so they must not wait for a step that never comes.
    if (!steps && !splashes.length) return;
    const texel = FOAM_SIZE / this.res, gl = this.gl;
    const cx = Math.round(focus.x / texel) * texel, cz = Math.round(focus.z / texel) * texel;
    let shift = [(cx - this.center[0]) / FOAM_SIZE, (cz - this.center[1]) / FOAM_SIZE];
    this.center = [cx, cz];
    for (let i = 0; i < Math.max(steps, 1); i++) {
      this.maps[1].bind();
      this.draw(this.sim, { uMap: this.maps[0].color!, uShift: shift, uFade: 0.9935 });
      this.maps.reverse();
      shift = [0, 0];
    }

    this.count = 0;
    const time = Math.max(steps, 1) * TICK;
    for (const f of floaters) {
      const s = f.surface, b = f.body, prev = this.lastSub.get(b) ?? f.submerged;
      this.lastSub.set(b, f.submerged);
      if (f.submerged < 0.02 || f.submerged > 0.98 || b.p.y < s.height - b.reach * 1.5) continue;
      const long = f.points.length > 40, stations = long ? [-0.8, -0.4, 0, 0.4, 0.8] : [0];
      const wide = long ? 1.7 : b.reach * 1.2;
      for (const k of stations) {
        // Along the body's long axis.
        const ax = long ? b.shape.half.x > b.shape.half.z ? 0 : 2 : 0, h = ax ? b.shape.half.z : b.shape.half.x;
        const x = s.rx + (long ? b.r[ax]! * h * k : 0), z = s.rz + (long ? b.r[6 + ax]! * h * k : 0);
        this.push(x, z, wide, 0, Math.min(1.2, Math.max(0, f.slip - 0.4) * 0.4) * time, (prev - f.submerged) * -0.16);
      }
    }
    for (const s of splashes) {
      const k = Math.min(1, s.speed / 14);
      this.push(s.x, s.z, s.size * (1.4 + 1.3 * k), 1, 0.25 + 0.6 * k, 0);
      this.push(s.x, s.z, s.size * (1.2 + 0.6 * k), 0, 0.25 * k, -0.12 - 0.2 * k);
    }
    if (this.lastSub.size > 200) this.lastSub.clear();
    if (!this.count) return;
    this.maps[0].bind();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.stamp.use({ uCenter: this.center, uSize: FOAM_SIZE });
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * 6);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
    gl.disable(gl.BLEND);
  }
}
