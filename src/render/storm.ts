import { makeRng } from '../sim/math';
import { rainFallSpeed, type Strike, type WeatherState } from '../sim/weather';
import { WIND_DIR } from '../sim/waves';
import { Program, shaderSource, type GL, type Uniforms } from './gl';

const BOXES = [{ w: 13, h: 9, thick: 0.0042 }, { w: 46, h: 24, thick: 0.009 }];

/** Falling rain and lightning bolts. */
export class StormFx {
  private readonly rain: Program;
  private readonly bolt: Program;
  private readonly empty: WebGLVertexArrayObject;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private vertices = 0;
  private drawn = -1;

  constructor(private gl: GL) {
    this.rain = new Program(gl, 'rain', shaderSource('rain.vert.glsl'), shaderSource('rain.frag.glsl'));
    this.bolt = new Program(gl, 'bolt', shaderSource('bolt.vert.glsl'), shaderSource('bolt.frag.glsl'));
    this.empty = gl.createVertexArray()!;
    this.vao = gl.createVertexArray()!;
    this.buffer = gl.createBuffer()!;
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); }
    gl.bindVertexArray(null);
  }

  drawRain(w: WeatherState, drops: number, ...u: Uniforms[]): void {
    if (w.rain <= 0) return;
    const gl = this.gl, mod = (a: number, b: number) => ((a % b) + b) % b;
    gl.bindVertexArray(this.empty);
    const drift = w.wind * 0.55;
    BOXES.forEach((b, i) => {
      this.rain.use(...u, {
        uBox: [b.w, b.h, b.thick], uSeed: i * 3.7, uRainVel: [WIND_DIR.x * drift, -rainFallSpeed(w.wind), WIND_DIR.z * drift],
        uRainOffset: [mod(w.rainX, b.w), mod(w.rainY, b.h), mod(w.rainZ, b.w)],
      });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(drops * (i ? 0.7 : 0.3)));
    });
  }

  /** Jagged path from the cloud base to the sea, with side branches. */
  private build(s: Strike): void {
    const r = makeRng(s.seed), out: number[] = [];
    type P = [number, number, number];
    const quad = (a: P, b: P, t: number) => {
      const v = (p: P, q: P, side: number) => out.push(...p, side, ...q, t);
      // The far end looks back along the segment, so its sides are mirrored.
      v(a, b, -1); v(a, b, 1); v(b, a, 1);
      v(a, b, 1); v(b, a, -1); v(b, a, 1);
    };
    const path = (a: P, b: P, t: number, depth: number) => {
      const pts: P[] = [a, b];
      let amp = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 0.13;
      for (let k = 0; k < (depth ? 4 : 6); k++) {
        for (let i = pts.length - 1; i > 0; i--) {
          const p = pts[i - 1]!, q = pts[i]!;
          pts.splice(i, 0, [(p[0] + q[0]) / 2 + (r() - 0.5) * 2 * amp, (p[1] + q[1]) / 2 + (r() - 0.5) * amp * 0.5, (p[2] + q[2]) / 2 + (r() - 0.5) * 2 * amp]);
        }
        amp *= 0.52;
      }
      for (let i = 1; i < pts.length; i++) {
        quad(pts[i - 1]!, pts[i]!, t * (depth ? 1 - (0.8 * i) / pts.length : 1));
        if (depth < 2 && r() < (depth ? 0.06 : 0.1)) {
          const p = pts[i]!, l = (depth ? 90 : 240) * (0.5 + r());
          path(p, [p[0] + (r() - 0.5) * 1.5 * l, p[1] - l * (0.4 + 0.6 * r()), p[2] + (r() - 0.5) * 1.5 * l], t * 0.42, depth + 1);
        }
      }
    };
    path([s.x + (r() - 0.5) * 300, 1000, s.z + (r() - 0.5) * 300], [s.x, 0, s.z], 1, 0);
    this.vertices = out.length / 8;
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, new Float32Array(out), this.gl.DYNAMIC_DRAW);
  }

  drawBolt(strike: Strike | null, flash: number, ...u: Uniforms[]): void {
    if (!strike || flash < 0.01) return;
    if (this.drawn !== strike.seed) { this.build(strike); this.drawn = strike.seed; }
    const gl = this.gl;
    this.bolt.use(...u, { uGlow: flash * 26 });
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLES, 0, this.vertices);
  }
}
