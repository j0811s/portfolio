# マスコットのドラッグ・投げ 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** マスコットをドラッグ・投げで動かせるようにし、止まった場所を家として保存し、出かける流れをその家から左右どちらへも動くようにする。

**Architecture:** 入れ物の CSS は `left: 0; bottom: 0` にして、位置は「家 + 出かけている分（`TripController`）または ドラッグ・投げの位置（`DragController`）+ フッターの持ち上げ」を 1 つの `translate` で書く。家の範囲・PageTop を避ける処理・保存は純粋な関数の `placement.ts` にまとめる。ドラッグ・投げの位置は描画（15fps）と別の rAF で書く。

**Tech Stack:** Next.js 16 / React 19 / TypeScript / three（既存の `RobotRenderer`）/ Vitest + jsdom / Playwright

**Spec:** `docs/superpowers/specs/2026-12-14-mascot-drag-throw-design.md`

## Global Constraints

- まとめ用ブランチは `feature/mascot-drag`。PR ごとのブランチはそこから作り、PR の base も `feature/mascot-drag`。rebase・force push はしない（追従は `git merge`）。Claude はマージしない
- 各 PR の前に `/pre-push` を通す。`src/` を変えたら PostToolUse の Biome チェックが走る
- 位置は `toDevicePx` で整数のデバイスピクセルにそろえる。`TripController` のずれは今と同じく 2 の倍数（`snapToDot`）
- CSS はネスト構文を使わず、`@layer feature` の中に書く（`tests/unit/styles/layerOrder.test.ts`）
- 動きを減らす設定（`prefers-reduced-motion: reduce`）では、出かけない・滑らない・ジタバタしない・目を回さない（ドラッグして置くことはできる）
- 既定の家は `{ x: 20, y: 20 }`（左端・下端から CSS px）。PageTop は `right: 20px; bottom: 20px; 48×48px`、避ける余白は 8px
- フッターの持ち上げは `max(0, 見えている高さ + 20 − 家の y)`（見えている高さが 0 以下なら 0）
- localStorage のキーは `mascot-home`、値は `{ "v": 1, "xRate": 0〜1, "y": CSS px }`
- タップとドラッグの境目は 4px。`held` はドラッグになった時点から。タップでは今の反応（`activity`・ジャンプ・にっこり）が起き、家は変わらない
- 投げの目安: 判定 300px/秒、上限 3000px/秒、跳ね返りで速さ 0.6 倍、20px/秒未満で停止。目を回すのは 600px/秒以上で端にぶつかった投げのあと、1.5 秒
- 覗く高さは家より 80px 上（上に余地が無ければ収まる一番上、それも無ければ家と同じ高さ）。覗く量はキャンバスの 5/8（今と同じ）
- 自分で帰ってきたあとは次の操作まで出かけない。眠るのは「最後の操作 + 25 秒」と「家に着いてから + 5 秒」の遅いほう
- ドキュメント: 各 PR で `.claude/reference/architecture.md` の「マスコット」「出かける流れ」の節を更新する

## Review Focus

1. 広い画面で保存した家を狭い画面（や 80px→60px）で読む → 画面の内側に収まり、PageTop に重ならない（Task 3・Task 6 にテストあり）
2. ドラッグ中の `pointercancel`（iOS のシステムジェスチャーなど）→ その時点の位置にそっと置いたのと同じになり、`held` のまま残らない（Task 4・Task 6）
3. 投げて滑っている最中にタブが隠れて戻る → 瞬間移動せず、画面の内側で止まる（Task 7）
4. 覗いている（画面の外に半分出ている）・寝転んでいるところをドラッグし始める → 今見えている位置からつかまれ、家へ飛ばない（Task 6）
5. localStorage が例外を投げる・壊れた値が入っている → 既定の家で表示し、エラーで止まらない（Task 3・Task 6）

---

## PR 1: 出かける流れの一般化（ブランチ `feat/mascot-home-trip`）

### Task 1: TripController を家の位置と左右の向きに対応させる

**Files:**
- Modify: `src/features/mascot/libs/trip.ts`
- Test: `tests/unit/features/mascot/trip.test.ts`

**Interfaces:**
- Produces:
  - `TripEnv = { viewportW: number; viewportH: number; size: MascotSize; reduced: boolean; home: { x: number; y: number } }`
  - `TripState` から `'toRest' | 'rest'` を削除
  - `TripPose` は変更なし（`x`・`y` は今と同じく家からのずれ、右・上が正。左へ出かけると `x` が負）
  - `export const SETTLE_MS = 5000`（自分で帰ってきたあと、眠るまでの最短）

- [ ] **Step 1: 既存のテストの `env` に `viewportH: 800, home: { x: 20, y: 20 }` を足し、休憩（右下）を前提にしたテスト（69・84・96・177 の一部・205 行目付近）を次の新しいテストに置き換える**

```ts
// 注: 下の 2 つのテストの向きは書いたときに逆だった。正しくは「中心より左の家は左の端へ、右（か同じ）なら右の端へ」（設計書どおり。Task 1 の修正で直した）
it('家が画面の中心より左なら右へ、右なら左へ出かける', () => {
  const right = new TripController(t0);
  expect(run(right, t0, t0 + OUT_MS + 1000, env)).toMatchObject({ state: 'walkOut', facing: 2 });
  const leftEnv = { ...env, home: { x: 1100, y: 20 } };
  const left = new TripController(t0);
  const p = run(left, t0, t0 + OUT_MS + 1000, leftEnv);
  expect(p).toMatchObject({ state: 'walkOut', facing: -2 });
  expect(p.x).toBeLessThan(0);
});

it('左の端から出たら、キャンバスの 5/8 だけ出して右を向いて覗く', () => {
  const e = { ...env, home: { x: 1100, y: 300 } };
  const c = new TripController(t0);
  const p = run(c, t0, t0 + OUT_MS + ((1100 + 80) / 60) * 1000 + 1500, e);
  expect(p).toMatchObject({ state: 'peeking', facing: 2, y: 80 });
  expect(e.home.x + p.x).toBe(-(80 - 50)); // キャンバスの左端が −30px（50px が見える）
});

it('上に 80px の余地が無いときは、画面に収まる一番上で覗く', () => {
  const e = { ...env, home: { x: 20, y: 800 - 80 - 30 } }; // 上に 30px
  const c = new TripController(t0);
  const p = run(c, t0, t0 + OUT_MS + ((1280 - 20) / 60) * 1000 + 1500, e);
  expect(p).toMatchObject({ state: 'peeking', y: 30 });
});

it('覗き終わると家へ歩いて帰り、次の操作まで出かけず、最後の操作から 25 秒（着いてから 5 秒以上）で家で寝転ぶ', () => {
  // 帰り着いた時刻を記録し、そのあと OUT_MS たっても home のまま、lying になる時刻が max(t0 + SLEEP_MS, 着いた時刻 + SETTLE_MS) であること
});

it('操作で途中から帰ってきたときは、着いてから 10 秒で出かけられる', () => {
  // 今の「家に帰り着いたら、着いてから 10 秒は出かけない」と同じ期待値（walkOut 中に activity → walkHome → home → +OUT_MS で walkOut）
});

it('出かけている途中で画面が狭くなっても、x は出た側の画面の外を越えない', () => {
  // 右: x ≤ viewportW − home.x、左: x ≥ −(home.x + size)
});
```

- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot/trip.test.ts`。Expected: 新しいテストが FAIL（型エラーまたは期待値の違い）**

- [ ] **Step 3: `trip.ts` を実装する**
  - `walkOut` に入るときに向き `dir: 1 | -1` を決める（近いほうの端。`home.x + size / 2 < viewportW / 2` なら左 `-1`、そうでなければ右 `1`。中心がちょうど同じなら右）。流れの間は変えない
  - 外の位置: 右 `viewportW − home.x`、左 `−(home.x + size)`。覗く位置: 右 `viewportW − reveal − home.x`、左 `−(home.x + size − reveal)`。今の `EDGE` を使った式はこの形に置き換える
  - 覗く高さ: `min(PEEK_Y, max(viewportH − size − home.y, 0))`
  - `LOOKS` の `facing` は右へ出かけるときの値として持ち、`dir` を掛けて返す
  - `update` の `x` の制限は `[min(0, out), max(0, out)]`
  - `peekOut` の終わりはいつも `walkHome`。`toRest`・`rest`・`REST_GAP`・`fromWink` を削除
  - 覗き終わり（`peeking` が `PEEK_MS` で終わった流れ）から帰り着いたら `selfReturned = true`。`activity` で false に戻す。`selfReturned` の間は出かけず、眠るのは `now ≥ max(lastActive + SLEEP_MS, enteredAt + SETTLE_MS)`。それ以外の家は今の判定のまま

- [ ] **Step 4: Run `npx vitest run tests/unit/features/mascot/trip.test.ts`。Expected: PASS**

- [ ] **Step 5: Commit** `feat: マスコットが家の位置に合わせて左右どちらへも出かける`（`git add src/features/mascot/libs/trip.ts tests/unit/features/mascot/trip.test.ts`）

### Task 2: 家の座標で入れ物を置き、フッターの持ち上げを家の高さに合わせる

**Files:**
- Modify: `src/features/mascot/components/Mascot.tsx`、`src/features/mascot/renderer/RobotRenderer.ts`、`src/features/mascot/libs/footerLift.ts`、`src/features/mascot/styles/Mascot.module.css`
- Test: `tests/unit/features/mascot/Mascot.test.tsx`、`tests/unit/features/mascot/footerLift.test.ts`、`tests/e2e/feature/mascot/mascot.spec.ts`
- Docs: `.claude/reference/architecture.md`

**Interfaces:**
- Consumes: Task 1 の `TripEnv`
- Produces:
  - `footerLift(footerTop: number | null, viewportHeight: number, dpr: number, homeY: number): number`
  - `RobotRenderer.setBase(x: number, y: number): void` — 入れ物を左下（`left: 0; bottom: 0`）からずらしている量のうち、出かけている分とフッターの持ち上げを除いたもの（家、Task 6 からはドラッグの位置）。`centerOnScreen` と `measureCenter` はこれと出かけている分を足し引きする
  - `RobotRendererOptions.home: () => { x: number; y: number }` — `draw` が `trip.update` の `env.home` に渡す今の家。`env.viewportH` には `window.innerHeight` を渡す
  - `Mascot` の中の `let home = { x: 20, y: 20 }`（Task 6 で保存・ドラッグに置き換える）

- [ ] **Step 1: テストを書く**

```ts
// footerLift.test.ts
it('家の高さを引き、フッターとのあいだに 20px を残す', () => {
  expect(footerLift(700, 800, 1, 20)).toBe(100);   // 既定の家は今と同じ
  expect(footerLift(700, 800, 1, 300)).toBe(0);    // 上のほうの家は持ち上げない
  expect(footerLift(700, 800, 1, 90)).toBe(30);
  expect(footerLift(900, 800, 1, 20)).toBe(0);     // 見えていない
  expect(footerLift(null, 800, 1, 20)).toBe(0);
});

// Mascot.test.tsx（既存の「フッターとの重なり」「位置を整数のデバイスピクセルに丸め…」を書き換える）
it('家（20, 20）に置き、家にいるときも transform を translate(20px, -20px) にする', ...);
it('onTrip の位置に家を足し、setBase(20, 20) を呼ぶ', ...);
```

e2e（`mascot.spec.ts`）の「操作が止まると出かけて右の端から覗き、右下で休んで寝転ぶ」を「…左の端から覗き（既定の家は左寄りなので近い左の端へ出る）、家へ帰って寝転ぶ」に変え、休憩の位置の確かめを「家（左下）の位置で `data-pose="lie"`」にする。

- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot`。Expected: 新しいテストが FAIL**

- [ ] **Step 3: 実装する**。CSS の `.container` を `left: 0; bottom: 0` に。`applyTransform` は `x = home.x + tripX`、`y = home.y + tripY + lift`（0 でも transform を書く）。`updateLift` は `footerLift(..., home.y)`。`applyTransform` の中で `renderer.setBase(home.x, home.y)` を呼ぶ（中心の測り直しの前提がずれないよう、transform を書くのと同じ呼び出しで）

- [ ] **Step 4: Run `npx vitest run tests/unit/features/mascot` と `npx playwright test tests/e2e/feature/mascot/mascot.spec.ts`。Expected: PASS**

- [ ] **Step 5: `architecture.md` の「マスコット」「出かける流れ」から右下の休憩・`REST_GAP` の記述を外し、家の座標・左右の出かけ方・自分で帰ったあとの眠り方・フッターの持ち上げの式を書く**

- [ ] **Step 6: Commit** `feat: マスコットの家を座標で持ち、右下で休まず家で眠る`

- [ ] **Step 7: `/pre-push` を実行し、`feature/mascot-drag` に向けて PR を作る**（本文に `Part of` で設計書を示す。Issue があれば `Refs #N`。`Closes` は最後の main への PR に書く）。CI が通ったら報告して止まる

---

## PR 2: ドラッグと家の確定（`feature/mascot-drag` にマージ後、そこから `feat/mascot-drag-place`）

### Task 3: placement.ts（家の範囲・PageTop・保存）

**Files:**
- Create: `src/features/mascot/libs/placement.ts`
- Test: `tests/unit/features/mascot/placement.test.ts`

**Interfaces:**
- Produces:
  - `type Point = { x: number; y: number }`、`type Viewport = { w: number; h: number }`
  - `DEFAULT_HOME: Point = { x: 20, y: 20 }`、`HOME_STORAGE_KEY = 'mascot-home'`
  - `type StoredHome = { xRate: number; y: number }`
  - `resolveHome(home: Point, viewport: Viewport, size: number): Point` — 画面の内側（`0 ≤ x ≤ w − size`、`0 ≤ y ≤ h − size`）に収め、PageTop の範囲（左下基準で `x: w − 76 〜 w − 12`、`y: 12 〜 76`）に重なれば、左へ出す（`x = w − 76 − size`）か上へ出す（`y = 76`）のうち移動量の小さいほうへ（同じなら左。左へ出すと `x < 0` になるなら上へ）
  - `parseStoredHome(raw: string | null): StoredHome | null` — `v === 1`、`xRate` が 0〜1 の有限数、`y` が 0 以上の有限数のときだけ
  - `homeFromStored(stored: StoredHome | null, viewport: Viewport, size: number): Point` — null なら `DEFAULT_HOME`。`x = xRate × (w − size)`。最後に `resolveHome`
  - `serializeHome(home: Point, viewport: Viewport, size: number): string`（`w − size ≤ 0` なら `xRate: 0`）

- [ ] **Step 1: テストを書く**: 画面の外の家が内側に収まる / PageTop に重なると左か上の近いほうへ出る（例: `w=1280,h=800,size=80` で `{x:1180,y:20}` → `{x:1124,y:20}`、`{x:1200,y:60}` → `{x:1200,y:76}`）/ 狭い画面で左へ出せないときは上へ / `parseStoredHome` が壊れた JSON・`v: 2`・`xRate: 1.5`・`NaN` で null / `serializeHome` → `parseStoredHome` → `homeFromStored` の往復で同じ位置 / 1280 幅で右端に保存した家を 375 幅・60px で読むと右端（PageTop を避けた位置）

- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot/placement.test.ts`。Expected: FAIL（モジュールが無い）**
- [ ] **Step 3: `placement.ts` を実装する**
- [ ] **Step 4: Run 同上。Expected: PASS**
- [ ] **Step 5: Commit** `feat: マスコットの家の範囲と保存の形を決める`

### Task 4: DragController（タップとドラッグ）

**Files:**
- Create: `src/features/mascot/libs/drag.ts`
- Test: `tests/unit/features/mascot/drag.test.ts`

**Interfaces:**
- Consumes: Task 3 の `Point`
- Produces:
  - 座標はすべて左下基準（`x` は左から、`y` は下から。CSS px）。`Mascot` がクライアント座標から `{ x: clientX, y: innerHeight − clientY }` に直して渡す
  - `export const DRAG_START_PX = 4`
  - `class DragController`
    - `down(now: number, pointer: Point, canvasAt: Point): void` — `canvasAt` は今見えているキャンバスの左下（家 + 出かけている分）
    - `move(now: number, pointer: Point): boolean` — このときドラッグが始まったら true（1 回だけ）
    - `isDragging(): boolean`
    - `position(): Point` — 今のキャンバスの左下（`canvasAt + (pointer − 押した点)`）
    - `up(now: number): { kind: 'tap' } | { kind: 'place'; at: Point }`（Task 7 で `'throw'` を足す）
    - `cancel(now: number)` — `up` と同じ結果を返す（4px 未満なら tap）

- [ ] **Step 1: テストを書く**: 3px の移動で離すと tap、`move` は false / 4px 動いた最初の `move` だけ true / `position` がつまんだ点のずれを保つ / 画面の外まで動かしても `position` は制限しない（収めるのは `resolveHome`）/ `cancel` は動いていれば place
- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot/drag.test.ts`。Expected: FAIL**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: Run 同上。Expected: PASS**
- [ ] **Step 5: Commit** `feat: マスコットのタップとドラッグを区別する`

### Task 5: TripController の held と place

**Files:**
- Modify: `src/features/mascot/libs/trip.ts`
- Test: `tests/unit/features/mascot/trip.test.ts`

**Interfaces:**
- Produces:
  - `TripState` に `'held'` を追加
  - `hold(now: number): void` — どの状態からでも `held`。ずれは `x = y = 0`（位置は DragController が持つ）
  - `place(now: number): void` — `home` に入り、`enteredAt = lastActive = now`（そこから 10 秒・25 秒を数える）。`selfReturned` は false
  - `held` の見た目: `{ facing: 0, walking: true, face: 'surprise', mark: null }`。`held` 中の `activity` は状態を変えない。動きを減らす設定でも `held` を家に戻さない

- [ ] **Step 1: テストを書く**: 覗いている・寝転んでいる・歩いている状態から `hold` で `held`・`x=y=0`・`lying=false` / `held` 中の `activity` と時間経過で状態が変わらない / `place` のあと `OUT_MS − 1` では `home`、`OUT_MS` で `walkOut` / reduced でも `held` のまま
- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot/trip.test.ts`。Expected: FAIL**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: Run 同上。Expected: PASS**
- [ ] **Step 5: Commit** `feat: つままれている間は出かける流れを止める`

### Task 6: Mascot にドラッグと家の確定をつなぐ

**Files:**
- Modify: `src/features/mascot/components/Mascot.tsx`、`src/features/mascot/styles/Mascot.module.css`
- Test: `tests/unit/features/mascot/Mascot.test.tsx`、`tests/e2e/feature/mascot/mascot.spec.ts`
- Docs: `.claude/reference/architecture.md`

**Interfaces:**
- Consumes: Task 2 の `setBase`・`footerLift`、Task 3 の `resolveHome`・`parseStoredHome`・`homeFromStored`・`serializeHome`・`HOME_STORAGE_KEY`、Task 4 の `DragController`、Task 5 の `hold`・`place`

- [ ] **Step 1: テストを書く（`Mascot.test.tsx`）**
  - 体の `pointerdown` → 3px 動いて `pointerup` でジャンプとにっこり（`pointerdown` だけではジャンプしない）。既存の「主ボタンの pointerdown でジャンプとにっこり」「出かけている最中に体をクリックすると…」を書き換える
  - 体の `pointerdown` で `setPointerCapture` を呼ぶ
  - 4px 以上動くと `trip.hold` を 1 回呼び、`data-trip="held"` になり、次の rAF で transform がポインターに付いてくる（`setBase` もその位置）。ドラッグ中はフッターの持ち上げを足さない
  - 離すと `resolveHome` した位置が家になり、localStorage の `mascot-home` に保存し、`trip.place` を呼ぶ
  - `pointercancel` でも同じく家が確定する
  - 覗いている（`onTrip` で `x: 1210`）ときにドラッグを始めると、`canvasAt` は家 + 1210（家へ飛ばない）
  - マウント時に localStorage の値から家を決める。`getItem` が例外を投げても既定の家で表示する。`setItem` の例外でも止まらない
  - `resize`・`(min-width: 768px)` の変化で、保存した値から家を決め直す（保存はしない）

- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot/Mascot.test.tsx`。Expected: FAIL**

- [ ] **Step 3: 実装する**
  - `.hit` の `pointerdown`/`pointermove`/`pointerup`/`pointercancel`/`lostpointercapture` を `DragController` へ。位置の書き込みはドラッグ中だけ動く rAF で行う（描画の `onTrip` はドラッグ中は位置を書かない）
  - `window` の `pointerdown`→`activity` は今のまま（タップの反応は残す）。`held` 中は Task 5 により状態は変わらない
  - CSS: `.hit` を `touch-action: none; user-select: none; cursor: grab`、ドラッグ中（`.container[data-trip="held"] .hit`）は `cursor: grabbing`
  - 保存の読み書きは try/catch で囲み、例外は握る（表示を止めない）
  - 404 ページ（`lost`）も保存した家を使う

- [ ] **Step 4: e2e を書く（`mascot.spec.ts` に `test.describe('ドラッグ')`）**: マウスで体をドラッグして離した位置に入れ物の `getBoundingClientRect` があり `data-trip="home"` / 体のクリックでにっこり（今の e2e を `pointerup` 前提に直す）/ 再読み込みしても同じ位置 / PageTop の位置に離すと重ならない位置へ押し出される / 家を右寄りに置いて時間を進めると左の端から覗く（`page.clock`）/ ドラッグ中に文字が選択されない（`window.getSelection()?.toString() === ''`）/ タッチのドラッグ（モバイルのプロジェクトで、CDP の `Input.dispatchTouchEvent` か Pointer Events を送る。WebKit で CDP が使えなければ skip）

- [ ] **Step 5: Run `npx vitest run tests/unit/features/mascot` と `npx playwright test tests/e2e/feature/mascot/mascot.spec.ts`。Expected: PASS**

- [ ] **Step 6: `architecture.md` にドラッグ・家の確定・保存・PageTop の避け方・タップの扱いを書く**

- [ ] **Step 7: Commit** `feat: マスコットをドラッグして置いた場所を家にする`

- [ ] **Step 8: `/pre-push` → `feature/mascot-drag` に向けて PR → CI 通過で止まる**

---

## PR 3: 投げと反応（PR 2 のマージ後、`feature/mascot-drag` から `feat/mascot-throw`）

### Task 7: DragController の投げ

**Files:**
- Modify: `src/features/mascot/libs/drag.ts`
- Test: `tests/unit/features/mascot/drag.test.ts`

**Interfaces:**
- Produces:
  - `up(now, options: { reduced: boolean })` の戻り値に `{ kind: 'throw' }` を追加。離す直前 100ms の位置の記録から速さを求め、300px/秒以上かつ `reduced` でなければ throw（上限 3000px/秒）
  - `step(now: number, bounds: { maxX: number; maxY: number }): { at: Point; done: boolean; hitHard: boolean }` — 滑らせる。範囲 `0〜maxX`・`0〜maxY` の端で跳ね返り、速さを 0.6 倍。端にぶつかったときの速さが 600px/秒以上なら、その投げの間 `hitHard` を true にする。20px/秒未満で `done`。1 回の刻みの上限は 250ms
  - `grab(now: number, pointer: Point): void` — 滑っている最中につかみ直す（その位置から `down` と同じ）
  - 減り方の係数は実装側で決め、`drag.ts` の定数にする（目安: 3000px/秒で投げて約 1000px 滑る）

- [ ] **Step 1: テストを書く**: 100ms で 60px 動かして離すと throw、20px なら place / reduced では速くても place / 右へ投げると `maxX` で跳ね返って左へ戻り、範囲の外に出ずに止まる / 強い投げで端に当たると `hitHard`、弱いと false / 1 回の `step` で 5 秒進めても範囲の内側（刻みの上限）/ 上限より速く払っても 3000px/秒で滑る
- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot/drag.test.ts`。Expected: FAIL**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: Run 同上。Expected: PASS**
- [ ] **Step 5: Commit** `feat: マスコットを投げると滑って端で跳ね返る`

### Task 8: thrown・dizzy の状態と顔、ジタバタ

**Files:**
- Modify: `src/features/mascot/libs/trip.ts`、`src/features/mascot/libs/faces.ts`、`src/features/mascot/renderer/RobotRenderer.ts`
- Test: `tests/unit/features/mascot/trip.test.ts`、`tests/unit/features/mascot/faces.test.ts`

**Interfaces:**
- Produces:
  - `TripState` に `'thrown' | 'dizzy'` を追加。`throw(now: number): void` → `thrown`（見た目 `{ facing: 0, walking: false, face: 'surprise', mark: null }`）
  - `place(now: number, options?: { dizzy?: boolean })` — `dizzy` なら `dizzy` に入り `DIZZY_MS = 1500` 後に `home`（`home` に入った時刻から 10 秒・25 秒）。`reduced` のときは呼び出し側が `dizzy: false` にする
  - `FaceName` と `FACE_BITMAPS` に `'dizzy'`（絵は自由。幅 9・高さ 3 以内で今の顔と同じ大きさにそろえる）。`TripPose.face` の型にも `'dizzy'`
  - `RobotRenderer`: `pose.state === 'held'` のとき足の交互の間隔を `0.08` 秒にする（今の `WALK_STEP_S = 0.2` の代わり）

- [ ] **Step 1: テストを書く**: `throw` で `thrown`・ずれ 0 / `place(now, { dizzy: true })` で 1.5 秒 `dizzy`（face `dizzy`）のあと `home` / `thrown`・`dizzy` 中の `activity` で状態が変わらない / `faces.test.ts` の全ビットマップの形の確かめに `dizzy` が入る
- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot/trip.test.ts tests/unit/features/mascot/faces.test.ts`。Expected: FAIL**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: Run 同上。Expected: PASS**
- [ ] **Step 5: Commit** `feat: マスコットが投げられて目を回し、つままれるとジタバタする`

### Task 9: Mascot に投げをつなぐ

**Files:**
- Modify: `src/features/mascot/components/Mascot.tsx`
- Test: `tests/unit/features/mascot/Mascot.test.tsx`、`tests/e2e/feature/mascot/mascot.spec.ts`
- Docs: `.claude/reference/architecture.md`

**Interfaces:**
- Consumes: Task 7 の `up(..., { reduced })`・`step`・`grab`、Task 8 の `throw`・`place(now, { dizzy })`

- [ ] **Step 1: テストを書く（`Mascot.test.tsx`）**: 速く払って離すと `trip.throw` を呼び、rAF ごとに transform が動き、止まると家を保存して `place(now, { dizzy })` / 動きを減らす設定では速く払っても `place` だけ / 滑っている最中に体を押すとつかみ直して `held` / 滑っている間はフッターの持ち上げを足さない
- [ ] **Step 2: Run `npx vitest run tests/unit/features/mascot/Mascot.test.tsx`。Expected: FAIL**
- [ ] **Step 3: 実装する**（Task 6 の rAF を滑っている間も回す。`bounds` は `{ maxX: offsetWidth − 大きさ, maxY: innerHeight − 大きさ }`。止まったら Task 6 と同じ確定の処理に `dizzy: hitHard && !reduced` を足す）
- [ ] **Step 4: e2e を書く**: マウスで速く払うと `data-trip` が `thrown` を経て `home` になり、入れ物が画面の内側にある（`page.clock` で進める）/ 動きを減らす設定では `thrown` にならない
- [ ] **Step 5: Run `npx vitest run tests/unit/features/mascot` と `npx playwright test tests/e2e/feature/mascot/mascot.spec.ts`。Expected: PASS**
- [ ] **Step 6: `architecture.md` に投げ・跳ね返り・目を回す・動きを減らす設定の扱いを書く**
- [ ] **Step 7: Commit** `feat: マスコットを投げて置けるようにする`
- [ ] **Step 8: `/pre-push` → `feature/mascot-drag` に向けて PR → CI 通過で止まる**

---

## 最後: `feature/mascot-drag` → `main`

- [ ] PR 3 のマージ後、`feature/mascot-drag` が `main` に遅れていれば `git merge origin/main` で追従し、`npm run e2e` を通す
- [ ] `main` に向けて PR を作る（本文に 3 つの PR へのリンクと設計書。Issue があれば `Closes #N`）。CI 通過で止まり、マージは人間が行う
