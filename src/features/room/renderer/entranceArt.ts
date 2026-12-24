import type { DoorGeometry, EntranceFrame } from '@/src/features/room/libs/entranceTimeline';

const WOOD = '#8a5a3a';
const WOOD_DARK = '#6b4229';
const WOOD_LIGHT = '#a97850';
const KNOB = '#ffc24b';
const SCRIM_OPACITY = 0.55;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const PANE_HEIGHT = 16;
const GLOW_DOTS = 5;

const SIGN = 'NAVI ROOM';
const SIGN_WIDTH = 61;
const GLYPH_SIZE = 5;
/** 表札の文字。5×5 ドットを上の行から並べたもの */
const GLYPHS: Record<string, string> = {
  N: '1000111001101011001110001',
  A: '0111010001111111000110001',
  V: '1000110001100010101000100',
  I: '1111100100001000010011111',
  R: '1111010001111101001010001',
  O: '0111010001100011000101110',
  M: '1000111011101011000110001',
};

/** ドアの窓。明かりがつくと、まわりもドットで明るくする */
function paintPane(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  lit: boolean
): void {
  if (lit) {
    ctx.fillStyle = 'rgba(255, 210, 120, 0.5)';
    for (let row = -GLOW_DOTS; row < PANE_HEIGHT + GLOW_DOTS; row++) {
      for (let col = -GLOW_DOTS; col < width + GLOW_DOTS; col++) {
        const distance = Math.max(-col, col - width + 1, -row, row - PANE_HEIGHT + 1);
        const threshold = BAYER[((row + 8) % 4) * 4 + ((col + 8) % 4)] / 16;
        if (distance > 0 && threshold < 0.75 - distance * 0.14) {
          ctx.fillRect(x + col, y + row, 1, 1);
        }
      }
    }
  }
  const half = Math.floor(width / 2);
  ctx.fillStyle = lit ? '#ffd87a' : '#2b3040';
  ctx.fillRect(x, y, width, PANE_HEIGHT);
  ctx.fillStyle = lit ? '#fff1c4' : '#3b4256';
  ctx.fillRect(x + 1, y + 1, Math.max(1, half - 2), 6);
  ctx.fillStyle = WOOD_DARK;
  ctx.fillRect(x + half, y, 1, PANE_HEIGHT);
  ctx.fillRect(x, y + PANE_HEIGHT / 2, width, 1);
}

function paintSign(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  doorTop: number,
  unit: number
): void {
  const x = Math.round(centerX - (SIGN_WIDTH * unit) / 2);
  const y = doorTop - 16 * unit;
  const box = (color: string, left: number, top: number, width: number, height: number) => {
    ctx.fillStyle = color;
    ctx.fillRect(x + left * unit, y + top * unit, width * unit, height * unit);
  };
  box(WOOD_DARK, 12, 11, 1, 5);
  box(WOOD_DARK, 48, 11, 1, 5);
  box(WOOD_DARK, 0, 0, SIGN_WIDTH, 12);
  box(WOOD_LIGHT, 1, 1, SIGN_WIDTH - 2, 10);
  box('#f3dfbd', 2, 2, SIGN_WIDTH - 4, 8);
  [...SIGN].forEach((letter, index) => {
    [...(GLYPHS[letter] ?? '')].forEach((dot, i) => {
      if (dot !== '1') return;
      const col = 4 + index * (GLYPH_SIZE + 1) + (i % GLYPH_SIZE);
      box('#4a2c1a', col, 3 + Math.floor(i / GLYPH_SIZE), 1, 1);
    });
  });
}

/** 開いていくドアの板。左の蝶番の側へ狭くなる */
function paintPanel(
  ctx: CanvasRenderingContext2D,
  { opening }: DoorGeometry,
  open: number,
  lit: boolean
): void {
  const { x, y, height } = opening;
  const width = Math.max(2, Math.round(opening.width * (1 - open * 0.92)));
  ctx.fillStyle = WOOD;
  ctx.fillRect(x, y, width, height);
  ctx.fillStyle = WOOD_LIGHT;
  ctx.fillRect(x, y, width, 1);
  if (width > 8) {
    const margin = Math.max(1, Math.round(width * 0.18));
    const inner = width - margin * 2;
    ctx.fillStyle = WOOD_DARK;
    ctx.fillRect(x + margin, y + 26, inner, height - 32);
    ctx.fillStyle = WOOD_LIGHT;
    ctx.fillRect(x + margin, y + height - 7, inner, 1);
    paintPane(ctx, x + margin, y + 5, inner, lit);
  }
  ctx.fillStyle = KNOB;
  ctx.fillRect(x + width - Math.min(4, width), y + 22, 2, 3);
}

/** 元のページを暗くして、ドアを描く。ドアの開いた所は透明にし、下に置いた部屋の絵を見せる */
export function paintEntrance(
  ctx: CanvasRenderingContext2D,
  frame: EntranceFrame,
  geometry: DoorGeometry,
  lit: boolean
): void {
  const { width, height } = ctx.canvas;
  const { door, opening, unit } = geometry;
  const border = opening.x - door.x;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = `rgba(19, 20, 25, ${SCRIM_OPACITY * frame.pop})`;
  ctx.fillRect(0, 0, width, height);
  if (frame.open > 0) ctx.clearRect(opening.x, opening.y, opening.width, opening.height);
  ctx.fillStyle = WOOD_DARK;
  ctx.fillRect(door.x, door.y, door.width, border);
  ctx.fillRect(door.x, door.y, border, door.height);
  ctx.fillRect(door.x + door.width - border, door.y, border, door.height);
  if (frame.open < 1) paintPanel(ctx, geometry, frame.open, lit);
  paintSign(ctx, door.x + door.width / 2, door.y, unit);
}
