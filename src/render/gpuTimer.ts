import type { GL } from './gl';

/** Measures how long the graphics card works on a frame, where the browser allows it. */
export class GpuTimer {
  private readonly ext: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null;
  private query: WebGLQuery | null = null;
  private open = false;

  constructor(private gl: GL) { this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); }

  begin(): void {
    if (!this.ext || this.query) return;
    this.query = this.gl.createQuery();
    if (!this.query) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.query);
    this.open = true;
  }

  /** Ends the measurement and returns the newest finished one in ms, if any. */
  end(): number | null {
    const gl = this.gl;
    if (!this.ext || !this.query) return null;
    if (this.open) { gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.open = false; return null; }
    if (!gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return null;
    const ns = gl.getQueryParameter(this.query, gl.QUERY_RESULT) as number, bad = gl.getParameter(this.ext.GPU_DISJOINT_EXT) as boolean;
    gl.deleteQuery(this.query);
    this.query = null;
    // Some drivers always answer zero.
    return bad || !(ns > 0) ? null : ns / 1e6;
  }
}
