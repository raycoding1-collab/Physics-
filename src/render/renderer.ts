import type { CameraView } from '../app/camera';
import type { Daylight } from '../sim/daylight';
import type { Vec3 } from '../sim/math';
import type { Body } from '../sim/physics/body';
import { NUM_WAVES, SHOAL_DEPTH, SHOAL_MIN, significantHeight, WIND_DIR, wavePoint } from '../sim/waves';
import type { Simulation } from '../sim/simulation';
import type { Scenery } from '../sim/scenery';
import type { Heightfield } from '../sim/terrain';
import { hdrTexture, makeTexture, Program, shaderSource, Target, type Defines, type GL, type Tex, type Uniforms } from './gl';
import { lookAt, multiply, ortho } from './mat4';
import { buildBoat, buildBuoy, LAMP } from './boat';
import { FoamMap, FOAM_SIZE } from './foam';
import { Particles } from './particles';
import { Batch, buildPalms, buildRocks, buildUnit, MAT, MeshBuilder, type Mesh } from './mesh';
import { OceanMesh } from './oceanMesh';
import type { Quality } from './quality';
import { Sky } from './sky';
import { StormFx } from './storm';

export const WAVE_DEFINES = { NUM_WAVES, SHOAL_MIN, SHOAL_DEPTH: `${SHOAL_DEPTH}.0` };

/** What the app hands over each frame. */
export interface FrameInput {
  view: CameraView;
  light: Daylight;
  /** Real seconds since the last frame, for effects that only live on screen. */
  dt: number;
  sim: Simulation;
  /** 1 normally, lower when the device asks for less motion. */
  flashScale: number;
}

const v3 = (v: Vec3) => [v.x, v.y, v.z];

interface Quat { x: number; y: number; z: number; w: number }

/** Position and rotation between the previous and the current physics step. */
function blendPose(b: { p: Vec3; prevP: Vec3; q: Quat; prevQ: Quat }, t: number, p: Vec3, q: Quat): void {
  p.x = b.prevP.x + (b.p.x - b.prevP.x) * t;
  p.y = b.prevP.y + (b.p.y - b.prevP.y) * t;
  p.z = b.prevP.z + (b.p.z - b.prevP.z) * t;
  const a = b.prevQ, c = b.q, s = a.x * c.x + a.y * c.y + a.z * c.z + a.w * c.w < 0 ? -1 : 1;
  q.x = a.x + (c.x * s - a.x) * t; q.y = a.y + (c.y * s - a.y) * t;
  q.z = a.z + (c.z * s - a.z) * t; q.w = a.w + (c.w * s - a.w) * t;
  const l = 1 / Math.hypot(q.x, q.y, q.z, q.w);
  q.x *= l; q.y *= l; q.z *= l; q.w *= l;
}

export class Renderer {
  private readonly emptyVao: WebGLVertexArrayObject;
  private programs = new Map<string, Program>();
  private terrainVao!: WebGLVertexArrayObject;
  private terrainCount = 0;
  private readonly heightTex: Tex;
  private readonly noiseTex: Tex;
  private readonly scenery: Mesh;
  private readonly batches: Record<'crate' | 'plank' | 'ball' | 'steel' | 'boat' | 'buoy' | 'rope', Batch>;
  private readonly foam: FoamMap;
  private readonly particles: Particles;
  private readonly storm: StormFx;
  private lamp: [number, number, number] = [0, 0, 0];
  private scene!: Target;
  private ldr!: Target;
  private bloom: Target[] = [];
  private water!: Target;
  private ocean!: OceanMesh;
  private readonly ripplesTex: Tex;
  readonly sky: Sky;
  private env!: Target;
  private shadow!: Target;
  private q!: Quality;
  width = 0;
  height = 0;

  constructor(readonly gl: GL, private terrain: Heightfield, scenery: Scenery, quality: Quality) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      throw new Error('This device cannot render to half-float textures, which the ocean needs.');
    }
    gl.getExtension('OES_texture_float_linear');
    this.emptyVao = gl.createVertexArray()!;
    this.heightTex = makeTexture(gl, {
      w: terrain.res, h: terrain.res, internal: gl.R32F, format: gl.RED, type: gl.FLOAT, data: terrain.data, filter: gl.NEAREST,
    });
    this.buildTerrain();
    const b = new MeshBuilder();
    buildPalms(b, scenery.palms);
    buildRocks(b, scenery.rocks);
    this.scenery = b.build(gl);
    const unit = (mat: number, sphere: boolean) => { const m = new MeshBuilder(); buildUnit(m, mat, sphere); return new Batch(m.build(gl)); };
    const shape = (build: (m: MeshBuilder) => void) => { const m = new MeshBuilder(); build(m); return new Batch(m.build(gl)); };
    this.batches = { crate: unit(MAT.crate, false), plank: unit(MAT.plank, false), ball: unit(MAT.ball, true), steel: unit(MAT.steel, true),
      boat: shape(buildBoat), buoy: shape(buildBuoy),
      rope: shape((m) => { m.mat = MAT.paint; m.color = [0.3, 0.24, 0.15]; m.tube([0, 0, -1], [0, 0, 1], 1, 1, 6); }),
    };
    this.foam = new FoamMap(gl, (p, ...u) => this.fullscreen(p, ...u), quality.foamMap);
    this.particles = new Particles(gl);
    this.storm = new StormFx(gl);
    this.noiseTex = this.bakeTile('noise2d', { internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE });
    this.ripplesTex = this.bakeTile('ripples', { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT });
    for (const t of [this.ripplesTex, this.noiseTex]) this.sharpen(t);
    this.sky = new Sky(gl, (p, ...u) => this.fullscreen(p, ...u), quality);
    this.setQuality(quality);
  }

  private program(name: string, vert = 'fullscreen', frag = name, defines: Defines = {}): Program {
    let p = this.programs.get(name);
    if (!p) {
      p = new Program(this.gl, name, shaderSource(`${vert}.vert.glsl`, defines), shaderSource(`${frag}.frag.glsl`, defines));
      this.programs.set(name, p);
    }
    return p;
  }

  /** Draws a repeating texture once on the GPU. */
  private bakeTile(shader: string, format: { internal: number; format: number; type: number }): Tex {
    const gl = this.gl;
    const t = new Target(gl, makeTexture(gl, { w: 512, h: 512, ...format, mips: true, wrapS: gl.REPEAT, wrapT: gl.REPEAT }));
    t.bind();
    this.fullscreen(this.program(shader));
    gl.bindTexture(gl.TEXTURE_2D, t.color!.id);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteFramebuffer(t.fbo);
    return t.color!;
  }

  /** Keeps textures crisp at shallow viewing angles. */
  private sharpen(t: Tex): void {
    const gl = this.gl, ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (!ext) return;
    gl.bindTexture(t.target, t.id);
    gl.texParameterf(t.target, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
  }

  private buildTerrain(): void {
    const gl = this.gl, n = this.terrain.res;
    const pos = new Uint16Array(n * n * 2), idx = new Uint32Array((n - 1) * (n - 1) * 6);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { pos[(j * n + i) * 2] = i; pos[(j * n + i) * 2 + 1] = j; }
    let k = 0;
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      idx.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], k);
      k += 6;
    }
    this.terrainVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.terrainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.terrainCount = idx.length;
  }

  setQuality(q: Quality): void {
    const gl = this.gl;
    if (this.q?.oceanSegments !== q.oceanSegments) {
      this.ocean?.dispose();
      this.ocean = new OceanMesh(gl, q.oceanSegments);
    }
    if (this.q) this.sky.setQuality(q);
    this.foam.setResolution(q.foamMap);
    this.q = q;
    this.env?.dispose();
    this.shadow?.dispose();
    this.env = new Target(gl, hdrTexture(gl, 512, 256, { mips: true, wrapS: gl.REPEAT }));
    this.shadow = new Target(gl, null, makeTexture(gl, {
      w: q.shadow, h: q.shadow, internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, compare: true,
    }));
    if (this.width) this.resize(this.width, this.height);
  }

  /** Size of the 3D image in pixels. The canvas scales it to the window. */
  resize(w: number, h: number): void {
    const gl = this.gl;
    this.width = w; this.height = h;
    [this.scene, this.water, this.ldr, ...this.bloom].forEach((t) => t?.dispose());
    const depth = () => makeTexture(gl, { w, h, internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, filter: gl.NEAREST });
    this.scene = new Target(gl, hdrTexture(gl, w, h), depth());
    this.water = new Target(gl, hdrTexture(gl, w, h), depth());
    this.ldr = new Target(gl, makeTexture(gl, { w, h, internal: gl.RGBA8, format: gl.RGBA, type: gl.UNSIGNED_BYTE }));
    this.bloom = [];
    for (let i = 1; i <= this.q.bloom; i++) this.bloom.push(new Target(gl, hdrTexture(gl, Math.max(2, w >> i), Math.max(2, h >> i))));
  }

  private fullscreen(p: Program, ...u: Uniforms[]): void {
    p.use(...u);
    this.gl.bindVertexArray(this.emptyVao);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
  }

  /** Wind tears spray off breaking crests near the camera. */
  private crestSpray(f: FrameInput): void {
    const w = f.sim.drawWeather;
    if (w.foam < 0.15 || !f.dt) return;
    const v = f.view, tries = Math.min(40, Math.round(700 * f.dt * w.foam)), p = this.probe;
    for (let i = 0; i < tries; i++) {
      const d = 5 + 60 * Math.random() ** 1.3, side = (Math.random() - 0.5) * 1.6 * d;
      const x = v.pos.x + v.forward.x * d + v.right.x * side, z = v.pos.z + v.forward.z * d + v.right.z * side;
      p.rx = NaN;
      f.sim.drawWaves.sample(x, z, p, 0.05);
      if (p.squeeze > 0.2 && f.sim.terrain.heightAt(x, z) < p.height) {
        this.particles.spray(x, p.height, z, WIND_DIR.x * w.wind, WIND_DIR.z * w.wind, w.foam * Math.min(1, (p.squeeze - 0.2) * 7));
      }
    }
  }
  private readonly probe = wavePoint();

  private shadowMatrix(f: FrameInput): Float32Array {
    // Cover the area in front of the camera, snapped to whole texels so shadows do not crawl.
    const half = 75, v = f.view;
    const ahead = Math.min(45, 10 + Math.max(v.pos.y, 0));
    const c = { x: v.pos.x + v.forward.x * ahead, y: 2, z: v.pos.z + v.forward.z * ahead };
    const l = f.light.lightDir;
    const up = Math.abs(l.y) > 0.99 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 };
    const basis = lookAt(l, { x: 0, y: 0, z: 0 }, up);
    const lx = basis[0]! * c.x + basis[4]! * c.y + basis[8]! * c.z;
    const ly = basis[1]! * c.x + basis[5]! * c.y + basis[9]! * c.z;
    const lz = basis[2]! * c.x + basis[6]! * c.y + basis[10]! * c.z;
    const texel = (2 * half) / this.q.shadow;
    basis[12] = -Math.round(lx / texel) * texel;
    basis[13] = -Math.round(ly / texel) * texel;
    basis[14] = -lz;
    return multiply(ortho(half, half, -160, 160), basis);
  }

  /** Places objects between their last two physics positions. */
  private placeObjects(f: FrameInput): void {
    const all = Object.values(this.batches);
    all.forEach((b) => b.begin());
    const sim = f.sim, t = sim.alpha, p = { x: 0, y: 0, z: 0 }, q = { x: 0, y: 0, z: 0, w: 1 }, s = { x: 0, y: 0, z: 0 };
    for (const o of sim.props) {
      blendPose(o, t, p, q);
      const h = o.shape.half, k = Math.max(o.life, 0.001);
      s.x = h.x * k; s.y = h.y * k; s.z = h.z * k;
      this.batches[o.kind].add(p, q, s, o.wet, o.seed);
    }
    const one = { x: 1, y: 1, z: 1 }, end = (b: Body, l: Vec3) => {
      blendPose(b, t, p, q);
      // q * l
      const ax = q.y * l.z - q.z * l.y + q.w * l.x, ay = q.z * l.x - q.x * l.z + q.w * l.y, az = q.x * l.y - q.y * l.x + q.w * l.z;
      return { x: p.x + l.x + 2 * (q.y * az - q.z * ay), y: p.y + l.y + 2 * (q.z * ax - q.x * az), z: p.z + l.z + 2 * (q.x * ay - q.y * ax) };
    };
    const r = sim.rope, a = end(sim.boat, r.la), l = end(sim.boat, LAMP);
    this.lamp = [l.x, l.y, l.z];
    this.batches.boat.add(p, q, one, 0, 0);
    const c = end(sim.buoy, r.lb);
    this.batches.buoy.add(p, q, one, 0.6, 0);
    this.placeRope(a, c, r.length);
    all.forEach((b) => b.upload());
  }

  /** A hanging rope as a chain of short straight pieces. */
  private placeRope(a: Vec3, b: Vec3, length: number): void {
    const n = 14, d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), sag = Math.sqrt(Math.max(0, length * length - d * d) * 0.375) * 0.8 + 0.05;
    const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - 4 * sag * t * (1 - t), z: a.z + (b.z - a.z) * t });
    for (let i = 0; i < n; i++) {
      const p = at(i / n), q = at((i + 1) / n), dx = q.x - p.x, dy = q.y - p.y, dz = q.z - p.z, l = Math.hypot(dx, dy, dz) || 1e-6;
      // Rotation from +z to the piece's direction.
      const w = 1 + dz / l, k = 1 / Math.sqrt((dy * dy + dx * dx) / (l * l) + w * w + 1e-9);
      this.batches.rope.add({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2, z: (p.z + q.z) / 2 },
        { x: (-dy / l) * k, y: (dx / l) * k, z: 0, w: w * k }, { x: 0.022, y: 0.022, z: l / 2 + 0.008 }, 0.5, 0);
    }
  }

  private drawObjects(): void {
    this.scenery.draw();
    for (const b of Object.values(this.batches)) b.draw();
  }

  private drawTerrain(p: Program, ...u: Uniforms[]): void {
    p.use(...u, { uHeight: this.heightTex, uTerrainSize: this.terrain.size });
    this.gl.bindVertexArray(this.terrainVao);
    this.gl.drawElements(this.gl.TRIANGLES, this.terrainCount, this.gl.UNSIGNED_INT, 0);
  }

  render(f: FrameInput): void {
    const gl = this.gl, v = f.view, sim = f.sim, w = sim.drawWeather, waves = sim.drawWaves;
    const shadowMat = this.shadowMatrix(f);
    this.placeObjects(f);
    const flash = w.flash * f.flashScale, strike = sim.weather.strike, glow = flash * 0.9 / f.light.exposure;
    const common: Uniforms = {
      uViewProj: v.viewProj, uInvViewProj: v.invViewProj, uCamPos: v3(v.pos),
      uResolution: [this.width, this.height], uClip: [v.near, v.far], uTime: sim.drawTime,
      uLightDir: v3(f.light.lightDir), uLightColor: v3(f.light.lightColor),
      uEnvMap: this.env.color!, uHaze: this.sky.hazeTex, uFog: w.fog, uWet: w.wet, uRain: w.rain, uWindDir: [WIND_DIR.x, WIND_DIR.z], uWind: w.wind, uFlash: [0.62 * glow, 0.74 * glow, glow],
      uStrike: strike ? [strike.x, 500, strike.z, glow * 1.6] : [0, 1, 0, 0],
      uSway: w.sway, uHeight: this.heightTex, uTerrainSize: this.terrain.size, uLampPos: [...this.lamp, Math.max(f.light.night, w.cloudDark * 0.8) * 3.2], uNoise: this.noiseTex,
      uShadowMap: this.shadow.depth!, uShadowMat: shadowMat, uWaterLine: 0.12 + 0.75 * w.storm,
    };

    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    const splashes = sim.takeSplashes();
    this.foam.update(f.dt, { x: v.pos.x + v.forward.x * 30, z: v.pos.z + v.forward.z * 30 }, sim.floaters.values(), splashes);
    splashes.forEach((s) => this.particles.splash(s));
    this.crestSpray(f);
    this.particles.update(f.dt, WIND_DIR.x * w.wind * 0.6, WIND_DIR.z * w.wind * 0.6, (x, z) => waves.heightAt(x, z));

    this.sky.update(common, f.light, w);

    // Sky map for reflections, ambient light and fog.
    this.env.bind();
    this.fullscreen(this.program('env'), common, this.sky.uniforms);
    gl.bindTexture(gl.TEXTURE_2D, this.env.color!.id);
    gl.generateMipmap(gl.TEXTURE_2D);

    // Shadows.
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    this.shadow.bind();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    this.drawTerrain(this.program('terrainDepth', 'terrain', 'depth'), { uMat: shadowMat });
    gl.disable(gl.CULL_FACE);
    this.program('objectDepth', 'object', 'depth').use(common, { uMat: shadowMat });
    this.drawObjects();
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // Opaque scene.
    this.scene.bind();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.drawTerrain(this.program('terrain', 'terrain'), common, { uMat: v.viewProj });
    this.program('object', 'object').use(common, { uMat: v.viewProj });
    this.drawObjects();
    gl.depthFunc(gl.LEQUAL);
    this.fullscreen(this.program('background'), common, this.sky.uniforms);
    gl.depthFunc(gl.LESS);

    // Water, on a copy so it can read what lies behind it.
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.scene.fbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.water.fbo);
    gl.blitFramebuffer(0, 0, this.width, this.height, 0, 0, this.width, this.height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    this.water.bind();
    const ocean = this.program(`ocean${this.q.ssrSteps}`, 'ocean', 'ocean', { ...WAVE_DEFINES, SSR_STEPS: this.q.ssrSteps });
    ocean.use(common, {
      uWaveA: waves.uniformsA, uWaveB: waves.uniformsB, uFoamMap: this.foam.texture, uFoamArea: [...this.foam.center, FOAM_SIZE], uSegments: this.ocean.segments, uRings: this.ocean.rings,
      uSceneColor: this.scene.color!, uSceneDepth: this.scene.depth!, uRipples: this.ripplesTex, uView: v.view,
      uDrift: w.drift, uStorm: w.storm, uFoamAmount: w.foam,
    });
    this.ocean.draw(v, significantHeight(w.storm) * 1.5);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.storm.drawRain(w, this.q.rain, common);
    this.storm.drawBolt(strike, flash / f.light.exposure, common);
    this.particles.draw(common, { uSceneDepth: this.scene.depth! });
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    this.post(this.water.color!, f);
  }

  private post(image: Tex, f: FrameInput): void {
    const gl = this.gl;
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    const blur = this.program('bloom');
    let src = image;
    for (const t of this.bloom) {
      t.bind();
      this.fullscreen(blur, { uImage: src, uUp: 0 });
      src = t.color!;
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    for (let i = this.bloom.length - 2; i >= 0; i--) {
      this.bloom[i]!.bind();
      this.fullscreen(blur, { uImage: this.bloom[i + 1]!.color!, uUp: 1 });
    }
    gl.disable(gl.BLEND);
    this.ldr.bind();
    this.fullscreen(this.program('post'), { uScene: image, uBloom: this.bloom[0]!.color!, uExposure: f.light.exposure, uBloomAmount: 0.07, uTime: f.sim.drawTime });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.fullscreen(this.program('fxaa'), { uImage: this.ldr.color! });
  }
}
