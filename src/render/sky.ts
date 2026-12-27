import type { Daylight } from '../sim/daylight';
import { MOON_POWER, SUN_POWER } from '../sim/daylight';
import type { WeatherState } from '../sim/weather';
import { hdrTexture, Program, shaderSource, Target, type GL, type Tex, type Uniforms } from './gl';
import type { Quality } from './quality';

const N3 = 64;
const v3 = (v: { x: number; y: number; z: number }) => [v.x, v.y, v.z];

/**
 * Sky and clouds as a map of the upper half of the sky. Clouds are traced a
 * sixteenth of the map at a time and blended over a few rounds. Because the map
 * is fixed to directions, turning the camera never smears or ghosts them.
 */
export class Sky {
  private readonly lut: Target;
  private readonly haze: Target;
  private readonly pHaze: Program;
  private readonly noise: Tex;
  private maps!: [Target, Target];
  private trace!: Target;
  private frame = 0;
  /** Extra parts to refresh on the next frame. */
  pending = 0;
  private readonly pLut: Program;
  private pClouds!: Program;
  private readonly cloudPrograms = new Map<number, Program>();
  private readonly pMerge: Program;
  get hazeTex(): Tex { return this.haze.color!; }
  /** Uniforms for shaders that include sky.glsl. */
  uniforms: Uniforms = {};

  constructor(private gl: GL, private draw: (p: Program, ...u: Uniforms[]) => void, q: Quality) {
    const vs = shaderSource('fullscreen.vert.glsl');
    this.pLut = new Program(gl, 'skylut', vs, shaderSource('skylut.frag.glsl'));
    this.pMerge = new Program(gl, 'cloudmerge', vs, shaderSource('cloudmerge.frag.glsl'));
    this.lut = new Target(gl, hdrTexture(gl, 192, 96, { wrapS: gl.REPEAT }));
    this.pHaze = new Program(gl, 'haze', vs, shaderSource('haze.frag.glsl'));
    this.haze = new Target(gl, hdrTexture(gl, 64, 1, { wrapS: gl.REPEAT }));
    this.noise = this.makeNoise(vs);
    this.setQuality(q);
  }

  private makeNoise(vs: string): Tex {
    const gl = this.gl;
    const id = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, id);
    gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, N3, N3, N3);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const p = new Program(gl, 'noise3d', vs, shaderSource('noise3d.frag.glsl'));
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, N3, N3);
    for (let z = 0; z < N3; z++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, id, 0, z);
      this.draw(p, { uSlice: (z + 0.5) / N3 });
    }
    gl.deleteFramebuffer(fbo);
    return { id, target: gl.TEXTURE_3D, w: N3, h: N3 };
  }

  setQuality(q: Quality): void {
    const gl = this.gl;
    this.maps?.forEach((m) => m.dispose());
    this.trace?.dispose();
    const map = () => new Target(gl, hdrTexture(gl, q.cloudW, q.cloudH, { wrapS: gl.REPEAT }));
    this.maps = [map(), map()];
    this.trace = new Target(gl, hdrTexture(gl, q.cloudW / 4, q.cloudH / 4, { filter: gl.NEAREST }));
    let p = this.cloudPrograms.get(q.cloudSteps);
    if (!p) {
      p = new Program(gl, 'clouds', shaderSource('fullscreen.vert.glsl'), shaderSource('clouds.frag.glsl', { CLOUD_STEPS: q.cloudSteps }));
      this.cloudPrograms.set(q.cloudSteps, p);
    }
    this.pClouds = p;
    this.frame = 0;
  }

  update(common: Uniforms, d: Daylight, w: WeatherState): void {
    const sky: Uniforms = { uSunDir: v3(d.sunDir), uMoonDir: v3(d.moonDir), uPower: [SUN_POWER, MOON_POWER], uNight: d.night };
    this.lut.bind();
    this.draw(this.pLut, common, sky);
    // Fill the whole map on the first frame, then refresh one part per frame.
    const first = this.frame === 0;
    if (first) for (let i = 0; i < 16; i++) this.refresh(common, d, w, 1);
    for (let i = 0; i <= this.pending; i++) this.refresh(common, d, w, 0.4);
    this.pending = 0;
    this.uniforms = { ...sky, uSky: this.lut.color!, uClouds: this.maps[0].color! };
    this.haze.bind();
    this.draw(this.pHaze, common, this.uniforms);
  }

  private refresh(common: Uniforms, d: Daylight, w: WeatherState, blend: number): void {
    // Spread-out order, so neighbours are not refreshed one after another.
    const i = (this.frame * 5) % 16, x = i & 3, y = ((i >> 2) + (i & 1) * 2) & 3;
    const cell = [x, y], map = this.maps[0];
    this.trace.bind();
    this.draw(this.pClouds, common, {
      uNoise3: this.noise, uSky: this.lut.color!, uMapSize: [map.w, map.h], uCell: cell, uFrame: Math.floor(this.frame / 16),
      uCloudLight: v3(d.cloudLight), uCloud: [w.cloudX, w.cloudZ, w.cloudCover, w.cloudDensity], uCloudDark: w.cloudDark,
    });
    this.maps[1].bind();
    this.draw(this.pMerge, { uHistory: map.color!, uTrace: this.trace.color!, uCell: cell, uBlend: blend });
    this.maps.reverse();
    this.frame++;
  }
}
