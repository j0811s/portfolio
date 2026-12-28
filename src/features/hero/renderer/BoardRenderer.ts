import type { Rgb } from '@/src/features/hero/libs/hexToRgb';
import { MAX_RIPPLES } from '@/src/features/hero/libs/ripples';

const MAX_DPR = 1.5;
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|basic render/i;

export type BoardColors = { light: Rgb; dark: Rgb; accent: Rgb };

/** 長さと位置は、キャンバスの左上から数えた CSS px */
export type BoardFrame = {
  timeS: number;
  colors: BoardColors;
  pointer: { x: number; y: number; strength: number };
  ripples: Float32Array;
  flatArea: { left: number; top: number; right: number; bottom: number };
};

const VERTEX_SHADER = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uSize;
uniform float uScale;
uniform float uTime;
uniform vec3 uLight;
uniform vec3 uDark;
uniform vec3 uAccent;
uniform vec3 uPointer;
uniform vec4 uRipples[${MAX_RIPPLES}];
uniform vec4 uFlatArea;

const float CELL = 32.0;

float roundedBox(vec2 p) {
  vec2 q = abs(p) - 6.5;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 3.0;
}
float soft(float d, float blur) {
  return 1.0 - smoothstep(-blur, blur, d);
}
vec4 over(vec4 front, vec4 back) {
  return front + back * (1.0 - front.a);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x / uScale, uSize.y - gl_FragCoord.y / uScale);
  vec2 cell = (floor(p / CELL) + 0.5) * CELL;
  vec2 local = p - cell;

  float height = 0.34 * sin(cell.x * 0.007 + uTime * 0.5)
    * sin(cell.y * 0.009 - uTime * 0.37 + cell.x * 0.003);
  vec2 toPointer = cell - uPointer.xy;
  height += uPointer.z * 1.1 * exp(-dot(toPointer, toPointer) / 16000.0);

  float glow = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    float age = uRipples[i].z;
    float fromCrest = length(cell - uRipples[i].xy) - age * 340.0;
    float wave = exp(-fromCrest * fromCrest / 2600.0) * exp(-age * 1.3) * uRipples[i].w;
    height += wave * 1.3;
    glow += wave;
  }

  vec2 outside = max(max(uFlatArea.xy - cell, cell - uFlatArea.zw), 0.0);
  float awayFromText = smoothstep(10.0, 150.0, length(outside));
  float edge = smoothstep(0.0, 90.0, cell.y) * smoothstep(0.0, 150.0, uSize.y - cell.y);
  height = clamp(height * awayFromText * edge, -1.0, 1.0);

  float tile = soft(roundedBox(local), 0.6);
  vec2 offset = vec2(2.6);
  float light;
  float dark;
  if (height > 0.0) {
    light = soft(roundedBox(local + offset), 4.0) * (1.0 - tile);
    dark = soft(roundedBox(local - offset), 4.0) * (1.0 - tile);
  } else {
    dark = (1.0 - soft(roundedBox(local - offset * 0.8), 3.0)) * tile;
    light = (1.0 - soft(roundedBox(local + offset * 0.8), 3.0)) * tile;
  }
  light *= abs(height);
  dark *= abs(height);
  vec4 relief = over(vec4(uDark * dark, dark), vec4(uLight * light, light));
  float accent = clamp(glow * 0.8, 0.0, 0.6) * tile * awayFromText * edge;
  outColor = over(vec4(uAccent * accent, accent), relief);
}`;

function rendererName(gl: WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('シェーダーを作れません');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(shader) ?? 'シェーダーをコンパイルできません');
  }
  return shader;
}

export class BoardRenderer {
  /** GPU が無く、CPU で描いているか */
  readonly software: boolean;
  private readonly program: WebGLProgram;
  private readonly locations = new Map<string, WebGLUniformLocation | null>();

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly gl: WebGL2RenderingContext
  ) {
    this.software = SOFTWARE_RENDERER.test(rendererName(gl));
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    this.program = gl.createProgram();
    gl.attachShader(this.program, vertex);
    gl.attachShader(this.program, fragment);
    gl.linkProgram(this.program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(this.program) ?? 'シェーダーをリンクできません');
    }
  }

  /** WebGL2 が使えなければ null。シェーダーを用意できなければ投げる */
  static create(canvas: HTMLCanvasElement): BoardRenderer | null {
    const gl = canvas.getContext('webgl2', { antialias: false });
    return gl && new BoardRenderer(canvas, gl);
  }

  draw({ timeS, colors, pointer, ripples, flatArea }: BoardFrame): void {
    const { canvas, gl } = this;
    const scale = Math.min(window.devicePixelRatio, MAX_DPR);
    const cssWidth = canvas.clientWidth;
    const cssHeight = canvas.clientHeight;
    const width = Math.round(cssWidth * scale);
    const height = Math.round(cssHeight * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    // biome-ignore lint/correctness/useHookAtTopLevel: WebGL の関数で、React の hook ではない
    gl.useProgram(this.program);
    gl.uniform2f(this.location('uSize'), cssWidth, cssHeight);
    gl.uniform1f(this.location('uScale'), scale);
    gl.uniform1f(this.location('uTime'), timeS);
    gl.uniform3fv(this.location('uLight'), colors.light);
    gl.uniform3fv(this.location('uDark'), colors.dark);
    gl.uniform3fv(this.location('uAccent'), colors.accent);
    gl.uniform3f(this.location('uPointer'), pointer.x, pointer.y, pointer.strength);
    gl.uniform4fv(this.location('uRipples'), ripples);
    gl.uniform4f(
      this.location('uFlatArea'),
      flatArea.left,
      flatArea.top,
      flatArea.right,
      flatArea.bottom
    );
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** 同じキャンバスに作り直せるよう、コンテキストは残して描画バッファだけを手放す */
  dispose(): void {
    this.gl.deleteProgram(this.program);
    this.canvas.width = 0;
    this.canvas.height = 0;
  }

  private location(name: string): WebGLUniformLocation | null {
    const known = this.locations.get(name);
    if (known !== undefined) return known;
    const found = this.gl.getUniformLocation(this.program, name);
    this.locations.set(name, found);
    return found;
  }
}
