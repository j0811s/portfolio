/** 部屋の家具の名前 */
export type FurnitureId = 'desk' | 'shelf' | 'window' | 'plant' | 'bed';

/** 家具を調べたときにすること（パソコン・本棚は吹き出し、ベッドは眠る） */
export type FurnitureAction = 'pc' | 'skills' | 'sleep';

/** ドットの長方形（左上と大きさ。y は下が正） */
export type Rect = { x: number; y: number; width: number; height: number };

/** 床に置いた家具と窓。長方形はクリックで調べる範囲（絵の外形） */
export type Furniture = Rect & {
  id: FurnitureId;
  /** ナビが立つ位置（体の中心の x。ドット） */
  spotX: number;
  /** 調べたときにすること。null は飾り（クリックすると、その場所まで歩くだけ） */
  action: FurnitureAction | null;
};

/** 絵だけに使う飾り（壁の棚・ポスター・時計・ガーランド・照明・ラグ） */
export type RoomDecor = {
  /** 机そのもの（椅子を除く）の幅 */
  deskWidth: number;
  /** 机の右の椅子 */
  chair: { x: number; width: number };
  /** 壁に付けた棚（本と小さな植物を載せる）。y は棚板の上面 */
  wallShelves: readonly { x: number; y: number; width: number; plant: boolean }[];
  posters: readonly Rect[];
  /** 壁の時計の中心。置く場所が無ければ null */
  clock: { x: number; y: number } | null;
  /** 天井の下に張るガーランド（電球の付いたひも） */
  garland: { x0: number; x1: number; y: number };
  /** 天井から下げた照明（コードの長さ）。置く場所が無ければ null */
  hangLamp: { x: number; length: number } | null;
  /** ベッドの横のスタンド。置く場所が無ければ null */
  floorLamp: { x: number } | null;
  rug: { x: number; width: number };
};

/**
 * 部屋の配置（すべてドット。1 ドット = 部屋の 1 マス。x は右、y は下が正）。
 * 横から見た断面で、上・左右・下の切り口（cap）の内側が部屋。床は手前に少し傾いた帯で、
 * 家具は床の奥の線（backY）に立ち、ナビは床の手前の線（walkY）を歩く
 */
export type RoomLayout = {
  width: number;
  height: number;
  /** 天井の切り口の下端（壁の上端） */
  wallTop: number;
  /** 左右の切り口の内側の端 */
  wallLeft: number;
  wallRight: number;
  /** 床の帯の上端（壁の下端） */
  floorY: number;
  /** 家具が立つ線 */
  backY: number;
  /** ナビの足の線 */
  walkY: number;
  /** ナビの体の中心が歩ける範囲 */
  minX: number;
  maxX: number;
  /** 幅の狭い部屋（スマホ）。家具を小さくし、椅子・スタンドを減らす */
  narrow: boolean;
  /** 床の家具（机・本棚・植物・ベッド）と窓。左から順 */
  furniture: readonly Furniture[];
  /** 机の椅子の座面。ナビはここに座る（体の中心の x と、足を置く y） */
  seat: { x: number; y: number };
  /** ベッドで寝転ぶ位置（寝転んだ体の中心の x と、体を載せるマットレスの上面の y） */
  pillow: { x: number; y: number };
  decor: RoomDecor;
};

/** 切り口の太さ */
export const CAP_TOP = 10;
export const CAP_SIDE = 8;
export const CAP_BOTTOM = 12;
/** ナビの体の幅の半分（体の中心から外形まで。ドット） */
export const NAVI_HALF_WIDTH = 13;

/** この幅（ドット）未満を狭い部屋（スマホ）にする。1 ドット 2px で 600px */
export const NARROW_BELOW = 300;

/** 家具の大きさ。幅が NARROW_BELOW 未満なら狭い部屋の値 */
const SIZES = {
  wide: {
    marginLeft: 18,
    marginRight: 22,
    gap: 8,
    desk: 68,
    chair: 20,
    shelf: 36,
    shelfHeight: 62,
    bed: 88,
    plant: 14,
    windowMaxWidth: 110,
    windowMaxHeight: 130,
  },
  narrow: {
    marginLeft: 2,
    marginRight: 2,
    gap: 2,
    desk: 46,
    chair: 12,
    shelf: 24,
    shelfHeight: 50,
    bed: 60,
    plant: 12,
    windowMaxWidth: 70,
    windowMaxHeight: 140,
  },
} as const;

/** ベッドの幅の下限（寝転んだナビと掛け布団が収まる幅） */
const MIN_BED = 44;
/**
 * ベッドが MIN_BED に収まらない狭い部屋（幅 280px の折りたたみスマホなど）で、ほかの家具を削れる下限。
 * 前から順に、下限まで削る（机はモニターが天板に載る幅まで）
 */
const SHRINK_MIN = { desk: 38, shelf: 18, chair: 8, marginLeft: 0, marginRight: 0 } as const;
/** 家具が重ならず壁の中に収まる、いちばん小さい部屋（ドット）。これより小さい部屋は扱わない */
export const MIN_ROOM = { width: 130, height: 100 } as const;
/** 机（天板の上のモニターまで）の高さ */
const DESK_HEIGHT = 58;
/** 椅子の座面の高さ（床の奥の線から） */
const SEAT_HEIGHT = 14;
/** ベッドの高さ（ヘッドボードの上まで）と、マットレスの上面の高さ */
const BED_HEIGHT = 42;
const MATTRESS_HEIGHT = 21;
/** 寝転んだ体の中心の、ベッドの左端（頭の側）からの距離 */
const PILLOW_FROM_LEFT = 24;
/** 植物の高さ（葉の先まで） */
const PLANT_HEIGHT = 41;
/** ガーランドの高さ（天井の下からのずれ）と、窓・飾りを置ける上端（ガーランドの下） */
const GARLAND_Y = 14;
const DECOR_TOP = 30;
/** 窓の下端（窓台）を床の上端からどれだけ上に置くか。下の家具（植物・本棚）に重ならない高さ */
const WINDOW_SILL_GAP = 60;
/** 窓の下限の高さ。これより低くしか掛けられない（背の低い横向きのスマホ）ときは、窓を掛けない */
const WINDOW_MIN_HEIGHT = 16;
/** 窓の周り（カーテン・カーテンレール・窓台）が窓の外へはみ出す量。窓の絵を毎フレーム描き直す範囲 */
export const WINDOW_MARGIN = { x: 20, top: 10, bottom: 10 } as const;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * 部屋の大きさ（ドット）から、家具と飾りの配置を決める。
 *
 * 机（と椅子）を左の壁際、ベッドを右の壁際に置き、本棚を机の右に並べる。残りの床の上の壁に窓を掛け、
 * 床が空いていれば窓の下に植物を置く。狭い部屋ではベッドを縮めて詰める。
 * 縦に長い部屋（スマホの縦向き）では、窓を大きくし、上の壁に棚・ポスター・時計を足して壁が空かないようにする
 */
export function layoutRoom(widthDots: number, heightDots: number): RoomLayout {
  const width = Math.max(1, Math.floor(widthDots));
  const height = Math.max(1, Math.floor(heightDots));
  const narrow = width < NARROW_BELOW;
  const s = narrow ? SIZES.narrow : SIZES.wide;

  const wallTop = CAP_TOP;
  const wallLeft = CAP_SIDE;
  const wallRight = width - CAP_SIDE;
  const floorHeight = clamp(Math.round(height * 0.12), 20, 38);
  const floorY = height - CAP_BOTTOM - floorHeight;
  const backY = floorY + 5;
  const walkY = floorY + floorHeight - 5;

  // 床の家具を左から並べる。ベッドが MIN_BED に収まらなければ、机・本棚・椅子・余白を削る
  let short = Math.max(
    0,
    s.marginLeft +
      s.desk +
      2 +
      s.chair +
      2 * s.gap +
      s.shelf +
      MIN_BED +
      s.marginRight -
      (wallRight - wallLeft)
  );
  const cut = (value: number, min: number): number => {
    const amount = Math.min(short, value - min);
    short -= amount;
    return value - amount;
  };
  const deskWidth = cut(s.desk, SHRINK_MIN.desk);
  const shelfWidth = cut(s.shelf, SHRINK_MIN.shelf);
  const chairWidth = cut(s.chair, SHRINK_MIN.chair);
  const marginLeft = cut(s.marginLeft, SHRINK_MIN.marginLeft);
  const marginRight = cut(s.marginRight, SHRINK_MIN.marginRight);

  const deskX = wallLeft + marginLeft;
  const chairX = deskX + deskWidth + 2;
  const deskRight = chairX + chairWidth;
  const shelfX = deskRight + s.gap;
  const shelfRight = shelfX + shelfWidth;
  const bedRight = wallRight - marginRight;
  const bedWidth = Math.max(MIN_BED, Math.min(s.bed, bedRight - (shelfRight + s.gap)));
  const bedX = bedRight - bedWidth;

  // 本棚とベッドのあいだの床。窓はこの上の壁に掛け、植物は入れば窓の下に置く
  const freeLeft = shelfRight;
  const freeRight = bedX;
  const freeCenter = Math.round((freeLeft + freeRight) / 2);

  const windowWidth = narrow
    ? clamp(Math.round(width * 0.32), 40, s.windowMaxWidth)
    : Math.min(s.windowMaxWidth, Math.round(width * 0.17));
  const windowX = clamp(
    freeCenter - Math.round(windowWidth / 2),
    wallLeft + WINDOW_MARGIN.x,
    wallRight - WINDOW_MARGIN.x - windowWidth
  );
  // 窓台は床から WINDOW_SILL_GAP 上、窓の上端はガーランドの下（DECOR_TOP）まで。入らなければ掛けない
  const windowBottom = floorY - WINDOW_SILL_GAP;
  const windowHeight = Math.min(
    s.windowMaxHeight,
    windowBottom - (wallTop + DECOR_TOP + WINDOW_MARGIN.top)
  );
  const win: Rect | null =
    windowHeight >= WINDOW_MIN_HEIGHT
      ? { x: windowX, y: windowBottom - windowHeight, width: windowWidth, height: windowHeight }
      : null;

  const furniture: Furniture[] = [
    {
      id: 'desk',
      x: deskX,
      y: backY - DESK_HEIGHT,
      width: deskRight - deskX,
      height: DESK_HEIGHT,
      spotX: chairX + Math.round(chairWidth / 2),
      action: 'pc',
    },
    {
      id: 'shelf',
      x: shelfX,
      y: backY - s.shelfHeight,
      width: shelfWidth,
      height: s.shelfHeight,
      spotX: shelfX + Math.round(shelfWidth / 2),
      action: 'skills',
    },
  ];
  if (win) {
    furniture.push({
      id: 'window',
      ...win,
      spotX: win.x + Math.round(win.width / 2),
      action: null,
    });
  }

  // 植物は本棚とベッドのあいだに入るときだけ置く。広い部屋は窓の右、狭い部屋はあいだの真ん中
  const plantRoom = freeRight - freeLeft - 2 * s.gap;
  if (plantRoom >= s.plant) {
    const preferred = narrow || !win ? freeCenter : win.x + win.width + 24;
    const center = clamp(
      preferred,
      freeLeft + s.gap + Math.ceil(s.plant / 2),
      freeRight - s.gap - Math.ceil(s.plant / 2) - (narrow ? 0 : 20)
    );
    const plantX = center - Math.round(s.plant / 2);
    furniture.push({
      id: 'plant',
      x: plantX,
      y: backY - PLANT_HEIGHT,
      width: s.plant,
      height: PLANT_HEIGHT,
      // 植物の左に立って、植物の方を向く
      spotX: Math.max(freeLeft, plantX - NAVI_HALF_WIDTH),
      action: null,
    });
  }

  furniture.push({
    id: 'bed',
    x: bedX,
    y: backY - BED_HEIGHT,
    width: bedWidth,
    height: BED_HEIGHT,
    spotX: bedX + Math.min(30, Math.round(bedWidth / 2)),
    action: 'sleep',
  });

  const minX = wallLeft + NAVI_HALF_WIDTH + 1;
  const maxX = wallRight - NAVI_HALF_WIDTH - 1;
  for (const f of furniture) f.spotX = clamp(f.spotX, minX, maxX);

  const plant = furniture.find((f) => f.id === 'plant');
  const decor = layoutDecor({
    narrow,
    width,
    wallTop,
    wallLeft,
    wallRight,
    floorY,
    backY,
    deskX,
    deskWidth,
    chairX,
    chairWidth,
    shelfX,
    shelfWidth,
    shelfHeight: s.shelfHeight,
    win,
    freeCenter,
    bedX,
    bedWidth,
    plantRight: plant ? plant.x + plant.width : null,
    floorItems: furniture.filter((f) => f.id !== 'window'),
  });

  return {
    width,
    height,
    wallTop,
    wallLeft,
    wallRight,
    floorY,
    backY,
    walkY,
    minX,
    maxX,
    narrow,
    furniture,
    seat: { x: chairX + Math.round(chairWidth / 2), y: backY - SEAT_HEIGHT },
    pillow: { x: bedX + PILLOW_FROM_LEFT, y: backY - MATTRESS_HEIGHT },
    decor,
  };
}

type DecorInput = {
  narrow: boolean;
  width: number;
  wallTop: number;
  wallLeft: number;
  wallRight: number;
  floorY: number;
  backY: number;
  deskX: number;
  deskWidth: number;
  chairX: number;
  chairWidth: number;
  shelfX: number;
  shelfWidth: number;
  shelfHeight: number;
  /** 窓（掛けられなければ null） */
  win: Rect | null;
  /** 本棚とベッドのあいだの床の真ん中（窓が無いときに時計を掛ける） */
  freeCenter: number;
  bedX: number;
  bedWidth: number;
  plantRight: number | null;
  /** 床の家具の外形（壁の飾りを重ねないため） */
  floorItems: readonly Rect[];
};

/** 2 つの長方形が重なるか（gap だけ離れていなければ重なりとみなす） */
export const overlaps = (a: Rect, b: Rect, gap = 0): boolean =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;

/** 壁の飾り。窓の周り（毎フレーム描き直す範囲）には置かない */
function layoutDecor(d: DecorInput): RoomDecor {
  const top = d.wallTop + DECOR_TOP;
  const { win } = d;
  // 窓とその周り（カーテン・窓台）。窓が無ければ null
  const windowArea: Rect | null = win && {
    x: win.x - WINDOW_MARGIN.x,
    y: win.y - WINDOW_MARGIN.top,
    width: win.width + WINDOW_MARGIN.x * 2,
    height: win.height + WINDOW_MARGIN.top + WINDOW_MARGIN.bottom,
  };
  const deskTop = d.backY - 30;

  const wallShelves: { x: number; y: number; width: number; plant: boolean }[] = [];
  const shelfWidth = Math.round(d.deskWidth * 0.8);
  const lowShelfY = deskTop - 44;
  // 窓に重ならない幅に収める
  const shelfMaxWidth = Math.min(shelfWidth, (windowArea?.x ?? d.wallRight) - (d.deskX - 2) - 2);
  if (lowShelfY >= top + 14 && shelfMaxWidth >= 24) {
    wallShelves.push({ x: d.deskX - 2, y: lowShelfY, width: shelfMaxWidth, plant: true });
    // 縦に長い部屋では、もう 1 段上に棚を足す
    const highShelfY = lowShelfY - 56;
    if (highShelfY >= top + 30) {
      wallShelves.push({
        x: d.wallLeft + 6,
        y: highShelfY,
        width: Math.min(shelfMaxWidth, 44),
        plant: false,
      });
    }
  }

  // 壁で使っている場所（窓とその周り・棚と載せた物・床の家具）。ポスターと時計は、ここに重ならない所にだけ置く
  const used: Rect[] = [
    ...(windowArea ? [windowArea] : []),
    ...wallShelves.map((s) => ({ x: s.x, y: s.y - 18, width: s.width, height: 22 })),
    ...d.floorItems,
  ];
  const fits = (r: Rect): boolean =>
    r.y >= top &&
    r.x >= d.wallLeft + 2 &&
    r.x + r.width <= d.wallRight - 2 &&
    !used.some((u) => overlaps(r, u, 2));
  const posters: Rect[] = [];
  const addPoster = (poster: Rect) => {
    if (!fits(poster)) return;
    posters.push(poster);
    used.push(poster);
  };
  // 時計を先に置く: 広い部屋は窓の右、狭い部屋は窓の上、窓が無ければ壁の上の真ん中（入らなければ置かない）
  const clockRect = !win
    ? { x: d.freeCenter - 8, y: top, width: 16, height: 16 }
    : d.narrow
      ? {
          x: win.x + Math.round(win.width / 2) - 8,
          y: win.y - WINDOW_MARGIN.top - 18,
          width: 16,
          height: 16,
        }
      : { x: win.x + win.width + WINDOW_MARGIN.x + 14, y: win.y + 2, width: 16, height: 16 };
  let clock: { x: number; y: number } | null = null;
  if (fits(clockRect)) {
    clock = { x: clockRect.x + 8, y: clockRect.y + 8 };
    used.push(clockRect);
  }
  if (!d.narrow) {
    // 本棚の上と、ベッドの上
    addPoster({ x: d.shelfX + 4, y: d.backY - d.shelfHeight - 46, width: 26, height: 34 });
    addPoster({ x: d.bedX + 20, y: d.backY - 110, width: 22, height: 28 });
    addPoster({ x: d.bedX + 50, y: d.backY - 100, width: 18, height: 22 });
  } else {
    // 狭い部屋では、ベッドの上か、窓の右
    addPoster({ x: d.bedX + 8, y: d.backY - 84, width: 20, height: 26 });
    if (windowArea) {
      addPoster({ x: windowArea.x + windowArea.width + 2, y: d.backY - 84, width: 20, height: 26 });
    }
  }
  // 縦に長い部屋では、ベッドの上の高いところにも
  addPoster({
    x: d.bedX + Math.round(d.bedWidth / 2) - 12,
    y: d.backY - 170,
    width: 24,
    height: 30,
  });

  const floorLampX = d.bedX - 16;
  const floorLamp =
    !d.narrow && floorLampX > (d.plantRight ?? d.shelfX + d.shelfWidth) + 4
      ? { x: floorLampX }
      : null;

  const hangX = Math.round(d.width * 0.38);
  const hangLamp =
    !d.narrow &&
    (!windowArea || hangX + 8 < windowArea.x || hangX - 8 > windowArea.x + windowArea.width)
      ? { x: hangX, length: Math.round((d.floorY - d.wallTop) * 0.12) }
      : null;

  const rugWidth = Math.round(d.width * (d.narrow ? 0.4 : 0.24));
  return {
    deskWidth: d.deskWidth,
    chair: { x: d.chairX, width: d.chairWidth },
    wallShelves,
    posters,
    clock,
    garland: { x0: d.wallLeft + 14, x1: d.wallRight - 14, y: d.wallTop + GARLAND_Y },
    hangLamp,
    floorLamp,
    rug: { x: Math.round(d.width * (d.narrow ? 0.3 : 0.38)), width: rugWidth },
  };
}
