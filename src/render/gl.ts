/** Thin WebGL2 helpers: programs with reflection-based uniforms, textures, render targets. */

export type GL = WebGL2RenderingContext;

export interface Tex { id: WebGLTexture; target: number; w: number; h: number }
export type UniformValue = number | boolean | ArrayLike<number> | Tex;
export type Uniforms = Record<string, UniformValue>;

const sources = import.meta.glob('./shaders/*.glsl', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export type Defines = Record<string, number | string>;

/** Loads a shader by file name and expands `#include "file"` lines (each file once). */
export function shaderSource(name: string, defines: Defines = {}): string {
  const seen = new Set<string>();
  const load = (file: string): string => {
    if (seen.has(file)) return '';
    seen.add(file);
    const src = sources[`./shaders/${file}`];
    if (src === undefined) throw new Error(`Unknown shader ${file}`);
    return src.replace(/^#include "(.+)"$/gm, (_, f: string) => load(f));
  };
  const head = ['#version 300 es', 'precision highp float;', 'precision highp int;', 'precision highp sampler2D;',
    'precision highp sampler3D;', 'precision highp sampler2DShadow;'];
  for (const [k, v] of Object.entries(defines)) head.push(`#define ${k} ${v}`);
  return head.join('\n') + '\n' + load(name);
}

interface UniformInfo { name: string; type: number; loc: WebGLUniformLocation; unit: number }

export class Program {
  readonly id: WebGLProgram;
  private readonly uniforms: UniformInfo[] = [];

  constructor(private gl: GL, readonly name: string, vs: string, fs: string, varyings?: string[]) {
    const id = gl.createProgram()!;
    const shaders = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, i) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, i ? fs : vs);
      gl.compileShader(s);
      gl.attachShader(id, s);
      return s;
    });
    if (varyings) gl.transformFeedbackVaryings(id, varyings, gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = shaders.map((s, i) => {
        const log = gl.getShaderInfoLog(s);
        if (!log) return '';
        const lines = (i ? fs : vs).split('\n');
        const bad = [...log.matchAll(/ERROR: \d+:(\d+)/g)].map((m) => `${m[1]}: ${lines[+m[1]! - 1]}`);
        return `${i ? 'fragment' : 'vertex'}: ${log}\n${bad.join('\n')}`;
      });
      throw new Error(`Shader "${name}" failed: ${gl.getProgramInfoLog(id)}\n${logs.join('\n')}`);
    }
    shaders.forEach((s) => gl.deleteShader(s));
    this.id = id;
    let unit = 0;
    const n = gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS) as number;
    gl.useProgram(id);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(id, i)!;
      const loc = gl.getUniformLocation(id, info.name);
      if (!loc) continue;
      const isSampler = info.type === gl.SAMPLER_2D || info.type === gl.SAMPLER_3D || info.type === gl.SAMPLER_2D_SHADOW;
      const u: UniformInfo = { name: info.name.replace(/\[0\]$/, ''), type: info.type, loc, unit: isSampler ? unit++ : -1 };
      if (isSampler) gl.uniform1i(loc, u.unit);
      this.uniforms.push(u);
    }
  }

  /** Binds the program and sets every active uniform found in the given sets. Later sets win. */
  use(...sets: Uniforms[]): void {
    const gl = this.gl;
    gl.useProgram(this.id);
    for (const u of this.uniforms) {
      let v: UniformValue | undefined;
      for (let i = sets.length - 1; i >= 0 && v === undefined; i--) v = sets[i]![u.name];
      if (v === undefined) throw new Error(`Uniform ${u.name} not set in shader "${this.name}"`);
      if (u.unit >= 0) {
        const t = v as Tex;
        gl.activeTexture(gl.TEXTURE0 + u.unit);
        gl.bindTexture(t.target, t.id);
        continue;
      }
      const a = v as Float32List;
      switch (u.type) {
        case gl.FLOAT: typeof v === 'number' ? gl.uniform1f(u.loc, v) : gl.uniform1fv(u.loc, a); break;
        case gl.INT: case gl.BOOL: gl.uniform1i(u.loc, Number(v)); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.loc, a); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.loc, a); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.loc, a); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.loc, false, a); break;
        default: throw new Error(`Uniform type of ${u.name} not handled`);
      }
    }
  }
}

export interface TexOptions {
  w: number; h: number;
  internal: number; format: number; type: number;
  data?: ArrayBufferView | null;
  filter?: number; min?: number;
  wrapS?: number; wrapT?: number;
  mips?: boolean; compare?: boolean;
}

export function makeTexture(gl: GL, o: TexOptions): Tex {
  const id = gl.createTexture()!;
  const T = gl.TEXTURE_2D;
  gl.bindTexture(T, id);
  const levels = o.mips ? Math.floor(Math.log2(Math.max(o.w, o.h))) + 1 : 1;
  gl.texStorage2D(T, levels, o.internal, o.w, o.h);
  if (o.data) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(T, 0, 0, 0, o.w, o.h, o.format, o.type, o.data as ArrayBufferView<ArrayBuffer>);
    if (o.mips) gl.generateMipmap(T);
  }
  const f = o.filter ?? gl.LINEAR;
  gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, f);
  gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, o.min ?? (o.mips ? gl.LINEAR_MIPMAP_LINEAR : f));
  gl.texParameteri(T, gl.TEXTURE_WRAP_S, o.wrapS ?? gl.CLAMP_TO_EDGE);
  gl.texParameteri(T, gl.TEXTURE_WRAP_T, o.wrapT ?? gl.CLAMP_TO_EDGE);
  if (o.compare) {
    gl.texParameteri(T, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(T, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  }
  return { id, target: T, w: o.w, h: o.h };
}

/** Half-float colour texture, the working format for all light. */
export const hdrTexture = (gl: GL, w: number, h: number, extra: Partial<TexOptions> = {}): Tex =>
  makeTexture(gl, { w, h, internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, ...extra });

export class Target {
  readonly fbo: WebGLFramebuffer;
  readonly w: number;
  readonly h: number;
  constructor(private gl: GL, readonly color: Tex | null, readonly depth: Tex | null = null) {
    this.fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, color.target, color.id, 0);
    else { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, depth.target, depth.id, 0);
    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (status !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
    this.w = (color ?? depth)!.w;
    this.h = (color ?? depth)!.h;
  }
  bind(): void {
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.fbo);
    this.gl.viewport(0, 0, this.w, this.h);
  }
  dispose(): void {
    this.gl.deleteFramebuffer(this.fbo);
    if (this.color) this.gl.deleteTexture(this.color.id);
    if (this.depth) this.gl.deleteTexture(this.depth.id);
  }
}
