# 左下のドット絵ロボット（マスコット） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ログイン後の全ページの左下に、Three.js で描くドット絵のロボットを表示し、ポインターの方を向く・屈伸・まばたき・ジャンプ・顔の画面の切り替えをさせる。

**Architecture:** 計算（グリッド・向き・シルエット・色・顔の画面の状態・きっかけの判定・眠り）は React と WebGL から切り離した純粋な TypeScript にしてユニットテストする。`RobotRenderer` クラスが Three.js で体だけを粗い解像度で描き、パーツをドットのブロックで描き足して表示用キャンバスに写す。`Mascot` コンポーネントがイベントを集めて `RobotRenderer` と `FaceController` に渡し、`dynamic(..., { ssr: false })` で `src/app/(login)/layout.tsx` から読み込む。

**Tech Stack:** Next.js 16.4.6（App Router）、React 19、Jotai 3、three 0.187.0 / @types/three 0.187.0、CSS Modules、Vitest + jsdom、Playwright。

**Spec:** `docs/superpowers/specs/2026-12-07-pixel-robot-mascot-design.md`（動く見本: `docs/superpowers/specs/2026-12-07-pixel-robot-mascot-mockup.html`。描き方の数値で迷ったら、見本の `vB2` パターン・`clean` モード・`drawBlocks` を正とする）

## Global Constraints

- 大きさ: 画面の幅 768px 以上は 80px（40×40 ドット）、768px 未満は 60px（30×30 ドット）。1 ドット = 2 CSS px
- 位置: `position: fixed; left: 20px; bottom: 20px`。`z-index` は PageTop（9998）より下（`9990`）
- 色（ライト / ダーク）: 体 `#c9ccd3` / `#b4b8c0`、足・耳・棒 `#3d3f47` / `#5a5d66`、画面 `#23252b` / `#111214`、目・光 `#ff8a1f` / `#5fb8ec`
- キャラクター全体は `aria-hidden="true"`、フォーカスを受けない。`@media print` で非表示
- WebGL が使えないときは何も表示せず、`console.warn` を 1 回だけ出す
- `prefers-reduced-motion: reduce` では動きを止める（顔の画面の切り替えは行う。読み込み中の点は流さない）
- タブが `hidden` のあいだは描画を止める。描画は最大 15 回／秒
- CSS Modules はネスト構文を使わない。新しい CSS ファイルの先頭に `@layer reset, variables, base, components, feature, page, utilities, overwrite;` を書く
- `npx -y react-doctor@latest . --verbose` の指摘 0 件を維持する
- コミットは conventional commit（日本語の本文）。メッセージの末尾に次の 2 行を付ける:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01S6NPruQ2eo7jky46t66J2h`
- 作業ブランチは `main` から作る `feat/pixel-robot-mascot`。push・PR は `/pre-push` を通してから、ユーザーの承認を得て行う

## Review Focus

1. **最初の読み込みでびっくりしない**: `themeAtom` の初期値は `'light'` で、`ThemeProvider` がマウント後に `data-theme` の値（ダークなど）に合わせる。この変化をテーマ切替と数えると、ダークの人はページを開くたびにびっくりする。マウント時の `document.documentElement.dataset.theme` と比べて判定する（Task 6 のテスト）
2. **読み込み中のまま止まらない**: パスもクエリも変わらないリンク（今のページ・`#` 付き）はきっかけにしない。移動が失敗しても 10 秒で打ち切る（Task 3・Task 4 のテスト）
3. **連打しても崩れない**: ジャンプ中のクリックはジャンプをやり直さず、にっこりの時間だけ延ばす（Task 3・Task 5）
4. **768px をまたぐリサイズ**: 80px ⇔ 60px が切り替わり、レンダラーを作り直さず（メモリを増やさず）、ドットが不ぞろいにならない（Task 5 の `setSize`、Task 7 の e2e）
5. **WebGL のコンテキストが失われる**: `webglcontextlost` で描画を止め、エラーを出し続けない（Task 5）

---

## ファイル構成

| ファイル | 役割 |
|---|---|
| `src/features/mascot/libs/grid.ts` | 大きさ → ドット数、デバイスピクセル、向きの段階、ポインターの正規化、目のずれ |
| `src/features/mascot/libs/palette.ts` | テーマごとの色 |
| `src/features/mascot/libs/silhouette.ts` | 体のアルファから端・てっぺん・下端を求める。耳のボルトの列 |
| `src/features/mascot/libs/faces.ts` | 顔の画面のビットマップと名前 |
| `src/features/mascot/libs/faceController.ts` | 顔の画面の状態（優先度・長さ） |
| `src/features/mascot/libs/triggers.ts` | サイト内リンクの判定、最後まで読んだかの判定 |
| `src/features/mascot/libs/idle.ts` | 眠りの判定 |
| `src/features/mascot/renderer/RobotRenderer.ts` | Three.js の描画（WebGL。ユニットテストしない） |
| `src/features/mascot/components/Mascot.tsx` | イベントを集めて描画に渡す |
| `src/features/mascot/components/MascotClient.tsx` | `dynamic(..., { ssr: false })` |
| `src/features/mascot/styles/Mascot.module.css` | 位置・大きさ・印刷時の非表示 |
| `src/features/mascot/index.ts` | `export { MascotClient }` |
| `src/app/(login)/layout.tsx` | `<MascotClient />` を置く |

ユニットテストは `tests/unit/features/mascot/` に、e2e は `tests/e2e/feature/mascot/mascot.spec.ts` と `tests/e2e/guest/mascot.spec.ts` に置く。

---

### Task 1: ブランチ・設計書・グリッドと色の計算

**Files:**
- Create: `src/features/mascot/libs/grid.ts`, `src/features/mascot/libs/palette.ts`
- Test: `tests/unit/features/mascot/grid.test.ts`, `tests/unit/features/mascot/palette.test.ts`

**Interfaces:**
- Produces:
  - `type MascotSize = 80 | 60`
  - `const DOT_CSS_PX = 2`
  - `sizeForViewport(isWide: boolean): MascotSize`
  - `cellsFor(size: MascotSize): number`（80 → 40、60 → 30）
  - `devicePxPerDot(dpr: number): number`（`max(1, round(2 × dpr))`）
  - `turnStep(nx: number): -2 | -1 | 0 | 1 | 2`（`round(nx × 2)` を −2〜2 に収める）
  - `TURN_RAD_PER_STEP = 0.17`
  - `normalizePointer(px: number, py: number, rect: { cx: number; cy: number }, viewport: { w: number; h: number }): { nx: number; ny: number }`（`(px − cx) / (w / 2)`、`(py − cy) / (h / 2)` を −1〜1 に収める）
  - `eyeOffset(nx: number, ny: number): { x: number; y: number }`（`x = nx × 0.045`、`y = −ny × 0.035`）
  - `type MascotPalette = { body: string; dark: string; screen: string; glow: string }`
  - `paletteFor(theme: Theme): MascotPalette`（`Theme` は `@/src/features/theme` から）

- [ ] **Step 1: ブランチを作り、設計書と見本をコミットする**

```bash
git switch -c feat/pixel-robot-mascot main
git add docs/superpowers/specs/2026-12-07-pixel-robot-mascot-design.md docs/superpowers/specs/2026-12-07-pixel-robot-mascot-mockup.html docs/superpowers/plans/2026-12-07-pixel-robot-mascot.md
git commit -m "docs: 左下のドット絵ロボットの設計書と実装計画を追加する"
```

- [ ] **Step 2: 失敗するテストを書く**

```ts
// tests/unit/features/mascot/grid.test.ts
import { describe, expect, it } from 'vitest';
import { cellsFor, devicePxPerDot, eyeOffset, normalizePointer, sizeForViewport, turnStep } from '@/src/features/mascot/libs/grid';

describe('grid', () => {
  it('幅 768px 以上は 80px、未満は 60px', () => {
    expect(sizeForViewport(true)).toBe(80);
    expect(sizeForViewport(false)).toBe(60);
  });
  it('1 ドット 2px でドット数を決める', () => {
    expect(cellsFor(80)).toBe(40);
    expect(cellsFor(60)).toBe(30);
  });
  it('1 ドットのデバイスピクセルは整数', () => {
    expect(devicePxPerDot(1)).toBe(2);
    expect(devicePxPerDot(2)).toBe(4);
    expect(devicePxPerDot(1.5)).toBe(3);
    expect(devicePxPerDot(1.25)).toBe(3);
    expect(devicePxPerDot(0.25)).toBe(1);
  });
  it('向きは 5 段階', () => {
    expect(turnStep(0)).toBe(0);
    expect(turnStep(0.24)).toBe(0);
    expect(turnStep(0.26)).toBe(1);
    expect(turnStep(-1)).toBe(-2);
    expect(turnStep(5)).toBe(2);
  });
  it('ポインターを −1〜1 に正規化する', () => {
    expect(normalizePointer(60, 700, { cx: 60, cy: 700 }, { w: 1200, h: 800 })).toEqual({ nx: 0, ny: 0 });
    expect(normalizePointer(660, 300, { cx: 60, cy: 700 }, { w: 1200, h: 800 })).toEqual({ nx: 1, ny: -1 });
    expect(normalizePointer(5000, 700, { cx: 60, cy: 700 }, { w: 1200, h: 800 }).nx).toBe(1);
  });
  it('目のずれ', () => {
    expect(eyeOffset(1, -1)).toEqual({ x: 0.045, y: 0.035 });
  });
});
```

```ts
// tests/unit/features/mascot/palette.test.ts
import { expect, it } from 'vitest';
import { paletteFor } from '@/src/features/mascot/libs/palette';

it('テーマごとの色', () => {
  expect(paletteFor('light')).toEqual({ body: '#c9ccd3', dark: '#3d3f47', screen: '#23252b', glow: '#ff8a1f' });
  expect(paletteFor('dark')).toEqual({ body: '#b4b8c0', dark: '#5a5d66', screen: '#111214', glow: '#5fb8ec' });
});
```

- [ ] **Step 3: 失敗を確かめる**

Run: `npx vitest run tests/unit/features/mascot`
Expected: FAIL（モジュールが無い）

- [ ] **Step 4: `grid.ts` と `palette.ts` を Interfaces のとおりに実装する**

`-0` が `toEqual` で `0` と区別されないよう、`normalizePointer` と `turnStep` は `+ 0` などで `-0` を出さない。

- [ ] **Step 5: 通ることを確かめる**

Run: `npx vitest run tests/unit/features/mascot`
Expected: PASS

- [ ] **Step 6: コミット**

```bash
git add src/features/mascot/libs tests/unit/features/mascot
git commit -m "feat: マスコットのグリッド・向き・色の計算を追加する"
```

---

### Task 2: シルエットと耳のボルトの位置

**Files:**
- Create: `src/features/mascot/libs/silhouette.ts`
- Test: `tests/unit/features/mascot/silhouette.test.ts`

**Interfaces:**
- Produces:
  - `type Silhouette = { width: number; height: number; filled(x: number, y: number): boolean; topRow(x: number): number | null; bottomRow(): number | null; rowSpan(y: number): { min: number; max: number } | null }`
  - `readSilhouette(rgba: Uint8ClampedArray, width: number, height: number): Silhouette`（アルファ > 8 を「体がある」とする。WebGL の読み出しは上下が逆なので、呼ぶ側で上を 0 にそろえて渡す）
  - `boltX(args: { side: -1 | 1; turned: boolean; projectedX: number; cols: number; boltW: number; span: { min: number; max: number } }): number`
    - 正面（`turned: false`）: 右 `span.max + 1`、左 `span.min − boltW`
    - 横向き（`turned: true`）: 右 `floor(projectedX) − floor(boltW / 2)`、左 `cols − floor(cols − projectedX) − ceil(boltW / 2)`

- [ ] **Step 1: 失敗するテストを書く**

```ts
// tests/unit/features/mascot/silhouette.test.ts
import { describe, expect, it } from 'vitest';
import { boltX, readSilhouette } from '@/src/features/mascot/libs/silhouette';

/** '#' を不透明にした RGBA を作る */
function rgba(rows: string[]) {
  const h = rows.length, w = rows[0].length, data = new Uint8ClampedArray(w * h * 4);
  rows.forEach((r, y) => [...r].forEach((c, x) => { if (c === '#') data[(y * w + x) * 4 + 3] = 255; }));
  return { data, w, h };
}

describe('readSilhouette', () => {
  const { data, w, h } = rgba(['......', '..##..', '.####.', '.####.', '......']);
  const s = readSilhouette(data, w, h);
  it('てっぺん・下端・行の範囲', () => {
    expect(s.topRow(2)).toBe(1);
    expect(s.topRow(1)).toBe(2);
    expect(s.topRow(0)).toBeNull();
    expect(s.bottomRow()).toBe(3);
    expect(s.rowSpan(2)).toEqual({ min: 1, max: 4 });
    expect(s.rowSpan(0)).toBeNull();
  });
  it('範囲外は空', () => {
    expect(s.filled(-1, 2)).toBe(false);
    expect(s.filled(6, 2)).toBe(false);
  });
});

describe('boltX', () => {
  it('正面では体の端にすき間なく付く', () => {
    const span = { min: 4, max: 35 };
    expect(boltX({ side: 1, turned: false, projectedX: 0, cols: 40, boltW: 1, span })).toBe(36);
    expect(boltX({ side: -1, turned: false, projectedX: 0, cols: 40, boltW: 1, span })).toBe(3);
  });
  it('横向きでは左右の丸め方がそろう（鏡に映した位置）', () => {
    const span = { min: 0, max: 0 };
    const right = boltX({ side: 1, turned: true, projectedX: 33.4, cols: 40, boltW: 1, span });
    const left = boltX({ side: -1, turned: true, projectedX: 40 - 33.4, cols: 40, boltW: 1, span });
    expect(right).toBe(33);
    expect(left).toBe(40 - 1 - 33);
  });
});
```

- [ ] **Step 2: 失敗を確かめる**

Run: `npx vitest run tests/unit/features/mascot/silhouette.test.ts`
Expected: FAIL

- [ ] **Step 3: `silhouette.ts` を実装する**

`readSilhouette` は列ごとのてっぺんと行ごとの範囲を最初に 1 回だけ計算して持つ（1 フレームに 1 回の読み取りで済ませるため）。

- [ ] **Step 4: 通ることを確かめる**

Run: `npx vitest run tests/unit/features/mascot/silhouette.test.ts`
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/features/mascot/libs/silhouette.ts tests/unit/features/mascot/silhouette.test.ts
git commit -m "feat: マスコットのシルエットと耳のボルトの位置を計算する"
```

---

### Task 3: 顔の画面のビットマップと状態

**Files:**
- Create: `src/features/mascot/libs/faces.ts`, `src/features/mascot/libs/faceController.ts`
- Test: `tests/unit/features/mascot/faces.test.ts`, `tests/unit/features/mascot/faceController.test.ts`

**Interfaces:**
- Produces:
  - `type FaceName = 'eyes' | 'smile' | 'surprise' | 'loading' | 'check' | 'heart'`
  - `const FACE_BITMAPS: Record<Exclude<FaceName, 'eyes' | 'loading'>, readonly string[]>`（`'#'` が点く。見本の値をそのまま使う）
    - `smile`: `['.#.....#.', '#.#...#.#']`
    - `surprise`: `['###.###', '#.#.#.#', '###.###']`
    - `heart`: `['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...']`
    - `check`: `['......#', '.....#.', '#...#..', '.#.#...', '..#....']`
  - `loadingBitmap(litIndex: 0 | 1 | 2 | 'all'): readonly string[]`（`['#.#.#']` の 3 つの点のうち、点いた点だけ `'#'`、ほかは暗く描くため `'o'`）
  - `type FaceEvent = 'click' | 'navStart' | 'navEnd' | 'theme' | 'readEnd'`
  - `class FaceController { request(event: FaceEvent, now: number): void; current(now: number): FaceName; }`
    - 優先度: `navStart`/`navEnd` 4 ＞ `theme` 3 ＞ `click` 2 ＞ `readEnd` 1
    - 長さ（ms）: `click` → `smile` 1500、`theme` → `surprise` 1200、`readEnd` → `heart` 2500、`navStart` → `loading` 10000（打ち切り）、`navEnd` → `check` 800
    - 表示中のものより優先度が低い要求は捨てる。同じか高ければ置き換える
    - `navEnd` は `loading` を表示しているときだけ `check` にする（それ以外は捨てる）
    - 期限が切れたら `'eyes'`

- [ ] **Step 1: 失敗するテストを書く**

```ts
// tests/unit/features/mascot/faces.test.ts
import { expect, it } from 'vitest';
import { FACE_BITMAPS, loadingBitmap } from '@/src/features/mascot/libs/faces';

it('60px の画面（縁 1 ドットを除いて 13×9）に収まる', () => {
  for (const rows of [...Object.values(FACE_BITMAPS), loadingBitmap('all')]) {
    expect(rows.length).toBeLessThanOrEqual(9);
    for (const r of rows) expect(r.length).toBeLessThanOrEqual(13);
  }
});
it('読み込み中は 1 つずつ点く', () => {
  expect(loadingBitmap(0)).toEqual(['#.o.o']);
  expect(loadingBitmap(2)).toEqual(['o.o.#']);
  expect(loadingBitmap('all')).toEqual(['#.#.#']);
});
```

```ts
// tests/unit/features/mascot/faceController.test.ts
import { describe, expect, it } from 'vitest';
import { FaceController } from '@/src/features/mascot/libs/faceController';

describe('FaceController', () => {
  it('いつもは目', () => {
    expect(new FaceController().current(0)).toBe('eyes');
  });
  it('クリックで 1.5 秒にっこり', () => {
    const f = new FaceController();
    f.request('click', 0);
    expect(f.current(1499)).toBe('smile');
    expect(f.current(1500)).toBe('eyes');
  });
  it('連打するとにっこりが延びる', () => {
    const f = new FaceController();
    f.request('click', 0);
    f.request('click', 1000);
    expect(f.current(2400)).toBe('smile');
  });
  it('優先度の低い要求は捨てる', () => {
    const f = new FaceController();
    f.request('theme', 0);
    f.request('click', 100);
    expect(f.current(200)).toBe('surprise');
    expect(f.current(1300)).toBe('eyes');
  });
  it('高い要求は置き換える', () => {
    const f = new FaceController();
    f.request('readEnd', 0);
    f.request('navStart', 100);
    expect(f.current(200)).toBe('loading');
  });
  it('移動が終わるとチェックを 0.8 秒', () => {
    const f = new FaceController();
    f.request('navStart', 0);
    f.request('navEnd', 500);
    expect(f.current(1299)).toBe('check');
    expect(f.current(1300)).toBe('eyes');
  });
  it('読み込み中は 10 秒で打ち切る', () => {
    const f = new FaceController();
    f.request('navStart', 0);
    expect(f.current(9999)).toBe('loading');
    expect(f.current(10000)).toBe('eyes');
  });
  it('読み込み中でなければ navEnd は何もしない', () => {
    const f = new FaceController();
    f.request('navEnd', 0);
    expect(f.current(1)).toBe('eyes');
  });
});
```

- [ ] **Step 2: 失敗を確かめる**

Run: `npx vitest run tests/unit/features/mascot/faces.test.ts tests/unit/features/mascot/faceController.test.ts`
Expected: FAIL

- [ ] **Step 3: `faces.ts` と `faceController.ts` を実装する**

- [ ] **Step 4: 通ることを確かめる**

Run: 同上
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/features/mascot/libs/faces.ts src/features/mascot/libs/faceController.ts tests/unit/features/mascot/faces.test.ts tests/unit/features/mascot/faceController.test.ts
git commit -m "feat: マスコットの顔の画面の表示と切り替えの規則を追加する"
```

---

### Task 4: きっかけの判定と眠り

**Files:**
- Create: `src/features/mascot/libs/triggers.ts`, `src/features/mascot/libs/idle.ts`
- Test: `tests/unit/features/mascot/triggers.test.ts`, `tests/unit/features/mascot/idle.test.ts`

**Interfaces:**
- Produces:
  - `isInternalNavigationClick(event: Pick<MouseEvent, 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented' | 'target'>, current: { origin: string; pathname: string; search: string }): boolean`
    - `target` から `closest('a[href]')` で `a` を探す。次のどれかなら `false`: 主ボタン以外、修飾キー、`defaultPrevented`、`download` 属性、`target` 属性（空でない）、オリジンが違う、`pathname` と `search` がどちらも今と同じ
  - `shouldShowHeart(s: { scrollY: number; innerHeight: number; scrollHeight: number; alreadyShown: boolean }): boolean`（`!alreadyShown && scrollHeight >= innerHeight × 1.5 && scrollY + innerHeight >= scrollHeight − 4`）
  - `const IDLE_MS = 60_000`
  - `class IdleTracker { constructor(now: number); markActive(now: number): void; isAsleep(now: number): boolean }`（最後の操作から `IDLE_MS` 以上で眠る）

- [ ] **Step 1: 失敗するテストを書く**

```ts
// tests/unit/features/mascot/triggers.test.ts
import { describe, expect, it } from 'vitest';
import { isInternalNavigationClick, shouldShowHeart } from '@/src/features/mascot/libs/triggers';

const here = { origin: 'http://localhost:3000', pathname: '/blog/', search: '' };
function click(html: string, extra: Partial<MouseEvent> = {}) {
  document.body.innerHTML = html;
  const target = document.querySelector('[data-t]') as Element;
  return { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, target, ...extra } as MouseEvent;
}

describe('isInternalNavigationClick', () => {
  it('サイト内の別ページ', () => {
    expect(isInternalNavigationClick(click('<a href="/resume/"><span data-t>x</span></a>'), here)).toBe(true);
    expect(isInternalNavigationClick(click('<a data-t href="/blog/?page=2">x</a>'), here)).toBe(true);
  });
  it('対象外', () => {
    expect(isInternalNavigationClick(click('<a data-t href="/blog/">x</a>'), here)).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/blog/#top">x</a>'), here)).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="https://example.com/">x</a>'), here)).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/a/" target="_blank">x</a>'), here)).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/a.pdf" download>x</a>'), here)).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { metaKey: true }), here)).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { button: 1 }), here)).toBe(false);
    expect(isInternalNavigationClick(click('<a data-t href="/a/">x</a>', { defaultPrevented: true }), here)).toBe(false);
    expect(isInternalNavigationClick(click('<button data-t>x</button>'), here)).toBe(false);
  });
});

describe('shouldShowHeart', () => {
  it('長いページの一番下で 1 回だけ', () => {
    expect(shouldShowHeart({ scrollY: 1196, innerHeight: 800, scrollHeight: 2000, alreadyShown: false })).toBe(true);
    expect(shouldShowHeart({ scrollY: 1000, innerHeight: 800, scrollHeight: 2000, alreadyShown: false })).toBe(false);
    expect(shouldShowHeart({ scrollY: 1200, innerHeight: 800, scrollHeight: 2000, alreadyShown: true })).toBe(false);
  });
  it('短いページでは出さない', () => {
    expect(shouldShowHeart({ scrollY: 300, innerHeight: 800, scrollHeight: 1100, alreadyShown: false })).toBe(false);
  });
});
```

`href` の解決は `new URL(a.getAttribute('href'), current.origin + current.pathname)` で行う（jsdom の `location` に依存しない）。

```ts
// tests/unit/features/mascot/idle.test.ts
import { expect, it } from 'vitest';
import { IDLE_MS, IdleTracker } from '@/src/features/mascot/libs/idle';

it('60 秒操作が無いと眠り、操作で起きる', () => {
  const t = new IdleTracker(0);
  expect(t.isAsleep(IDLE_MS - 1)).toBe(false);
  expect(t.isAsleep(IDLE_MS)).toBe(true);
  t.markActive(IDLE_MS + 10);
  expect(t.isAsleep(IDLE_MS + 11)).toBe(false);
});
```

- [ ] **Step 2: 失敗を確かめる**

Run: `npx vitest run tests/unit/features/mascot/triggers.test.ts tests/unit/features/mascot/idle.test.ts`
Expected: FAIL

- [ ] **Step 3: `triggers.ts` と `idle.ts` を実装する**

- [ ] **Step 4: 通ることを確かめる**

Run: 同上
Expected: PASS

- [ ] **Step 5: コミット**

```bash
git add src/features/mascot/libs/triggers.ts src/features/mascot/libs/idle.ts tests/unit/features/mascot/triggers.test.ts tests/unit/features/mascot/idle.test.ts
git commit -m "feat: マスコットの反応のきっかけと眠りの判定を追加する"
```

---

### Task 5: three の導入と `RobotRenderer`

**Files:**
- Modify: `package.json`, `package-lock.json`
- Create: `src/features/mascot/renderer/RobotRenderer.ts`

**Interfaces:**
- Consumes: Task 1〜4 のすべて
- Produces:
  ```ts
  type RobotRendererOptions = {
    size: MascotSize; theme: Theme; reducedMotion: boolean;
    faces: FaceController; idle: IdleTracker;
    onFaceChange: (face: FaceName | 'sleep') => void;
  };
  class RobotRenderer {
    static create(canvas: HTMLCanvasElement, options: RobotRendererOptions): RobotRenderer | null; // WebGL が使えなければ null（console.warn は 1 回）
    setSize(size: MascotSize): void;      // 表示用キャンバスの大きさと内部の粗いレンダーターゲットを作り直す（WebGLRenderer は作り直さない）
    setTheme(theme: Theme): void;
    setReducedMotion(reduced: boolean): void;
    setPointer(clientX: number, clientY: number): void;
    jump(now: number): void;               // ジャンプ中なら何もしない
    start(): void; stop(): void; dispose(): void;
  }
  ```

- [ ] **Step 1: 依存を入れる**

```bash
npm install three@0.187.0 && npm install -D @types/three@0.187.0
```

`npm install` が install script の警告を出したら、`architecture.md` の「依存パッケージの install script（allowScripts）」に従って `deny` か `approve` で記録する。`RoundedBoxGeometry` の import パス（`three/examples/jsm/geometries/RoundedBoxGeometry.js` か `three/addons/...`）は、Context7 で three 0.187 のドキュメントを確かめる。

- [ ] **Step 2: `RobotRenderer.ts` を、見本の `vB2`・`clean` モード・`drawBlocks` から移して実装する**

設計書の「描き方」「動き」の数値を使い、次を守る。

- WebGL は `antialias: false`・`pixelRatio 1`・`alpha: true`・`preserveDrawingBuffer: false`。体だけを `cells × cells` に描き、`readPixels` で 1 フレームに 1 回アルファを読み、上下を反転して `readSilhouette` に渡す
- 表示用キャンバス（2D）は `cells × devicePxPerDot(devicePixelRatio)` 四方。`imageSmoothingEnabled = false`。体は `drawImage` で整数倍に拡大し、パーツは `fillRect` のブロックで描く。描く順番は 足 → 体の後ろのボルト → 体 → 体の上のボルト → アンテナ → 顔の画面の中身
- 顔の画面の中身: `faces.current(now)` が `'eyes'` なら、眠っていれば高さ 1 ドットの線、そうでなければ目のブロック（まばたき 3.6 秒ごとに 0.12 秒）。それ以外は `FACE_BITMAPS` / `loadingBitmap` を、画面の中心を写した位置に中央そろえで描く（`'#'` は光の色、`'o'` は光の色を画面の色へ 7 割寄せた暗い色）。読み込み中の点は 0.25 秒ごとに次へ。`reducedMotion` のときは `loadingBitmap('all')`
- 顔が変わったら（眠りは `'sleep'` として）`onFaceChange` を 1 回呼ぶ
- 描画のループは `requestAnimationFrame` で回し、前回から 1000/15 ms 未満なら描かずに戻る。`reducedMotion` のときは動きを止め（正面・屈伸なし・アンテナは点いたまま・まばたきなし）、顔の切り替えを拾うため 2 回／秒だけ描く
- `document.visibilityState === 'hidden'` のあいだはループを止め、`visible` で再開する
- `webglcontextlost` で `preventDefault()` してループを止め、`webglcontextrestored` で再開する
- `jump` は 0.55 秒。ジャンプ中の再呼び出しは無視する
- `dispose` はループ・イベント・ジオメトリ・マテリアル・レンダラー（`renderer.dispose()` と `forceContextLoss()`）を解放する

- [ ] **Step 3: 型と lint を確かめる**

Run: `npx tsc --noEmit && npx biome check src/features/mascot`
Expected: エラーなし

- [ ] **Step 4: コミット**

```bash
git add package.json package-lock.json src/features/mascot/renderer
git commit -m "feat: three を追加し、ドット絵のロボットを描くレンダラーを実装する"
```

（WebGL の見た目は Task 6 で画面に置いてから確かめる）

---

### Task 6: `Mascot` コンポーネントとレイアウトへの配置

**Files:**
- Create: `src/features/mascot/components/Mascot.tsx`, `src/features/mascot/components/MascotClient.tsx`, `src/features/mascot/styles/Mascot.module.css`, `src/features/mascot/index.ts`
- Modify: `src/app/(login)/layout.tsx`
- Test: `tests/unit/features/mascot/Mascot.test.tsx`

**Interfaces:**
- Consumes: `RobotRenderer.create`（Task 5）、`FaceController`・`IdleTracker`・`isInternalNavigationClick`・`shouldShowHeart`・`sizeForViewport`（Task 1〜4）、`themeAtom`（`@/src/features/theme/stores/atoms`）、`usePathname`・`useSearchParams`（`next/navigation`）
- Produces: `export function MascotClient(): JSX.Element`（`@/src/features/mascot`）。DOM: `<div aria-hidden="true" data-mascot data-face="eyes" data-state="ready|unsupported"><canvas /></div>`

- [ ] **Step 1: 失敗するテストを書く**

`RobotRenderer` は `vi.mock` で差し替え、`create` に渡された `onFaceChange` を取り出して呼べるようにする。`next/navigation` もモックし、`usePathname` の戻り値をテストから変えられるようにする。Jotai は `createStore` + `Provider` を使う。

```ts
// tests/unit/features/mascot/Mascot.test.tsx（要点）
it('aria-hidden で、フォーカスを受けない');
//   expect(container.querySelector('[data-mascot]')).toHaveAttribute('aria-hidden', 'true')
//   expect(container.querySelector('canvas')).not.toHaveAttribute('tabindex')
it('WebGL が使えないと data-state="unsupported" になる');
//   create が null を返すモック → data-state="unsupported"
it('最初のテーマの同期ではびっくりしない');
//   document.documentElement.dataset.theme = 'dark'; store を 'light' で作る → mount → store.set(themeAtom, 'dark')
//   → faces.request が 'theme' で呼ばれていない（FaceController.prototype.request を spy）
it('テーマを切り替えるとびっくりする');
//   上の続きで store.set(themeAtom, 'light') → request('theme', …) が呼ばれる
it('サイト内のリンクで navStart、パスが変わると navEnd');
//   <a href="/resume/"> をクリック → request('navStart')。usePathname の戻り値を '/resume/' にして rerender → request('navEnd')
it('onFaceChange で data-face が変わる');
//   取り出した onFaceChange('surprise') → data-face="surprise"
it('キャンバスの主ボタンの pointerdown でジャンプとにっこり');
//   fireEvent.pointerDown(canvas, { button: 0 }) → jump と request('click') が呼ばれる
it('外れるときに dispose する');
```

- [ ] **Step 2: 失敗を確かめる**

Run: `npx vitest run tests/unit/features/mascot/Mascot.test.tsx`
Expected: FAIL

- [ ] **Step 3: 実装する**

- `Mascot.tsx`（`'use client'`）: `useRef` でキャンバス・`FaceController`・`IdleTracker`・レンダラーを 1 つずつ持つ。`useEffect` で `RobotRenderer.create` → `start`、クリーンアップで `dispose`
  - `window` の `pointermove`・`pointerdown`（`passive: true`）→ `setPointer` と `idle.markActive`。`scroll`・`keydown` → `idle.markActive`
  - キャンバスの `pointerdown`（`button === 0`）→ `jump` と `faces.request('click')`
  - `document` の `click`（capture）→ `isInternalNavigationClick` なら `faces.request('navStart')`
  - `usePathname()` と `useSearchParams().toString()` が前回と違えば `faces.request('navEnd')` し、ハートの「表示済み」を戻す
  - `themeAtom`: マウント時の `document.documentElement.dataset.theme` を「前回の値」として持ち、違う値になったときだけ `faces.request('theme')`。`setTheme` は毎回呼ぶ
  - `scroll`（`passive: true`、`requestAnimationFrame` で間引く）→ `shouldShowHeart` なら `faces.request('readEnd')` して表示済みにする
  - `matchMedia('(min-width: 768px)')` → `setSize(sizeForViewport(matches))`。`matchMedia('(prefers-reduced-motion: reduce)')` → `setReducedMotion`。どちらも `change` を購読する
  - `onFaceChange` は `wrapper.dataset.face` を直接書き換える（再レンダーしない）
- `MascotClient.tsx`: `NotFoundTerminalClient` と同じ形で `dynamic(() => import('./Mascot').then((m) => ({ default: m.Mascot })), { ssr: false })`
- `Mascot.module.css`: 先頭に `@layer` の順番の 1 行。`@layer feature` の中に `.container { position: fixed; left: 20px; bottom: 20px; z-index: 9990; width: 80px; height: 80px; }`、`.canvas { display: block; width: 100%; height: 100%; cursor: pointer; touch-action: manipulation; }`、`@media (max-width: 767px) { .container { width: 60px; height: 60px; } }`、`.container[data-state='unsupported'] { display: none; }`、`@media print { .container { display: none; } }`。ネストは使わない
- `layout.tsx`: `<GlobalFooter />` の後に `<MascotClient />`

- [ ] **Step 4: 通ることを確かめる**

Run: `npx vitest run tests/unit/features/mascot && npx vitest run tests/unit/styles/layerOrder.test.ts`
Expected: PASS

- [ ] **Step 5: 開発サーバーで見た目を確かめる**

Run: `npm run dev` → ログインして `/` と `/blog/` を開く
Expected:
- 左下に 80px のロボット。ドットの大きさがそろい、ポインターの方を 5 段階で向き、止まると 1 ドット屈伸する
- 正面では耳が体にくっつき、横向きでは見えている側面に乗る
- クリックでジャンプ＋にっこり、テーマ切替でびっくり、サイト内リンクで読み込み中 → チェック、長い記事の一番下でハート
- ウィンドウを 768px 未満にすると 60px になる
- コンソールにエラー・警告が出ない。`npm run build` が通る（`useSearchParams` の Suspense のエラーが出たら、`Mascot` の中で `useSearchParams` を使う部分を `<Suspense fallback={null}>` で囲む）

見本（`docs/superpowers/specs/2026-12-07-pixel-robot-mascot-mockup.html`）と並べて、見た目が同じであることを確かめる。

- [ ] **Step 6: コミット**

```bash
git add src/features/mascot src/app/\(login\)/layout.tsx tests/unit/features/mascot/Mascot.test.tsx
git commit -m "feat: ログイン後のページの左下にドット絵のロボットを表示する"
```

---

### Task 7: e2e とドキュメント

**Files:**
- Create: `tests/e2e/feature/mascot/mascot.spec.ts`, `tests/e2e/guest/mascot.spec.ts`
- Modify: `.claude/reference/architecture.md`（フィーチャー構成の表に `mascot/`、PWA の節の前に「マスコット」の短い節）、`README.md`（機能の一覧があれば 1 行）

**Interfaces:**
- Consumes: Task 6 の DOM（`[data-mascot]`・`data-face`・`data-state`）

- [ ] **Step 1: e2e を書く**

```ts
// tests/e2e/feature/mascot/mascot.spec.ts（要点）
// beforeEach: page.goto('/') → const m = page.locator('[data-mascot]')
//   data-state が 'unsupported' なら test.skip(true, 'WebGL が使えないブラウザ')
test('aria-hidden で左下に表示される');
//   toHaveAttribute('aria-hidden', 'true')、boundingBox の x <= 24、幅 80（Pixel 7・iPhone 15 は 60）
test('テーマを切り替えるとびっくりする');
//   ヘッダーのテーマ切替をクリック → toHaveAttribute('data-face', 'surprise') → いずれ 'eyes'
test('サイト内のリンクで読み込み中になり、いつもの目に戻る');
//   ヘッダー（またはフッター）の「職務経歴書」以外の確実にあるリンク（例: ブログ）をクリック
//   → data-face が 'loading' か 'check' を経て 'eyes'（expect.poll で 'eyes' まで待つ）
test('動きを減らす設定でも表示される');
//   page.emulateMedia({ reducedMotion: 'reduce' }) → reload → toBeVisible
test('コンソールにエラーが出ない');
//   page.on('console') で type === 'error' を集め、1 往復の操作後に 0 件
```

```ts
// tests/e2e/guest/mascot.spec.ts
test('ログイン画面には表示しない', async ({ page }) => {
  await page.goto('/auth/');
  await expect(page.locator('[data-mascot]')).toHaveCount(0);
});
```

- [ ] **Step 2: e2e を実行する**

Run: `npx playwright test tests/e2e/feature/mascot tests/e2e/guest/mascot.spec.ts`
Expected: すべて PASS（WebGL が使えないブラウザの分は skip）

- [ ] **Step 3: ドキュメントを更新する**

`architecture.md` に書くこと: 置き場所（`(login)/layout.tsx`・`dynamic`）、Three.js を直接使う理由（粗い解像度で描いてブロックを描き足すため R3F の描画の流れに合わない）、顔の画面のきっかけと優先度、テーマの初期同期を無視する理由（Review Focus 1）、e2e は `data-face` で確かめること。

- [ ] **Step 4: 品質ゲート**

Run: `npx -y react-doctor@latest . --verbose`
Expected: 0 件（抑制が必要なら理由付きで `react-doctor-disable-next-line`）

その後 `/pre-push` を実行する（check → build → test → e2e → レビュー）。

- [ ] **Step 5: コミット**

```bash
git add tests/e2e/feature/mascot tests/e2e/guest/mascot.spec.ts .claude/reference/architecture.md README.md
git commit -m "test: マスコットの e2e を追加し、ドキュメントを更新する"
```
