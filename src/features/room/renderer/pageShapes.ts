import type { Rect } from '@/src/features/room/libs/postOpenTimeline';
import type { Rgb } from '@/src/features/room/renderer/dither';

export type Shape =
  | { kind: 'box'; rect: Rect; color: Rgb }
  | { kind: 'image'; rect: Rect; clip: Rect; image: HTMLImageElement }
  | { kind: 'text'; text: string; x: number; y: number; clip: Rect; font: string; color: Rgb };

export function parseRgb(css: string): Rgb | null {
  const match = css.match(/^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/);
  if (!match || Number(match[4] ?? 1) < 0.5) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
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
      const parts = style.display === 'inline' ? [...el.getClientRects()].map(toView) : [rect];
      for (const part of parts) {
        const shown = intersect(part, clip);
        if (!isEmpty(shown)) shapes.push({ kind: 'box', rect: shown, color: back });
      }
    }
    if (el instanceof HTMLImageElement) {
      if (el.complete && el.naturalWidth > 0) shapes.push({ kind: 'image', rect, clip, image: el });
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

function drawCover(ctx: CanvasRenderingContext2D, image: HTMLImageElement, rect: Rect): void {
  const scale = Math.max(rect.width / image.naturalWidth, rect.height / image.naturalHeight);
  const width = rect.width / scale;
  const height = rect.height / scale;
  const x = (image.naturalWidth - width) / 2;
  const y = (image.naturalHeight - height) / 2;
  ctx.drawImage(image, x, y, width, height, rect.x, rect.y, rect.width, rect.height);
}

const clipTo = (ctx: CanvasRenderingContext2D, { x, y, width, height }: Rect): void => {
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
};

export function paintShapes(ctx: CanvasRenderingContext2D, shapes: readonly Shape[]): void {
  ctx.textBaseline = 'middle';
  ctx.imageSmoothingQuality = 'high';
  for (const shape of shapes) {
    if (shape.kind === 'box') {
      const { x, y, width, height } = shape.rect;
      ctx.fillStyle = `rgb(${shape.color})`;
      ctx.fillRect(x, y, width, height);
      continue;
    }
    ctx.save();
    clipTo(ctx, shape.clip);
    if (shape.kind === 'image') drawCover(ctx, shape.image, shape.rect);
    else {
      ctx.font = shape.font;
      ctx.fillStyle = `rgb(${shape.color})`;
      ctx.fillText(shape.text, shape.x, shape.y);
    }
    ctx.restore();
  }
}
