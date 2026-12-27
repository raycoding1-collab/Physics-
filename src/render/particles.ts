import type { Splash } from '../sim/simulation';
import { Program, shaderSource, type GL, type Uniforms } from './gl';

const MAX = 2600;

/** Water droplets and mist. Purely visual, so they live here and not in the physics. */
export class Particles {
  // x y z size | vx vy vz opacity | age life drag grow
  private readonly d = new Float32Array(MAX * 12);
  private readonly gpu = new Float32Array(MAX * 8);
  private n = 0;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly program: Program;

  constructor(private gl: GL) {
    this.program = new Program(gl, 'particle', shaderSource('particle.vert.glsl'), shaderSource('particle.frag.glsl'));
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.gpu.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.bindVertexArray(null);
  }

  private spawn(x: number, y: number, z: number, size: number, vx: number, vy: number, vz: number, opacity: number, life: number, drag: number, grow: number): void {
    // When full, replace a random one.
    const i = this.n < MAX ? this.n++ : Math.floor(Math.random() * MAX);
    this.d.set([x, y, z, size, vx, vy, vz, opacity, 0, life, drag, grow], i * 12);
  }

  splash(s: Splash): void {
    const k = Math.min(1.3, s.speed / 11), r = Math.random;
    const drops = Math.floor((14 + 60 * k * k) * Math.min(1.3, 0.5 + s.size));
    for (let i = 0; i < drops; i++) {
      // A crown: outwards from the rim, mostly up, with a few high ones from the middle.
      const a = r() * Math.PI * 2, jet = r() < 0.25, out = jet ? r() * 0.8 : 1.2 + 2.6 * r() * k, up = (jet ? 3.4 + 5.5 * r() : 1.5 + 4.2 * r()) * (0.35 + 0.75 * k);
      const rim = s.size * (jet ? 0.3 * r() : 0.75 + 0.3 * r());
      this.spawn(s.x + Math.cos(a) * rim, s.y + 0.05, s.z + Math.sin(a) * rim, 0.008 + 0.022 * r() * r(),
        Math.cos(a) * out + s.vx * 0.14, up, Math.sin(a) * out + s.vz * 0.14, 0.9, 2.5, 0.25, 0);
    }
    for (let i = 0; i < 2 + 6 * k; i++) {
      const a = r() * Math.PI * 2, rim = s.size * r();
      this.spawn(s.x + Math.cos(a) * rim, s.y + 0.15, s.z + Math.sin(a) * rim, 0.12 + 0.2 * r() * k,
        Math.cos(a) * r() * 1.4, (0.7 + 2.6 * r()) * k, Math.sin(a) * r() * 1.4, -0.2, 0.35 + 0.5 * r(), 1.8, 0.7);
    }
  }

  /** Spray torn off a wave crest. */
  spray(x: number, y: number, z: number, wx: number, wz: number, strength: number): void {
    const r = Math.random;
    for (let i = 0; i < 3; i++) {
      this.spawn(x + r() - 0.5, y + 0.1, z + r() - 0.5, 0.35 + 0.5 * r(), wx * (0.35 + 0.3 * r()), 0.8 + 1.8 * r(), wz * (0.35 + 0.3 * r()), -0.2 * strength, 0.7 + 0.8 * r(), 0.5, 1.5);
      this.spawn(x + r() - 0.5, y + 0.1, z + r() - 0.5, 0.012 + 0.02 * r(), wx * (0.3 + 0.4 * r()), 1 + 2.5 * r(), wz * (0.3 + 0.4 * r()), 0.6 * strength, 1.3, 0.3, 0);
    }
  }

  update(dt: number, wx: number, wz: number, surface: (x: number, z: number) => number): void {
    const d = this.d;
    for (let i = this.n - 1; i >= 0; i--) {
      const o = i * 12, mist = d[o + 7]! < 0;
      d[o + 8]! += dt;
      const f = 1 - Math.exp(-dt * d[o + 10]!);
      d[o + 4]! += (wx - d[o + 4]!) * f; d[o + 6]! += (wz - d[o + 6]!) * f;
      d[o + 5]! -= (mist ? 2.2 : 9.81) * dt + d[o + 5]! * f * 0.5;
      d[o]! += d[o + 4]! * dt; d[o + 1]! += d[o + 5]! * dt; d[o + 2]! += d[o + 6]! * dt;
      d[o + 3]! += d[o + 11]! * dt;
      const under = d[o + 5]! < 0 && !mist && (i + Math.floor(d[o + 8]! * 60)) % 4 === 0 && d[o + 1]! < surface(d[o]!, d[o + 2]!);
      if (d[o + 8]! > d[o + 9]! || under) {
        this.n--;
        if (i < this.n) d.copyWithin(o, this.n * 12, this.n * 12 + 12);
      }
    }
  }

  draw(...u: Uniforms[]): void {
    if (!this.n) return;
    const gl = this.gl, d = this.d, g = this.gpu;
    for (let i = 0; i < this.n; i++) {
      const o = i * 12, q = i * 8, t = d[o + 8]! / d[o + 9]!;
      for (let k = 0; k < 7; k++) g[q + k] = d[o + k]!;
      g[q + 7] = d[o + 7]! * Math.min(1, t * 12) * (1 - t * t);
    }
    this.program.use(...u);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, g, 0, this.n * 8);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.n);
  }
}
