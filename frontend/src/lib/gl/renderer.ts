// A tiny WebGL2 renderer for the dashboard's 3D charts: lit, fogged triangles
// and hairlines, plus a faint reflection of everything in the floor. No
// library: the whole thing is a couple of shaders, which keeps the bundle
// small and the GPU idle when nothing moves.
import { Geometry, LINE_STRIDE, TRI_STRIDE } from './geometry'
import type { Mat4, Vec3 } from './math'

const TRI_VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec4 aCol; in float aGlow;
uniform mat4 uVP; uniform vec3 uEye; uniform float uMirror;
out vec4 vCol; out vec3 vNrm; out float vGlow; out float vDist; out float vY;
void main() {
  vec3 p = vec3(aPos.x, aPos.y * uMirror, aPos.z);
  vCol = aCol; vNrm = vec3(aNrm.x, aNrm.y * uMirror, aNrm.z); vGlow = aGlow;
  vDist = distance(p, uEye); vY = p.y;
  gl_Position = uVP * vec4(p, 1.0);
}`

const TRI_FS = `#version 300 es
precision highp float;
in vec4 vCol; in vec3 vNrm; in float vGlow; in float vDist; in float vY;
uniform float uFogNear; uniform float uFogFar; uniform float uMirror; uniform float uReflect;
out vec4 o;
void main() {
  vec3 n = normalize(vNrm);
  vec3 L = normalize(vec3(-0.35, 0.9, 0.55));
  float diff = 0.38 + 0.62 * max(dot(n, L), 0.0);
  // A cool rim from behind so dark sides still read against black.
  float rim = pow(1.0 - abs(n.z), 3.0) * 0.12;
  vec3 rgb = vCol.rgb * mix(diff, 1.15, vGlow) + rim * vec3(0.18, 0.9, 0.92) * (1.0 - vGlow);
  float fog = smoothstep(uFogNear, uFogFar, vDist);
  float a = vCol.a * (1.0 - fog);
  if (uMirror < 0.0) a *= uReflect * (1.0 - smoothstep(0.0, 2.2, -vY));
  o = vec4(rgb * a, a);
}`

const LINE_VS = `#version 300 es
in vec3 aPos; in vec4 aCol;
uniform mat4 uVP; uniform vec3 uEye;
out vec4 vCol; out float vDist;
void main() { vCol = aCol; vDist = distance(aPos, uEye); gl_Position = uVP * vec4(aPos, 1.0); }`

const LINE_FS = `#version 300 es
precision highp float;
in vec4 vCol; in float vDist;
uniform float uFogNear; uniform float uFogFar;
out vec4 o;
void main() { float a = vCol.a * (1.0 - smoothstep(uFogNear, uFogFar, vDist)); o = vec4(vCol.rgb * a, a); }`

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const make = (type: number, src: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
    return s
  }
  const p = gl.createProgram()!
  gl.attachShader(p, make(gl.VERTEX_SHADER, vs))
  gl.attachShader(p, make(gl.FRAGMENT_SHADER, fs))
  gl.linkProgram(p)
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link')
  return p
}

export function webgl2Available(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!c.getContext('webgl2')
  } catch {
    return false
  }
}

interface Batch {
  vao: WebGLVertexArrayObject
  buf: WebGLBuffer
  count: number
}

export interface RenderOptions {
  vp: Mat4
  eye: Vec3
  fogNear: number
  fogFar: number
  /** Strength of the floor reflection, 0 = none. */
  reflect: number
}

export class Renderer {
  private gl: WebGL2RenderingContext
  private tri: WebGLProgram
  private line: WebGLProgram
  private solid: Batch
  private glass: Batch
  private lines: Batch

  private canvas: HTMLCanvasElement

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true, alpha: true })
    if (!gl) throw new Error('WebGL2 unavailable')
    this.gl = gl
    this.tri = compile(gl, TRI_VS, TRI_FS)
    this.line = compile(gl, LINE_VS, LINE_FS)
    this.solid = this.batch(this.tri, true)
    this.glass = this.batch(this.tri, true)
    this.lines = this.batch(this.line, false)
  }

  private batch(prog: WebGLProgram, tri: boolean): Batch {
    const gl = this.gl
    const vao = gl.createVertexArray()!
    const buf = gl.createBuffer()!
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    const stride = (tri ? TRI_STRIDE : LINE_STRIDE) * 4
    const attr = (name: string, size: number, offset: number) => {
      const loc = gl.getAttribLocation(prog, name)
      if (loc < 0) return
      gl.enableVertexAttribArray(loc)
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset * 4)
    }
    attr('aPos', 3, 0)
    if (tri) {
      attr('aNrm', 3, 3)
      attr('aCol', 4, 6)
      attr('aGlow', 1, 10)
    } else {
      attr('aCol', 4, 3)
    }
    gl.bindVertexArray(null)
    return { vao, buf, count: 0 }
  }

  upload(g: Geometry) {
    const gl = this.gl
    const put = (b: Batch, data: Float32Array, stride: number) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, b.buf)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
      b.count = data.length / stride
    }
    put(this.solid, g.solid.view(), TRI_STRIDE)
    put(this.glass, g.glass.view(), TRI_STRIDE)
    put(this.lines, g.lines.view(), LINE_STRIDE)
  }

  /** Match the drawing buffer to the canvas's CSS size (capped at 2× for the GPU's sake). */
  resize(): { w: number; h: number } {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const w = this.canvas.clientWidth
    const h = this.canvas.clientHeight
    const bw = Math.max(1, Math.round(w * dpr))
    const bh = Math.max(1, Math.round(h * dpr))
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw
      this.canvas.height = bh
    }
    return { w, h }
  }

  draw(o: RenderOptions) {
    const gl = this.gl
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.disable(gl.CULL_FACE)

    const triUniforms = (mirror: number) => {
      gl.useProgram(this.tri)
      gl.uniformMatrix4fv(gl.getUniformLocation(this.tri, 'uVP'), false, o.vp)
      gl.uniform3fv(gl.getUniformLocation(this.tri, 'uEye'), o.eye)
      gl.uniform1f(gl.getUniformLocation(this.tri, 'uFogNear'), o.fogNear)
      gl.uniform1f(gl.getUniformLocation(this.tri, 'uFogFar'), o.fogFar)
      gl.uniform1f(gl.getUniformLocation(this.tri, 'uMirror'), mirror)
      gl.uniform1f(gl.getUniformLocation(this.tri, 'uReflect'), o.reflect)
    }
    const drawTris = (b: Batch) => {
      if (!b.count) return
      gl.bindVertexArray(b.vao)
      gl.drawArrays(gl.TRIANGLES, 0, b.count)
    }

    // 1. The reflection under the floor: no depth, just a faint mirrored glow.
    if (o.reflect > 0) {
      gl.disable(gl.DEPTH_TEST)
      triUniforms(-1)
      drawTris(this.solid)
      drawTris(this.glass)
    }

    // 2. Lines (floor grid, axes) under everything solid.
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(false)
    if (this.lines.count) {
      gl.useProgram(this.line)
      gl.uniformMatrix4fv(gl.getUniformLocation(this.line, 'uVP'), false, o.vp)
      gl.uniform3fv(gl.getUniformLocation(this.line, 'uEye'), o.eye)
      gl.uniform1f(gl.getUniformLocation(this.line, 'uFogNear'), o.fogNear)
      gl.uniform1f(gl.getUniformLocation(this.line, 'uFogFar'), o.fogFar)
      gl.bindVertexArray(this.lines.vao)
      gl.drawArrays(gl.LINES, 0, this.lines.count)
    }

    // 3. Solids write depth; 4. translucent curtains test against them.
    triUniforms(1)
    gl.depthMask(true)
    drawTris(this.solid)
    gl.depthMask(false)
    drawTris(this.glass)
    gl.depthMask(true)
    gl.bindVertexArray(null)
  }

  dispose() {
    const gl = this.gl
    for (const b of [this.solid, this.glass, this.lines]) {
      gl.deleteBuffer(b.buf)
      gl.deleteVertexArray(b.vao)
    }
    gl.deleteProgram(this.tri)
    gl.deleteProgram(this.line)
  }
}
