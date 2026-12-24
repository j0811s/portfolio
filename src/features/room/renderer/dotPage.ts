import type { Rect, Size } from '@/src/features/room/libs/postOpenTimeline';

export type Rgb = readonly [number, number, number];

/** ページの地の色と文字の色。白黒のドットは、この 2 色だけで描く */
export type Paper = { back: Rgb; ink: Rgb };

type Shape =
  | { kind: 'box'; rect: Rect; color: Rgb }
  | { kind: 'image'; rect: Rect; clip: Rect; image: HTMLImageElement }
  | { kind: 'text'; text: string; x: number; y: number; clip: Rect; font: string; color: Rgb };

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** これより薄い画素は描かない（文字の縁をにじませず、ドットの形にする） */
const TEXT_ALPHA = 90;
/** 文字よりドットが大きいときは、薄い画素も残す（消えて読めなくなるより、つぶれた形を見せる） */
const COARSE_TEXT_ALPHA = 50;

const luminance = ([r, g, b]: Rgb): number => (r * 0.3 + g * 0.59 + b * 0.11) / 255;

/** rgb()・rgba() を読む。透明か、ほかの書き方なら null */
export function parseRgb(css: string): Rgb | null {
  const match = css.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
  if (!match || Number(match[4] ?? 1) < 0.5) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** 地の色と文字の色のうち、明るさの近いほう */
export function nearerOf(color: Rgb, { back, ink }: Paper): Rgb {
  const value = luminance(color);
  return Math.abs(value - luminance(back)) <= Math.abs(value - luminance(ink)) ? back : ink;
}

/** 画像を、地の色と文字の色の点描にする（data を書き換える） */
export function ditherImage(data: Uint8ClampedArray, width: number, { back, ink }: Paper): void {
  const [dark, bright] = luminance(back) < luminance(ink) ? [back, ink] : [ink, back];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) {
      data[i + 3] = 0;
      continue;
    }
    const x = (i / 4) % width;
    const y = Math.floor(i / 4 / width);
    const threshold = (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
    const value = (luminance([data[i], data[i + 1], data[i + 2]]) - 0.1) * 1.2;
    const color = value > threshold ? bright : dark;
    data[i] = color[0];
    data[i + 1] = color[1];
    data[i + 2] = color[2];
    data[i + 3] = 255;
  }
}

/** キャンバスを、割合 amount だけ色のドットで埋める（1 ドット = 1 画素） */
export function paintVeil(ctx: CanvasRenderingContext2D, amount: number, [r, g, b]: Rgb): void {
  const { width, height } = ctx.canvas;
  const image = ctx.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    const x = i % width;
    const y = Math.floor(i / width);
    if (BAYER[(y % 4) * 4 + (x % 4)] / 16 < amount) image.data.set([r, g, b, 255], i * 4);
  }
  ctx.putImageData(image, 0, 0);
}

const intersect = (a: Rect, b: Rect): Rect => {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return {
    x,
    y,
    width: Math.min(a.x + a.width, b.x + b.width) - x,
    height: Math.min(a.y + a.height, b.y + b.height) - y,
  };
};

const isEmpty = ({ width, height }: Rect): boolean => width <= 1 || height <= 1;

/** 別のオリジンの画像を描くと、キャンバスの画素を読めなくなる */
const isSameOrigin = (url: string): boolean =>
  new URL(url, window.location.href).origin === window.location.origin;

/** 文字を、折り返した行ごとに集める */
function collectText(
  node: Text,
  style: CSSStyleDeclaration,
  origin: { x: number; y: number },
  clip: Rect,
  color: Rgb,
  shapes: Shape[]
): void {
  const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const range = document.createRange();
  let line: Extract<Shape, { kind: 'text' }> | null = null;
  let index = 0;
  for (const char of node.data) {
    range.setStart(node, index);
    index += char.length;
    range.setEnd(node, index);
    const rect = range.getClientRects()[0];
    if (!rect?.width) continue;
    const y = rect.top - origin.y + rect.height / 2;
    if (y - rect.height > clip.y + clip.height) return;
    if (!line || Math.abs(line.y - y) > 4) {
      line = { kind: 'text', text: '', x: rect.left - origin.x, y, clip, font, color };
      shapes.push(line);
    }
    line.text += char;
  }
}

/** 見えている要素の、地の色・画像・文字の位置を集める。影・枠線・アイコンは集めない */
export function collectShapes(root: Element, view: Rect): Shape[] {
  const shapes: Shape[] = [];
  const visible: Rect = { x: 0, y: 0, width: view.width, height: view.height };

  const walk = (el: Element, outer: Rect) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || el instanceof SVGElement)
      return;
    const toView = ({ left, top, width, height }: DOMRect): Rect => ({
      x: left - view.x,
      y: top - view.y,
      width,
      height,
    });
    const rect = toView(el.getBoundingClientRect());
    const contents = style.display === 'contents';
    if (!contents && isEmpty(intersect(rect, visible))) return;
    const clip = !contents && style.overflowX !== 'visible' ? intersect(outer, rect) : outer;
    if (isEmpty(clip)) return;

    const back = parseRgb(style.backgroundColor);
    if (back) {
      // 折り返したインラインの要素は、行ごとに塗る
      const parts = style.display === 'inline' ? [...el.getClientRects()].map(toView) : [rect];
      for (const part of parts) {
        const shown = intersect(part, clip);
        if (!isEmpty(shown)) shapes.push({ kind: 'box', rect: shown, color: back });
      }
    }
    if (el instanceof HTMLImageElement) {
      if (el.complete && el.naturalWidth > 0 && isSameOrigin(el.currentSrc))
        shapes.push({ kind: 'image', rect, clip, image: el });
      return;
    }
    for (const child of el.childNodes) {
      if (child instanceof Element) walk(child, clip);
      else if (child instanceof Text && child.data.trim() !== '')
        collectText(child, style, view, clip, parseRgb(style.color) ?? [128, 128, 128], shapes);
    }
  };

  walk(root, visible);
  return shapes;
}

/** object-fit: cover と同じように切り抜いて描く */
function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, rect: Rect): void {
  const scale = Math.max(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
  const width = rect.width / scale;
  const height = rect.height / scale;
  const x = (image.naturalWidth - width) / 2;
  const y = (image.naturalHeight - height) / 2;
  ctx.drawImage(image, x, y, width, height, rect.x, rect.y, rect.width, rect.height);
}

/** ページの見た目を、粗いドットでキャンバスに描く（キャンバスは 1 画素 = 1 CSS px） */
export class DotPage {
  /** layerCtx は、縮めて描くための作業用のキャンバス（画面には出さない） */
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly layerCtx: CanvasRenderingContext2D,
    private readonly paper: Paper
  ) {}

  /** 地の色で塗りつぶす */
  clear(): void {
    const { ctx } = this;
    ctx.fillStyle = `rgb(${this.paper.back})`;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  }

  /** 名前を途中まで打ち込んだ姿。cursor なら、続きの位置にカーソルを出す */
  drawTyped(
    lines: readonly string[],
    count: number,
    cursor: boolean,
    place: { x: number; y: number; size: number; lineHeight: number; font: string }
  ): void {
    this.clear();
    this.drawLayer(3, TEXT_ALPHA, (layer) => {
      layer.font = place.font;
      layer.textBaseline = 'middle';
      layer.fillStyle = `rgb(${this.paper.ink})`;
      let rest = count;
      for (const [i, line] of lines.entries()) {
        const text = line.slice(0, rest);
        const y = place.y + place.lineHeight * i;
        layer.fillText(text, place.x, y);
        rest -= line.length;
        if (rest > 0 && i < lines.length - 1) continue;
        if (cursor) {
          const x = place.x + layer.measureText(text).width + 4;
          layer.fillRect(x, y - place.size / 2, place.size / 2, place.size);
        }
        return;
      }
    });
  }

  /** 1 ドットを dot CSS px にして描く。上から colored の割合までは本来の色、残りは白黒 */
  drawShapes(shapes: readonly Shape[], dot: number, colored: number): void {
    const { ctx } = this;
    const { width, height } = ctx.canvas;
    this.clear();
    const edge = Math.ceil((height * colored) / dot) * dot;
    if (edge < height)
      this.drawPart(shapes, dot, true, { x: 0, y: edge, width, height: height - edge });
    if (edge > 0) this.drawPart(shapes, dot, false, { x: 0, y: 0, width, height: edge });
  }

  private drawPart(shapes: readonly Shape[], dot: number, mono: boolean, part: Rect): void {
    const { ctx, paper } = this;
    const css = (color: Rgb) => `rgb(${mono ? nearerOf(color, paper) : color})`;
    ctx.save();
    ctx.beginPath();
    ctx.rect(part.x, part.y, part.width, part.height);
    ctx.clip();
    this.drawLayer(dot, null, (layer) => {
      for (const shape of shapes) {
        if (shape.kind !== 'box') continue;
        const { x, y, width: w, height: h } = shape.rect;
        layer.fillStyle = css(shape.color);
        layer.fillRect(x, y, w, h);
      }
    });
    for (const shape of shapes) {
      if (shape.kind !== 'image') continue;
      this.drawLayer(dot, mono ? 'dither' : null, (layer) => {
        this.clipTo(layer, shape.clip);
        layer.imageSmoothingQuality = 'high';
        drawCover(layer, shape.image, shape.rect);
      });
    }
    this.drawLayer(dot, dot > 3 ? COARSE_TEXT_ALPHA : TEXT_ALPHA, (layer) => {
      layer.textBaseline = 'middle';
      for (const shape of shapes) {
        if (shape.kind !== 'text') continue;
        layer.save();
        this.clipTo(layer, shape.clip);
        layer.font = shape.font;
        layer.fillStyle = css(shape.color);
        layer.fillText(shape.text, shape.x, shape.y);
        layer.restore();
      }
    });
    ctx.restore();
  }

  private clipTo(ctx: CanvasRenderingContext2D, clip: Rect): void {
    ctx.beginPath();
    ctx.rect(clip.x, clip.y, clip.width, clip.height);
    ctx.clip();
  }

  /** 縮めて描いた層を、にじませずに元の大きさへ広げて重ねる。sharpen は、半透明の画素の落とし方 */
  private drawLayer(
    dot: number,
    sharpen: number | 'dither' | null,
    draw: (layer: CanvasRenderingContext2D) => void
  ): void {
    const { ctx, layerCtx, paper } = this;
    const layer = layerCtx.canvas;
    const size: Size = {
      width: Math.ceil(ctx.canvas.width / dot),
      height: Math.ceil(ctx.canvas.height / dot),
    };
    layer.width = size.width;
    layer.height = size.height;
    layerCtx.setTransform(1 / dot, 0, 0, 1 / dot, 0, 0);
    draw(layerCtx);
    if (sharpen !== null) {
      const image = layerCtx.getImageData(0, 0, size.width, size.height);
      if (sharpen === 'dither') ditherImage(image.data, size.width, paper);
      else
        for (let i = 3; i < image.data.length; i += 4)
          image.data[i] = image.data[i] > sharpen ? 255 : 0;
      layerCtx.putImageData(image, 0, 0);
    }
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(layer, 0, 0, size.width * dot, size.height * dot);
  }
}
