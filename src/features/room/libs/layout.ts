export type FurnitureId =
  'desk' | 'shelf' | 'record' | 'door' | 'tank' | 'window' | 'plant' | 'bed';

export type FurnitureAction = 'pc' | 'skills' | 'music' | 'leave' | 'sleep';

/** ドットの長方形（左上と大きさ。y は下が正） */
export type Rect = { x: number; y: number; width: number; height: number };

/** 家具と窓。長方形はクリックで調べる範囲（絵の外形） */
export type Furniture = Rect & {
  id: FurnitureId;
  /** ナビが立つ位置（体の中心の x。ドット） */
  spotX: number;
  /** 調べたときにすること。null は飾り（クリックすると、その場所まで歩くだけ） */
  action: FurnitureAction | null;
  /** 床に立つか、壁に付くか、ほかの家具の上に載るか。↑ で調べられるのは床の家具だけ（載せた物は下の家具と横の範囲が同じため） */
  mount: 'floor' | 'wall' | 'top';
};

/** 犬の足元の y と、体の真ん中が動く範囲（ドット） */
export type DogGround = { y: number; minX: number; maxX: number };

type RoomDecor = {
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
  dog: DogGround;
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
  /** 幅の狭い部屋（スマホ）。家具を小さくし、スタンドを置かない */
  narrow: boolean;
  /** 床の家具（机・本棚・ドア・レコード・水槽・植物・ベッド）と窓。レコードは、床が狭ければ本棚の上に載る */
  furniture: readonly Furniture[];
  /**
   * 机の真ん中の椅子（後ろから見た絵）。ナビはパソコンの方を向いて座り、背中を見せる。
   * x は座る体の中心（机の立つ位置と同じ）、y は足を置く座面の高さ、width は背もたれの幅、
   * backTop は背もたれの上端（座ったナビの体のうち、これより下は背もたれに隠れる）
   */
  seat: { x: number; y: number; width: number; backTop: number };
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

/**
 * 家具の大きさ。幅が NARROW_BELOW 未満なら狭い部屋の値。
 * maxLift は、壁の高さが余る部屋で窓台を上げ、その分だけドアと本棚を高くする上限
 */
const SIZES = {
  wide: {
    marginLeft: 18,
    marginRight: 22,
    gap: 8,
    desk: 68,
    shelf: 36,
    shelfHeight: 56,
    door: 34,
    doorHeight: 71,
    doorGap: 5,
    bed: 74,
    plant: 14,
    windowMaxWidth: 110,
    maxLift: 0,
  },
  narrow: {
    marginLeft: 2,
    marginRight: 2,
    gap: 2,
    desk: 46,
    shelf: 24,
    shelfHeight: 38,
    door: 28,
    doorHeight: 50,
    doorGap: 2,
    bed: 60,
    plant: 12,
    windowMaxWidth: 50,
    maxLift: 20,
  },
} as const;

/** ベッドの幅の下限（寝転んだナビと掛け布団が収まる幅） */
const MIN_BED = 44;
/**
 * ベッドが MIN_BED に収まらない狭い部屋（幅 280px の折りたたみスマホなど）で、ほかの家具を削れる下限。
 * 前から順に、下限まで削る（机はモニターが天板に載る幅まで）
 */
const SHRINK_MIN = { desk: 38, shelf: 18, marginLeft: 0, marginRight: 0 } as const;
/** 家具が重ならず壁の中に収まる、いちばん小さい部屋（ドット）。これより小さい部屋は扱わない */
export const MIN_ROOM = { width: 130, height: 100 } as const;
/** 机（天板の上のモニターまで）の高さ */
const DESK_HEIGHT = 58;
/** 椅子の座面の高さ（床の奥の線から） */
const SEAT_HEIGHT = 14;
/**
 * 椅子の背もたれの幅と、座面からの高さ。座ったナビの体（幅 26 ドット）を背もたれで隠すので、体より広くする。
 * ナビは部屋の大きさによらず 40 ドットなので、狭い部屋でも同じ大きさ
 */
const CHAIR_WIDTH = 28;
const CHAIR_BACK_HEIGHT = 12;
/** ベッドの高さ（ヘッドボードの上まで）と、マットレスの上面の高さ */
const BED_HEIGHT = 42;
const MATTRESS_HEIGHT = 21;
/** 寝転んだ体の中心の、ベッドの左端（頭の側）からの距離 */
const PILLOW_FROM_LEFT = 24;
/** 植物の高さ（葉の先まで） */
const PLANT_HEIGHT = 41;
/** 植物の真ん中から、揺れる葉の先までの幅（毎フレーム描き直す範囲。ドア・水槽に重ねない） */
const PLANT_LEAF_HALF = { wide: 18, narrow: 14 } as const;
/** レコードプレーヤーの大きさ（本棚の上に載せるときは、本棚が狭ければ幅を縮める）と、床に置くときの台の高さ */
export const RECORD = { width: 24, height: 12 } as const;
const RECORD_STAND_HEIGHT = 20;
/** ドアの高さ（上の看板を含む）の下限 */
const MIN_DOOR_HEIGHT = 50;
export const DOOR_BODY_OFFSET = 9;
const SHELF_BELOW_DOOR = 3;
/** 水槽（台を含む）の大きさ */
const TANK = { width: 38, height: 40 } as const;
/** 犬の絵の大きさ（どの姿も、どちらを向いても、体の真ん中と足元からこの範囲に収まる） */
export const DOG = { width: 20, height: 13 } as const;
/** 犬がいつもの場所から左右に歩く距離 */
const DOG_REACH = { wide: 24, narrow: 14 } as const;
/** ガーランドの高さ（天井の下からのずれ）と、窓・飾りを置ける上端（ガーランドの下） */
const GARLAND_Y = 14;
const DECOR_TOP = 30;
/** 窓の下端（窓台）を床の上端からどれだけ上に置くか（下限）。下の家具（植物・本棚）に重ならない高さ */
const WINDOW_SILL_GAP = 60;
/** 窓の下限の高さ。これより低くしか掛けられない（背の低い横向きのスマホ）ときは、窓を掛けない */
const WINDOW_MIN_HEIGHT = 16;
/** 広い部屋の窓の高さの上限 */
const WIDE_WINDOW_MAX_HEIGHT = 130;
/** 狭い部屋の窓の高さの、幅に対する比の上限。縦に長い部屋で、窓が壁の大半を占めないようにする */
const WINDOW_MAX_ASPECT = 1.1;
/** 窓の周り（カーテン・カーテンレール・窓台）が窓の外へはみ出す量。窓の絵を毎フレーム描き直す範囲 */
export const WINDOW_MARGIN = { x: 20, top: 10, bottom: 10 } as const;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * 部屋の大きさ（ドット）から、家具と飾りの配置を決める。
 *
 * 机を左の壁際（椅子は机の真ん中の手前）、ベッドを右の壁際に置き、本棚とドアを机の右に並べる。残りの床の上の壁に窓を掛け、
 * 床が空いていればレコードの台・植物・水槽を置く。狭い部屋ではベッドを縮めて詰め、それでも入らなければドアを付けない。
 * 縦に長い部屋（スマホの縦向き）では、窓を幅に見合う高さまでにして窓台を上げ、ドアと本棚を高くする。上の壁には棚・ポスター・時計を足す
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

  // 床の家具を左から並べる（椅子は机の真ん中の手前に置くので、幅を取らない）。
  // ベッドが MIN_BED に収まらなければ、机・本棚・余白を削る
  let short = Math.max(
    0,
    s.marginLeft + s.desk + 2 * s.gap + s.shelf + MIN_BED + s.marginRight - (wallRight - wallLeft)
  );
  const cut = (value: number, min: number): number => {
    const amount = Math.min(short, value - min);
    short -= amount;
    return value - amount;
  };
  const deskWidth = cut(s.desk, SHRINK_MIN.desk);
  const shelfWidth = cut(s.shelf, SHRINK_MIN.shelf);
  const marginLeft = cut(s.marginLeft, SHRINK_MIN.marginLeft);
  const marginRight = cut(s.marginRight, SHRINK_MIN.marginRight);

  const deskX = wallLeft + marginLeft;
  const shelfX = deskX + deskWidth + s.gap;
  const shelfRight = shelfX + shelfWidth;
  const bedRight = wallRight - marginRight;
  const bedSpace = bedRight - (shelfRight + s.gap);
  const doorSpace = s.door + s.doorGap * 2 - s.gap;
  const hasDoor = bedSpace - doorSpace >= MIN_BED;
  const bedWidth = Math.max(MIN_BED, Math.min(s.bed, bedSpace - (hasDoor ? doorSpace : 0)));
  const bedX = bedRight - bedWidth;
  const doorX = shelfRight + s.doorGap;

  // 本棚（ドアがあればドア）とベッドのあいだの床。窓はこの上の壁に掛け、植物と水槽は入れば置く
  const freeLeft = hasDoor ? doorX + s.door : shelfRight;
  const freeRight = bedX;
  const freeCenter = Math.round((freeLeft + freeRight) / 2);

  const windowWidth = narrow
    ? clamp(Math.round(width * 0.23), 36, s.windowMaxWidth)
    : Math.min(s.windowMaxWidth, Math.round(width * 0.17));
  // 広い部屋では、カーテンがドアの真上に掛からないよう右へ寄せる
  const windowX = clamp(
    freeCenter - Math.round(windowWidth / 2),
    narrow ? wallLeft + WINDOW_MARGIN.x : freeLeft + 2 + WINDOW_MARGIN.x,
    wallRight - WINDOW_MARGIN.x - windowWidth
  );
  // 窓台は床から WINDOW_SILL_GAP 上、窓の上端はガーランドの下（DECOR_TOP）まで。入らなければ掛けない
  const windowSpace = floorY - WINDOW_SILL_GAP - (wallTop + DECOR_TOP + WINDOW_MARGIN.top);
  const windowHeight = Math.min(
    narrow ? Math.round(windowWidth * WINDOW_MAX_ASPECT) : WIDE_WINDOW_MAX_HEIGHT,
    windowSpace
  );
  const lift = clamp(windowSpace - windowHeight, 0, s.maxLift);
  const windowBottom = floorY - WINDOW_SILL_GAP - lift;
  const win: Rect | null =
    windowHeight >= WINDOW_MIN_HEIGHT
      ? { x: windowX, y: windowBottom - windowHeight, width: windowWidth, height: windowHeight }
      : null;

  // 机の真ん中に立ち、椅子に座る
  const desk: Furniture = {
    id: 'desk',
    x: deskX,
    y: backY - DESK_HEIGHT,
    width: deskWidth,
    height: DESK_HEIGHT,
    spotX: deskX + Math.round(deskWidth / 2),
    action: 'pc',
    mount: 'floor',
  };
  const doorHeight = Math.max(
    MIN_DOOR_HEIGHT,
    Math.min(s.doorHeight + lift, backY - wallTop - DECOR_TOP)
  );
  const shelfHeight = hasDoor
    ? Math.min(s.shelfHeight + lift, doorHeight - DOOR_BODY_OFFSET - SHELF_BELOW_DOOR)
    : s.shelfHeight + lift;
  const furniture: Furniture[] = [
    desk,
    {
      id: 'shelf',
      x: shelfX,
      y: backY - shelfHeight,
      width: shelfWidth,
      height: shelfHeight,
      spotX: shelfX + Math.round(shelfWidth / 2),
      action: 'skills',
      mount: 'floor',
    },
  ];
  if (hasDoor) {
    furniture.push({
      id: 'door',
      x: doorX,
      y: backY - doorHeight,
      width: s.door,
      height: doorHeight,
      spotX: doorX + Math.round(s.door / 2),
      action: 'leave',
      mount: 'floor',
    });
  }
  // レコードは、床が空いていればドアの右の台に載せる（前に立って ↑ で調べられるように）。空いていなければ本棚の上
  const standX = freeLeft + s.doorGap;
  const hasStand = hasDoor && standX + RECORD.width + s.gap <= freeRight;
  const recordY = backY - shelfHeight - RECORD.height;
  if (hasStand) {
    furniture.push({
      id: 'record',
      x: standX,
      y: backY - RECORD_STAND_HEIGHT - RECORD.height,
      width: RECORD.width,
      height: RECORD_STAND_HEIGHT + RECORD.height,
      spotX: standX + Math.round(RECORD.width / 2),
      action: 'music',
      mount: 'floor',
    });
  } else if (recordY >= wallTop + DECOR_TOP) {
    const recordWidth = Math.min(RECORD.width, shelfWidth - 2);
    furniture.push({
      id: 'record',
      x: shelfX + Math.round((shelfWidth - recordWidth) / 2),
      y: recordY,
      width: recordWidth,
      height: RECORD.height,
      spotX: shelfX + Math.round(shelfWidth / 2),
      action: 'music',
      mount: 'top',
    });
  }
  if (win) {
    furniture.push({
      id: 'window',
      ...win,
      spotX: win.x + Math.round(win.width / 2),
      action: null,
      mount: 'wall',
    });
  }

  // 植物は空いた床に入るときだけ置く。広い部屋は窓の右、狭い部屋は空いた床の右寄り
  const leafHalf = narrow ? PLANT_LEAF_HALF.narrow : PLANT_LEAF_HALF.wide;
  const floorLeft = hasStand ? standX + RECORD.width : freeLeft;
  const plantMin = floorLeft + leafHalf;
  const plantMax = freeRight - s.gap - Math.ceil(s.plant / 2) - (narrow ? 0 : 20);
  if (plantMax >= plantMin) {
    const preferred = narrow || !win ? plantMax : win.x + win.width + 24;
    const center = clamp(preferred, plantMin, plantMax);
    const plantX = center - Math.round(s.plant / 2);
    const tankRight = Math.min(plantX - s.gap, center - leafHalf);
    const tankLeft = floorLeft + (hasStand ? 3 : s.gap);
    if (tankRight - tankLeft >= TANK.width) {
      const tankX = Math.round((tankLeft + tankRight - TANK.width) / 2);
      furniture.push({
        id: 'tank',
        x: tankX,
        y: backY - TANK.height,
        width: TANK.width,
        height: TANK.height,
        // 水槽の左に立って、水槽の方を向く
        spotX: Math.max(floorLeft, tankX - NAVI_HALF_WIDTH),
        action: null,
        mount: 'floor',
      });
    }
    furniture.push({
      id: 'plant',
      x: plantX,
      y: backY - PLANT_HEIGHT,
      width: s.plant,
      height: PLANT_HEIGHT,
      // 植物の左に立って、植物の方を向く
      spotX: Math.max(floorLeft, plantX - NAVI_HALF_WIDTH),
      action: null,
      mount: 'floor',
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
    mount: 'floor',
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
    shelfX,
    shelfWidth,
    shelfHeight,
    win,
    freeCenter,
    bedX,
    bedWidth,
    freeLeft: plant ? plant.x + plant.width : floorLeft,
    movingRight: plant ? plant.x + Math.round(s.plant / 2) + leafHalf + 1 : floorLeft,
    walkY,
    floorItems: furniture.filter((f) => f.mount !== 'wall'),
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
    seat: {
      x: desk.spotX,
      y: backY - SEAT_HEIGHT,
      width: CHAIR_WIDTH,
      backTop: backY - SEAT_HEIGHT - CHAIR_BACK_HEIGHT,
    },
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
  shelfX: number;
  shelfWidth: number;
  shelfHeight: number;
  /** 窓（掛けられなければ null） */
  win: Rect | null;
  /** 本棚とベッドのあいだの床の真ん中（窓が無いときに時計を掛ける） */
  freeCenter: number;
  bedX: number;
  bedWidth: number;
  /** ベッドの左の空いた床の左端 */
  freeLeft: number;
  /** 床の家具のうち、毎フレーム描き直すもの（ドア・レコード・植物）の右端 */
  movingRight: number;
  walkY: number;
  /** 床の家具と、その上に載せた物の外形（壁の飾りを重ねないため） */
  floorItems: readonly Rect[];
};

/** 2 つの長方形が重なるか（gap だけ離れていなければ重なりとみなす） */
export const overlaps = (a: Rect, b: Rect, gap = 0): boolean =>
  a.x < b.x + b.width + gap &&
  b.x < a.x + a.width + gap &&
  a.y < b.y + b.height + gap &&
  b.y < a.y + a.height + gap;

/**
 * 犬の居場所。広い部屋では下のお知らせの右、狭い部屋では右下のチャットログの左（ラグの上）で、文字に隠れない。
 * 床が浅く、頭が後ろの家具に掛かる部屋では、毎フレーム描き直す家具を避けて、その右（ベッドの前）に出す
 */
function layoutDog(d: DecorInput, rugX: number): DogGround {
  const y = d.walkY - 1;
  const half = DOG.width / 2;
  const left = (y - DOG.height >= d.backY ? d.wallLeft : d.movingRight) + half;
  const reach = d.narrow ? DOG_REACH.narrow : DOG_REACH.wide;
  const home = Math.max(d.narrow ? rugX + 20 : Math.round(d.width * 0.68), left);
  return { y, minX: Math.max(home - reach, left), maxX: home + reach };
}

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
    addPoster({ x: d.shelfX + 4, y: d.backY - d.shelfHeight - 50, width: 26, height: 34 });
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
  const floorLamp = !d.narrow && floorLampX > d.freeLeft + 4 ? { x: floorLampX } : null;

  const hangX = Math.round(d.width * 0.38);
  const hangLamp =
    !d.narrow &&
    (!windowArea || hangX + 8 < windowArea.x || hangX - 8 > windowArea.x + windowArea.width)
      ? { x: hangX, length: Math.round((d.floorY - d.wallTop) * 0.12) }
      : null;

  const rugWidth = Math.round(d.width * (d.narrow ? 0.4 : 0.24));
  const rugX = Math.round(d.width * (d.narrow ? 0.3 : 0.38));
  return {
    wallShelves,
    posters,
    clock,
    garland: { x0: d.wallLeft + 14, x1: d.wallRight - 14, y: d.wallTop + GARLAND_Y },
    hangLamp,
    floorLamp,
    rug: { x: rugX, width: rugWidth },
    dog: layoutDog(d, rugX),
  };
}
