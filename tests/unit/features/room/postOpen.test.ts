import { describe, expect, it } from 'vitest';
import { layoutRoom } from '@/src/features/room/libs/layout';
import {
  SHARPEN_MS,
  sharpenFrame,
  ZOOM_MS,
  zoomFrame,
} from '@/src/features/room/libs/postOpenTimeline';
import { roomScale } from '@/src/features/room/libs/roomScale';
import {
  collectShapes,
  ditherImage,
  nearerOf,
  parseRgb,
} from '@/src/features/room/renderer/dotPage';
import { monitorScreenOf } from '@/src/features/room/renderer/paint';

const VIEWS = {
  PC: [1265, 728, 1],
  大きいPC: [2545, 1368, 1],
  スマホの縦向き: [390, 772, 3],
  スマホの横向き: [844, 318, 3],
} as const;

describe.each(Object.entries(VIEWS))('zoomFrame（%s）', (_, [width, height, dpr]) => {
  const scale = roomScale(width, height, dpr);
  const monitor = monitorScreenOf(layoutRoom(scale.width, scale.height));
  const screen = {
    x: (scale.originX + monitor.x) * scale.dotCss,
    y: (scale.originY + monitor.y) * scale.dotCss,
    width: monitor.width * scale.dotCss,
    height: monitor.height * scale.dotCss,
  };
  const view = { width, height };

  it('始まりは部屋の絵のままで、何も覆っていない', () => {
    const { shiftX, shiftY, ...rest } = zoomFrame(0, view, screen);
    expect(rest).toEqual({ scale: 1, panelScale: 1, veil: 0 });
    expect(shiftX).toBeCloseTo(0);
    expect(shiftY).toBeCloseTo(0);
  });

  it('終わりには、モニターの画面が描く範囲を覆い、地の色で埋まる', () => {
    const { scale: zoom, shiftX, shiftY, panelScale, veil } = zoomFrame(ZOOM_MS, view, screen);
    const centerX = screen.x + screen.width / 2 + shiftX;
    const centerY = screen.y + screen.height / 2 + shiftY;
    expect(centerX - (screen.width * zoom) / 2).toBeLessThanOrEqual(0);
    expect(centerX + (screen.width * zoom) / 2).toBeGreaterThanOrEqual(width);
    expect(centerY - (screen.height * zoom) / 2).toBeLessThanOrEqual(0);
    expect(centerY + (screen.height * zoom) / 2).toBeGreaterThanOrEqual(height);
    expect(panelScale).toBe(0);
    expect(veil).toBe(1);
  });
});

describe('sharpenFrame', () => {
  it('白黒の粗いドットから、だんだん細かく、上から順に色が付いていく', () => {
    expect(sharpenFrame(0)).toEqual({ dot: 7, colored: 0 });
    let last = sharpenFrame(0);
    for (let ms = 10; ms <= SHARPEN_MS; ms += 10) {
      const next = sharpenFrame(ms);
      expect(next.dot).toBeLessThanOrEqual(last.dot);
      expect(next.colored).toBeGreaterThanOrEqual(last.colored);
      last = next;
    }
    expect(last).toEqual({ dot: 2, colored: 1 });
  });
});

describe('collectShapes', () => {
  const view = { x: 0, y: 72, width: 400, height: 300 };
  const place = (el: Element, left: number, top: number, width: number, height: number) => {
    el.getBoundingClientRect = () => new DOMRect(left, top, width, height);
  };
  const setup = (html: string) => {
    document.body.innerHTML = `<main>${html}</main>`;
    const main = document.querySelector('main') as HTMLElement;
    place(main, 0, 72, 400, 2000);
    return { main, find: (selector: string) => main.querySelector(selector) as HTMLElement };
  };
  const red = 'background-color: rgb(255, 0, 0)';

  it('はみ出した分を切り抜く要素の中では、見えている所だけを塗る', () => {
    const { main, find } = setup(
      `<div style="overflow: hidden"><b style="display: block; ${red}"></b><i style="display: block; ${red}"></i></div>`
    );
    place(find('div'), 20, 100, 200, 50);
    place(find('b'), 120, 100, 150, 50);
    place(find('i'), 270, 100, 100, 50);
    expect(collectShapes(main, view)).toEqual([
      { kind: 'box', rect: { x: 120, y: 28, width: 100, height: 50 }, color: [255, 0, 0] },
    ]);
  });

  it('画面の外・隠した要素・読み込めていない画像は集めない', () => {
    const { main, find } = setup(
      `<div style="${red}"></div><p style="display: none; ${red}"></p><img alt="">`
    );
    place(find('div'), 0, 900, 100, 100);
    place(find('p'), 0, 100, 100, 100);
    place(find('img'), 0, 100, 100, 100);
    expect(collectShapes(main, view)).toEqual([]);
  });

  it('折り返したインラインの要素は、行ごとに塗る', () => {
    const { main, find } = setup(`<code style="display: inline; ${red}"></code>`);
    place(find('code'), 0, 100, 400, 40);
    find('code').getClientRects = () =>
      [new DOMRect(300, 100, 100, 20), new DOMRect(0, 120, 50, 20)] as unknown as DOMRectList;
    expect(collectShapes(main, view)).toMatchObject([
      { rect: { x: 300, y: 28, width: 100, height: 20 } },
      { rect: { x: 0, y: 48, width: 50, height: 20 } },
    ]);
  });
});

describe('白黒のドット', () => {
  const light = { back: [232, 234, 240], ink: [61, 63, 71] } as const;

  it('色は、地の色と文字の色のうち明るさの近いほうになる', () => {
    expect(nearerOf([255, 255, 255], light)).toBe(light.back);
    expect(nearerOf([29, 31, 33], light)).toBe(light.ink);
  });

  it.each([
    ['明るいテーマ', light],
    ['暗いテーマ', { back: [26, 28, 30], ink: [230, 230, 230] } as const],
  ])('画像は 2 色だけの点描になり、明るい所ほど明るい色が多い（%s）', (_, paper) => {
    const count = (value: number) => {
      const data = new Uint8ClampedArray(8 * 8 * 4);
      for (let i = 0; i < data.length; i += 4) data.set([value, value, value, 255], i);
      ditherImage(data, 8, paper);
      const bright = Math.max(paper.back[0], paper.ink[0]);
      const dark = Math.min(paper.back[0], paper.ink[0]);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        expect([bright, dark]).toContain(data[i]);
        if (data[i] === bright) n++;
      }
      return n;
    };
    expect(count(0)).toBe(0);
    expect(count(255)).toBe(64);
    expect(count(100)).toBeGreaterThan(0);
    expect(count(180)).toBeGreaterThan(count(100));
  });

  it('透明な色と、rgb() 以外の書き方は読まない', () => {
    expect(parseRgb('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
    expect(parseRgb('rgba(1, 2, 3, 0.8)')).toEqual([1, 2, 3]);
    expect(parseRgb('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseRgb('color(srgb 1 0 0)')).toBeNull();
  });
});
