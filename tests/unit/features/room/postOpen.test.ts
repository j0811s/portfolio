import { describe, expect, it } from 'vitest';
import { layoutRoom } from '@/src/features/room/libs/layout';
import {
  GLITCH_MS,
  glitchFrame,
  ZOOM_MS,
  zoomFrame,
} from '@/src/features/room/libs/postOpenTimeline';
import { roomScale } from '@/src/features/room/libs/roomScale';
import { glitchBands, hiddenStrips, MAX_SHIFT } from '@/src/features/room/renderer/glitchPage';
import { collectShapes, parseRgb } from '@/src/features/room/renderer/pageShapes';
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

describe('グリッチ', () => {
  const steps = Array.from({ length: GLITCH_MS / 50 + 1 }, (_, i) => glitchFrame(i * 50));

  it('一部だけ映った強い乱れから始まり、全部映って、乱れがほぼ収まって終わる', () => {
    expect(steps[0].shownRatio).toBeLessThan(0.5);
    expect(steps[0].power).toBe(1);
    expect(steps.at(-1)?.shownRatio).toBe(1);
    expect(steps.at(-1)?.power).toBeLessThan(0.1);
  });

  it('一度映った区画は、また隠れない', () => {
    const hidden = steps.map(({ shownRatio }) => hiddenStrips(shownRatio));
    expect(hidden[0].length).toBeGreaterThan(0);
    expect(hidden.at(-1)).toEqual([]);
    for (const [i, strips] of hidden.entries())
      if (i > 0) expect(hidden[i - 1]).toEqual(expect.arrayContaining(strips));
  });

  it.each([1, 0.3, 0])(
    '帯は、すき間も重なりも無く画面の高さを埋め、余白を超えてずれない（強さ %s）',
    (power) => {
      for (let seed = 0; seed < 50; seed++) {
        let bottom = 0;
        for (const band of glitchBands(power, 728, seed)) {
          expect(band.y).toBe(bottom);
          expect(band.height).toBeGreaterThan(0);
          expect(Math.abs(band.shiftRatio)).toBeLessThanOrEqual(MAX_SHIFT * power);
          bottom += band.height;
        }
        expect(bottom).toBe(728);
      }
    }
  );

  it('乱れが無ければ、帯は横にずれない', () => {
    expect(glitchBands(0, 728, 1).every(({ shiftRatio }) => shiftRatio === 0)).toBe(true);
    expect(glitchBands(1, 728, 1).some(({ shiftRatio }) => shiftRatio !== 0)).toBe(true);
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

describe('parseRgb', () => {
  it('透明な色と、rgb() 以外の書き方は読まない', () => {
    expect(parseRgb('rgb(1, 2, 3)')).toEqual([1, 2, 3]);
    expect(parseRgb('rgba(1, 2, 3, 0.8)')).toEqual([1, 2, 3]);
    expect(parseRgb('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseRgb('color(srgb 1 0 0)')).toBeNull();
  });
});
