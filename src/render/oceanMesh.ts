import type { CameraView } from '../app/camera';
import type { GL } from './gl';

const SECTORS = 16;
const REACH = 7000; // metres, then one last ring out to the horizon

/** Polar grid around the camera, split into sectors so parts outside the view are skipped. */
export class OceanMesh {
  readonly rings: number;
  private readonly vao: WebGLVertexArrayObject;
  private readonly buffers: WebGLBuffer[];
  private readonly perSector: number;

  constructor(private gl: GL, readonly segments: number) {
    this.rings = Math.ceil(Math.log(REACH / 0.25) / ((2 * Math.PI) / segments)) + 2;
    const cols = segments / SECTORS + 1;
    const verts = new Uint16Array(SECTORS * cols * (this.rings + 1) * 2);
    this.perSector = (cols - 1) * this.rings * 6;
    const idx = new Uint32Array(SECTORS * this.perSector);
    let v = 0, k = 0;
    for (let s = 0; s < SECTORS; s++) {
      const base = v / 2;
      for (let r = 0; r <= this.rings; r++) for (let c = 0; c < cols; c++) {
        verts[v++] = s * (cols - 1) + c;
        verts[v++] = r;
      }
      for (let r = 0; r < this.rings; r++) for (let c = 0; c < cols - 1; c++) {
        const a = base + r * cols + c, b = a + cols;
        // Alternate the diagonal so waves show no preferred direction.
        if ((r + c) & 1) idx.set([a, a + 1, b, a + 1, b + 1, b], k);
        else idx.set([a, a + 1, b + 1, a, b + 1, b], k);
        k += 6;
      }
    }
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer()!, ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.UNSIGNED_SHORT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.buffers = [vb, ib];
  }

  dispose(): void {
    this.buffers.forEach((b) => this.gl.deleteBuffer(b));
    this.gl.deleteVertexArray(this.vao);
  }

  draw(view: CameraView, waveHeight: number): void {
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    for (let s = 0; s < SECTORS; s++) {
      if (this.visible(view, s, waveHeight)) {
        gl.drawElements(gl.TRIANGLES, this.perSector, gl.UNSIGNED_INT, s * this.perSector * 4);
      }
    }
  }

  /** Tests a wedge-shaped hull, widened by how far waves can move water, against the view edges. */
  private visible(view: CameraView, s: number, h: number): boolean {
    const m = view.viewProj, w = (2 * Math.PI) / SECTORS;
    const out = [0, 0, 0, 0];
    let n = 0;
    const pad = h + 2;
    for (const [r, a] of [[pad * 3, s * w + w / 2 + Math.PI], [60000, s * w - 0.03], [60000, (s + 1) * w + 0.03]] as const) {
      const x = view.pos.x + Math.cos(a) * r, z = view.pos.z + Math.sin(a) * r;
      for (const y of [-pad, pad]) {
        const cx = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!;
        const cy = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!;
        const cw = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!;
        if (cx < -cw) out[0]!++;
        if (cx > cw) out[1]!++;
        if (cy < -cw) out[2]!++;
        if (cy > cw) out[3]!++;
        n++;
      }
    }
    return !out.some((c) => c === n);
  }
}
