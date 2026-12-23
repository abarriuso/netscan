// A small WebGL2 renderer for the 3D charts: lit blocks, translucent curtains,
// strokes a fixed number of pixels wide (some with a pulse of light running
// along them), depth fog and a faint reflection in the floor. Two shaders and
// no library.
import { STROKE_LAYOUT, TRI_LAYOUT, type Geometry } from './geometry'
import type { Mat4, Vec3 } from './math'
import type { Size } from './camera'

const TRI_VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec4 aCol; in float aGlow;
uniform mat4 uVP; uniform vec3 uEye; uniform float uMirror;
out vec4 vCol; out vec3 vNrm; out float vGlow; out float vDist; out float vDepth;
void main() {
  vec3 p = vec3(aPos.x, aPos.y * uMirror, aPos.z);
  vCol = aCol; vNrm = vec3(aNrm.x, aNrm.y * uMirror, aNrm.z); vGlow = aGlow;
  vDist = distance(p, uEye); vDepth = -p.y;
  gl_Position = uVP * vec4(p, 1.0);
}`

const TRI_FS = `#version 300 es
precision highp float;
in vec4 vCol; in vec3 vNrm; in float vGlow; in float vDist; in float vDepth;
uniform vec2 uFog; uniform float uMirror; uniform float uReflect;
out vec4 o;
void main() {
  float lit = 0.4 + 0.6 * max(dot(normalize(vNrm), normalize(vec3(-0.35, 0.9, 0.55))), 0.0);
  float a = vCol.a * (1.0 - smoothstep(uFog.x, uFog.y, vDist));
  if (uMirror < 0.0) a *= uReflect * (1.0 - smoothstep(0.0, 2.0, vDepth));
  o = vec4(vCol.rgb * mix(lit, 1.1, vGlow) * a, a);
}`

// Each stroke vertex steps sideways by half the width, in pixels, plus half a
// pixel that the fragment shader fades out: smooth edges at any angle.
const STROKE_VS = `#version 300 es
in vec3 aPos; in vec3 aDir; in vec4 aCol; in vec2 aSide; in vec3 aFlow;
uniform mat4 uVP; uniform vec3 uEye; uniform vec2 uSize;
out vec4 vCol; out vec3 vFlow; out float vSide; out float vHalf; out float vDist;
void main() {
  vec4 p = uVP * vec4(aPos, 1.0);
  vec4 q = uVP * vec4(aPos + aDir, 1.0);
  vec2 along = (q.xy / q.w - p.xy / p.w) * uSize;
  vec2 across = normalize(vec2(-along.y, along.x) + vec2(1e-9));
  vHalf = aSide.y * 0.5; vSide = aSide.x * (vHalf + 0.5);
  p.xy += across * vSide * 2.0 / uSize * p.w;
  vCol = aCol; vFlow = aFlow; vDist = distance(aPos, uEye);
  gl_Position = p;
}`

const STROKE_FS = `#version 300 es
precision highp float;
in vec4 vCol; in vec3 vFlow; in float vSide; in float vHalf; in float vDist;
uniform vec2 uFog; uniform float uTime;
out vec4 o;
void main() {
  float a = vCol.a * clamp(vHalf + 0.5 - abs(vSide), 0.0, 1.0) * (1.0 - smoothstep(uFog.x, uFog.y, vDist));
  if (vFlow.y > 0.0 && uTime > 0.0) {
    float behind = fract(uTime * vFlow.y + vFlow.z - vFlow.x);
    a = min(1.0, a * (0.7 + 4.0 * exp(-behind * 16.0)));
  }
  o = vec4(vCol.rgb * a, a);
}`

export function webgl2Available(): boolean {
  try {
    return !!document.createElement('canvas').getContext('webgl2')
  } catch {
    return false
  }
}

/** A linked program with its uniforms looked up once. */
class Program {
  readonly handle: WebGLProgram
  private readonly gl: WebGL2RenderingContext
  private readonly uniforms = new Map<string, WebGLUniformLocation>()

  constructor(gl: WebGL2RenderingContext, vs: string, fs: string) {
    this.gl = gl
    this.handle = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'shader')
      gl.attachShader(this.handle, shader)
      gl.deleteShader(shader) // it goes when the program does
    }
    gl.linkProgram(this.handle)
    if (!gl.getProgramParameter(this.handle, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(this.handle) ?? 'link')
    const count = gl.getProgramParameter(this.handle, gl.ACTIVE_UNIFORMS) as number
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(this.handle, i)!
      this.uniforms.set(name, gl.getUniformLocation(this.handle, name)!)
    }
  }

  use(values: Record<string, number | Vec3 | [number, number] | Mat4>) {
    this.gl.useProgram(this.handle)
    for (const [name, v] of Object.entries(values)) {
      const at = this.uniforms.get(name)
      if (!at) continue
      if (typeof v === 'number') this.gl.uniform1f(at, v)
      else if (v.length === 2) this.gl.uniform2f(at, v[0], v[1])
      else if (v.length === 3) this.gl.uniform3f(at, v[0], v[1], v[2])
      else this.gl.uniformMatrix4fv(at, false, v as Mat4)
    }
  }
}

/** A vertex buffer laid out for a program. */
class Batch {
  private readonly gl: WebGL2RenderingContext
  private readonly vao: WebGLVertexArrayObject
  private readonly buffer: WebGLBuffer
  private readonly stride: number
  private count = 0

  constructor(gl: WebGL2RenderingContext, program: Program, layout: Record<string, number>) {
    this.gl = gl
    this.vao = gl.createVertexArray()!
    this.buffer = gl.createBuffer()!
    this.stride = Object.values(layout).reduce((a, b) => a + b, 0)
    gl.bindVertexArray(this.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    let offset = 0
    for (const [name, size] of Object.entries(layout)) {
      const at = gl.getAttribLocation(program.handle, name)
      gl.enableVertexAttribArray(at)
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, this.stride * 4, offset * 4)
      offset += size
    }
    gl.bindVertexArray(null)
  }

  upload(data: Float32Array) {
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.buffer)
    this.gl.bufferData(this.gl.ARRAY_BUFFER, data, this.gl.DYNAMIC_DRAW)
    this.count = data.length / this.stride
  }

  draw() {
    if (!this.count) return
    this.gl.bindVertexArray(this.vao)
    this.gl.drawArrays(this.gl.TRIANGLES, 0, this.count)
  }

  dispose() {
    this.gl.deleteBuffer(this.buffer)
    this.gl.deleteVertexArray(this.vao)
  }
}

export interface DrawOptions {
  vp: Mat4
  eye: Vec3
  /** Distances from the eye where things start to fade and where they are gone. */
  fog: [number, number]
  /** Strength of the floor's reflection, 0..1. */
  reflect: number
  /** Seconds, for the pulses; 0 leaves them out. */
  time: number
}

export class Renderer {
  private readonly canvas: HTMLCanvasElement
  private readonly gl: WebGL2RenderingContext
  private readonly tri: Program
  private readonly stroke: Program
  private readonly solid: Batch
  private readonly glass: Batch
  private readonly strokes: Batch

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, premultipliedAlpha: true })
    if (!gl) throw new Error('WebGL2 unavailable')
    this.canvas = canvas
    this.gl = gl
    this.tri = new Program(gl, TRI_VS, TRI_FS)
    this.stroke = new Program(gl, STROKE_VS, STROKE_FS)
    this.solid = new Batch(gl, this.tri, TRI_LAYOUT)
    this.glass = new Batch(gl, this.tri, TRI_LAYOUT)
    this.strokes = new Batch(gl, this.stroke, STROKE_LAYOUT)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.depthFunc(gl.LEQUAL)
    // Solids sit a hair behind their own outlines and the floor's lines.
    gl.polygonOffset(1, 1)
  }

  upload(g: Geometry) {
    this.solid.upload(g.solid.view())
    this.glass.upload(g.glass.view())
    this.strokes.upload(g.strokes.view())
  }

  /** Match the drawing buffer to the canvas's size on the page (2× at most, for the GPU's sake). */
  resize({ w, h }: Size) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const [bw, bh] = [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))]
    if (this.canvas.width === bw && this.canvas.height === bh) return
    this.canvas.width = bw
    this.canvas.height = bh
  }

  draw({ vp, eye, fog, reflect, time }: DrawOptions, size: Size) {
    const { gl } = this
    gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    const shared = { uVP: vp, uEye: eye, uFog: fog }

    // 1. The reflection, under everything and without depth.
    if (reflect > 0) {
      gl.disable(gl.DEPTH_TEST)
      this.tri.use({ ...shared, uMirror: -1, uReflect: reflect })
      this.solid.draw()
      this.glass.draw()
    }
    // 2. Solids, the only ones that hide what is behind them.
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.POLYGON_OFFSET_FILL)
    this.tri.use({ ...shared, uMirror: 1 })
    this.solid.draw()
    gl.disable(gl.POLYGON_OFFSET_FILL)
    // 3. Translucent things and strokes: tested against the solids only.
    gl.depthMask(false)
    this.glass.draw()
    this.stroke.use({ ...shared, uSize: [size.w, size.h], uTime: time })
    this.strokes.draw()
    gl.depthMask(true)
  }

  dispose() {
    for (const b of [this.solid, this.glass, this.strokes]) b.dispose()
    for (const p of [this.tri, this.stroke]) this.gl.deleteProgram(p.handle)
  }
}
