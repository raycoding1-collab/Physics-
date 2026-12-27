import { makeTexture, Program, shaderSource } from '../../src/render/gl';
import { WAVE_DEFINES } from '../../src/render/renderer';
import { makeIsland } from '../../src/sim/terrain';
import { WaveField, wavePoint } from '../../src/sim/waves';

/**
 * Runs the real waves.glsl on the GPU and compares it with the physics.
 * The physics answers "how high is the water at x, z"; the shader then has to
 * place that same bit of water at that same x, z and height.
 */
export function compareWaves() {
  const gl = document.createElement('canvas').getContext('webgl2')!;
  const terrain = makeIsland();
  const waves = new WaveField(terrain);
  const height = makeTexture(gl, { w: terrain.res, h: terrain.res, internal: gl.R32F, format: gl.RED, type: gl.FLOAT, data: terrain.data, filter: gl.NEAREST });
  const vs = shaderSource('waves.glsl', WAVE_DEFINES)
    + 'layout(location = 0) in vec2 aRest; out vec3 vOut; void main() { vOut = vec3(aRest.x, 0.0, aRest.y) + waveOffset(aRest, 0.0); }';
  const program = new Program(gl, 'probe', vs, shaderSource('depth.frag.glsl'), ['vOut']);

  const N = 400, rest = new Float32Array(N * 2), out = new Float32Array(N * 3);
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, rest.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const result = gl.createBuffer();
  gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, result);
  gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, out.byteLength, gl.DYNAMIC_READ);
  gl.enable(gl.RASTERIZER_DISCARD);

  const worst = { points: 0, height: 0, sideways: 0 };
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Calm to storm, early and after hours of running, near the shore and far out.
  for (const storm of [0, 0.25, 0.5, 0.75, 1]) for (const time of [0, 37.123, 3600.7, 86400.3]) {
    waves.set(time, storm);
    const pts = Array.from({ length: N }, (_, i) => {
      const r = i % 2 ? 110 : 700, p = wavePoint();
      const x = (rnd() - 0.5) * 2 * r, z = (rnd() - 0.5) * 2 * r;
      waves.sample(x, z, p);
      rest[i * 2] = p.rx; rest[i * 2 + 1] = p.rz;
      return { x, z, h: p.height };
    });
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, rest);
    program.use({ uWaveA: waves.uniformsA, uWaveB: waves.uniformsB, uHeight: height, uTerrainSize: terrain.size });
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, N);
    gl.endTransformFeedback();
    gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, out);
    pts.forEach((p, i) => {
      worst.points++;
      worst.height = Math.max(worst.height, Math.abs(out[i * 3 + 1]! - p.h));
      worst.sideways = Math.max(worst.sideways, Math.hypot(out[i * 3]! - p.x, out[i * 3 + 2]! - p.z));
    });
  }
  if (gl.getError()) throw new Error('WebGL error in wave probe');
  return worst;
}
