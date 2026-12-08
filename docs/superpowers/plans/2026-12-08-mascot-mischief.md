# マスコットのおちゃめな動きと表情（歩く・覗く・寝る） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 操作が止まると左下のロボットが画面の下の端を歩いて右の端から覗き、右下で休んで寝転び、操作が戻るとびっくり・ウインク・寝ぼけで反応して左下へ帰るようにする。

**Architecture:** 出かける流れ（状態・位置・向き・表情・記号・眠り）は React と WebGL から切り離した純粋なクラス `TripController`（`libs/trip.ts`）にしてユニットテストし、今の `IdleTracker` を置き換える。`RobotRenderer` は毎フレーム `TripController.update` を呼んで姿（歩く・覗く・寝転ぶ）と表情・記号を描き、結果を `onTrip` で `Mascot` に渡す。`Mascot` は入れ物を `transform: translate(...)` で動かし（フッターの持ち上げと合成）、操作を `TripController.activity` に伝える。

**Tech Stack:** Next.js 16.4.6（App Router）、React 19、three 0.187.0、CSS Modules、Vitest + jsdom、Playwright。

**Spec:** `docs/superpowers/specs/2026-12-08-mascot-mischief-design.md`（動く見本: `docs/superpowers/specs/2026-12-08-mascot-mischief-mockup.html`。姿・表情・記号の描き方と数値で迷ったら、見本の `Robot.draw`・`blocks`・`mark`・`zzz` と `flow` を正とする）。前提: `docs/superpowers/specs/2026-12-07-pixel-robot-mascot-design.md`

## Global Constraints

- 出かける: 最後の操作から **10 秒**（`OUT_MS = 10_000`）。眠る: 最後の操作から **25 秒**（`SLEEP_MS = 25_000`）。右下・左下以外にいるあいだに 25 秒になったら、着いてから眠る
- 操作とみなすもの: `pointermove`・`pointerdown`・`scroll`・`keydown`、タブが `visible` に戻ったとき
- 位置はキャンバスの端で測る。左下（家）は `left: 20px; bottom: 20px`（今の CSS）。歩く道の下端は画面の下から 20px、覗く高さは下から 100px、覗くときはキャンバスの幅の半分（80px なら 40px、60px なら 30px）を画面の内側に出す、休む場所はキャンバスの右端が画面の右から 92px（20 + 48 + 24）
- 歩く・出入りの速さ 60 CSS px／秒、びっくりして引っ込むときは 3 倍。位置は 1 ドット（2 CSS px）単位、`transform` に書くときは整数のデバイスピクセルに丸める（`footerLift` と同じ）
- 覗いている時間 3.5 秒。びっくりは 0.5 秒止まってから引っ込む、ウインクは 0.9 秒見せてから引っ込む。寝ぼけは 0.6 秒後に `?`、1.7 秒後に帰り始める
- 見つかった判定: キャンバスの中心からポインターまで 180px 未満。ポインターの位置が一度も無ければ「遠い」
- 表情（顔の画面）は 1 マス = 1 ドット。記号（♪・!・?・汗・Z）は 1 マス = 2×2 ドット。汗の色は `#7cc4ff`（ライト・ダーク共通）、ほかの記号は目と同じ光の色
- 今の表情（クリック・ページ移動・テーマ切替・最後まで読む）は `FaceController` の優先度のまま、出かけているときの表情より優先する
- `prefers-reduced-motion: reduce` では出かけない・歩かない・寝転ばない（左下で目を閉じるだけ）。途中で切り替わったら家に戻す
- 体以外の透明な部分はクリックを通す（`.hit` だけが受ける）。寝転んだときは `.hit` を寝転んだ姿の範囲に切り替える。フッターのリンクと PageTop（`bottom: 20px; right: 20px; 48px`）に重ならない
- CSS Modules はネスト構文を使わない。`npx -y react-doctor@latest . --verbose` の指摘 0 件を維持する
- コミットは conventional commit（日本語の本文）。メッセージの末尾に次の 2 行を付ける:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`
  `Claude-Session: https://claude.ai/code/session_01S6NPruQ2eo7jky46t66J2h`
- 作業ブランチは `feat/mascot-mischief`（作成済み、設計書をコミット済み）。push・PR は `/pre-push` を通してから、ユーザーの承認を得て行う

## Review Focus

1. **画面の幅を変えたとき**: 出かけている最中に画面の幅が変わる（回転・リサイズ・768px をまたぐ）と、覗く・休む位置が画面の外や PageTop の上にずれる。位置は毎回の `update` で今の幅から計算し直し、家（x = 0）と画面の右端の間に収める（Task 2 のテスト）
2. **操作が続いているあいだは出かけない**: `pointermove` が来続けるあいだ、家から一歩も出ない。出かける途中の 1 フレーム目に操作が来たら、その場から帰る（Task 2 のテスト）
3. **StrictMode とページの移動で流れが消えない・二重にならない**: `TripController` は `useState` の初期化で 1 回だけ作り、レンダラーの effect の作り直しでは作り直さない（Task 4 のテスト）
4. **出かけているあいだにクリック**: ジャンプとにっこり（`FaceController` 優先）のあと、照れ顔で左下へ帰る。クリックは `.hit` が入れ物と一緒に動くので、歩いている最中も押せる（Task 4 のテスト）
5. **フッターが見えているとき**: 歩く道・休む場所・覗く高さが、フッターの持ち上げの分だけ上がる（入れ物の `translate` の y にフッターの持ち上げを足す）。フッターに重ならない（Task 4 のテスト、Task 5 の e2e）

---

## ファイル構成

| ファイル | 役割 |
|---|---|
| `src/features/mascot/libs/faces.ts`（変更） | 新しい表情 `wink`・`sleepy`・`shy` と記号のビットマップ `MARK_BITMAPS` |
| `src/features/mascot/libs/trip.ts`（新規） | 出かける流れの状態機械 `TripController`。眠りの判定も持ち、`IdleTracker` を置き換える |
| `src/features/mascot/libs/idle.ts`（削除） | `trip.ts` に置き換える（テスト `tests/unit/features/mascot/idle.test.ts` も削除） |
| `src/features/mascot/renderer/RobotRenderer.ts`（変更） | `TripController` を使い、歩く・覗く・寝転ぶ姿、新しい表情、記号を描く |
| `src/features/mascot/components/Mascot.tsx`（変更） | 操作を `TripController` に伝え、入れ物を動かし、`data-trip`・`data-pose` を書く |
| `src/features/mascot/styles/Mascot.module.css`（変更） | 寝転んだときの `.hit` の範囲 |
| `tests/e2e/feature/mascot/mascot.spec.ts`（変更） | 時計を進めて、出かける・覗く・眠る・帰るを確かめる |
| `.claude/reference/architecture.md`（変更） | 「マスコット」の節に出かける流れを書き足す |

---

### Task 1: 新しい表情と記号のビットマップ

**Files:**
- Modify: `src/features/mascot/libs/faces.ts`
- Test: `tests/unit/features/mascot/faces.test.ts`

**Interfaces:**
- Produces:
  - `FaceName` に `'wink' | 'sleepy' | 'shy'` を足す（`'eyes' | 'smile' | 'surprise' | 'loading' | 'check' | 'heart' | 'wink' | 'sleepy' | 'shy'`）。`FACE_BITMAPS` にも 3 つを足す
  - `export type MarkName = 'note' | 'bang' | 'question' | 'sweat' | 'z'`
  - `export const MARK_BITMAPS: Record<MarkName, readonly string[]>`

- [ ] **Step 1: 失敗するテストを書く**

```ts
it('新しい表情のビットマップ', () => {
  expect(FACE_BITMAPS.wink).toEqual(['##.......', '##...###.', '##.......']);
  expect(FACE_BITMAPS.sleepy).toEqual(['###...###', '.#.....#.']);
  expect(FACE_BITMAPS.shy).toEqual(['#.......#', '.#.....#.', '#.......#']);
});
it('記号のビットマップ', () => {
  expect(MARK_BITMAPS).toEqual({
    note: ['.##', '.#.', '.#.', '##.', '##.'],
    bang: ['#', '#', '#', '.', '#'],
    question: ['.##.', '#..#', '..#.', '.#..', '....', '.#..'],
    sweat: ['.#.', '.#.', '###', '###', '.#.'],
    z: ['###', '..#', '.#.', '#..', '###'],
  });
});
it('どのビットマップも行の長さがそろっている', () => {
  for (const rows of [...Object.values(FACE_BITMAPS), ...Object.values(MARK_BITMAPS)]) {
    expect(new Set(rows.map((r) => r.length)).size).toBe(1);
  }
});
```

- [ ] **Step 2: 失敗を確かめる** — `npx vitest run tests/unit/features/mascot/faces.test.ts` → `MARK_BITMAPS` が無く FAIL
- [ ] **Step 3: `faces.ts` に型と定数を足す**（値は Step 1 のとおり）
- [ ] **Step 4: 通ることを確かめる** — 同じコマンドで PASS。`npx tsc --noEmit` も通る（`RobotRenderer` の `FACE_BITMAPS[face]` は新しい名前でもそのまま引ける）
- [ ] **Step 5: コミット** — `feat: マスコットの新しい表情（ウインク・半目・照れ）と記号のビットマップを追加する`

---

### Task 2: 出かける流れの状態機械 `TripController`

**Files:**
- Create: `src/features/mascot/libs/trip.ts`
- Delete: `src/features/mascot/libs/idle.ts`、`tests/unit/features/mascot/idle.test.ts`
- Test: `tests/unit/features/mascot/trip.test.ts`

**Interfaces:**
- Consumes: `MascotSize`・`DOT_CSS_PX`（`libs/grid.ts`）、`MarkName`（Task 1）
- Produces（Task 3・4 が使う）:

```ts
export const OUT_MS = 10_000;
export const SLEEP_MS = 25_000;
export const CAUGHT_PX = 180;

export type TripState =
  | 'home' | 'walkOut' | 'exit' | 'peekIn' | 'peeking' | 'caught' | 'wink'
  | 'peekOut' | 'toRest' | 'rest' | 'wake' | 'walkHome';

export type TripEnv = { viewportW: number; size: MascotSize; reduced: boolean };

export type TripPose = {
  state: TripState;
  /** 家（left: 20px; bottom: 20px）からのずれ。CSS px、右・上が正。2 の倍数 */
  x: number;
  y: number;
  /** 体の向きの段階。null ならポインターの方を向く（家と右下の休憩だけ） */
  facing: -2 | 0 | 2 | null;
  walking: boolean;
  /** 眠っている（家か右下で、最後の操作から SLEEP_MS 以上） */
  asleep: boolean;
  /** 寝転ぶ（asleep かつ reduced でない） */
  lying: boolean;
  /** 覗いているあいだ、目をきょろきょろさせる */
  lookAround: boolean;
  face: 'smile' | 'surprise' | 'wink' | 'sleepy' | 'shy' | null;
  mark: MarkName | null;
};

export class TripController {
  constructor(now: number);
  /** 操作があった。pointerDistance はキャンバスの中心から最後のポインターまで（CSS px）。ポインターが一度も無ければ null */
  activity(now: number, pointerDistance: number | null): void;
  /** 時間を進めて今の姿を返す（毎フレーム呼ぶ） */
  update(now: number, env: TripEnv): TripPose;
}
```

位置（`x` は家からのずれ。`W = env.viewportW`、`S = env.size`）:

| 場所 | x | y |
|---|---|---|
| 家 | 0 | 0 |
| 画面の右の外（`exit` の行き先・`peekIn` の始まり） | `W - 20` | 歩く道は 0、覗く高さに移ってからは 80 |
| 覗く | `W - S / 2 - 20` | 80 |
| 右下の休憩 | `W - 92 - S - 20` | 0 |

状態ごとの姿（Global Constraints の時間・速さを使う）:

| state | 動き | 次へ | facing | walking | face / mark |
|---|---|---|---|---|---|
| home | 動かない | 最後の操作から OUT_MS（reduced なら出ない）→ walkOut | null | false | null |
| walkOut | 右へ歩く | 画面の右の外に着く → exit（同じ x のまま y を 80 に） → peekIn | 2 | true | smile / note |
| exit | （1 フレームで y を 80 に） | → peekIn | 2 | true | smile / note |
| peekIn | 左へ出る | 覗く位置に着く → peeking | -2 | false | null |
| peeking | 動かない | 3.5 秒 → peekOut | -2 | false | null（lookAround: true） |
| caught | 0.5 秒止まり、3 倍の速さで右の外へ | 外に着く → y を 0 にして walkHome | -2 | false | surprise / bang |
| wink | 0.9 秒止まる | → peekOut（着いたら walkHome） | -2 | false | wink / null |
| peekOut | 右の外へ引っ込む | 外に着く → y を 0 にして toRest（wink から来たときは walkHome） | -2 | false | null |
| toRest | 左へ歩く | 休憩の位置に着く → rest | -2 | true | smile / note |
| rest | 動かない | （眠るだけ） | null | false | null |
| wake | 動かない | 1.7 秒 → 家なら home、それ以外は walkHome | 0 | false | sleepy / 0.6 秒後から question |
| walkHome | 左へ歩く | 家に着く → home | -2 | true | shy / sweat |

`activity(now, d)`（最後の操作の時刻を記録したうえで）:

| 今の state | 反応 |
|---|---|
| home・rest で眠っている | wake |
| home（起きている） | 何もしない |
| walkOut・toRest・rest | walkHome |
| peekIn・peeking | `d !== null && d < CAUGHT_PX` なら caught、それ以外は wink |
| exit・peekOut | y を 0、x を画面の右の外にして walkHome |
| caught・wink・wake・walkHome | 何もしない（今の反応を続ける） |

`update` は、`env.reduced` なら state を home、x・y を 0 に戻す。x は毎回 `[0, W - 20]` に収め、2 の倍数に丸める。

- [ ] **Step 1: 失敗するテストを書く**（`env = { viewportW: 1280, size: 80, reduced: false }`、時刻は `t0 = 1000` から。フレームを進めるヘルパー `run(c, from, to, env)` は 1000/15 ms 刻みで `update` を呼び、最後の姿を返す）

```ts
it('最後の操作から 10 秒たつまでは家にいる', () => {
  const c = new TripController(t0);
  expect(run(c, t0, t0 + OUT_MS - 1, env)).toMatchObject({ state: 'home', x: 0, y: 0, facing: null });
});
it('10 秒で右へ歩いて出かけ、にこにこと音符', () => {
  const c = new TripController(t0);
  const p = run(c, t0, t0 + OUT_MS + 1000, env);
  expect(p).toMatchObject({ state: 'walkOut', facing: 2, walking: true, face: 'smile', mark: 'note' });
  expect(p.x).toBeGreaterThanOrEqual(56); expect(p.x).toBeLessThanOrEqual(64); // 60px/秒
  expect(p.x % 2).toBe(0);
});
it('右の外へ出て、右の端から半分だけ覗き、3.5 秒で引っ込んで右下で休む', () => {
  const c = new TripController(t0);
  const walk = (1280 - 20) / 60 * 1000;
  let p = run(c, t0, t0 + OUT_MS + walk + 1000, env);
  expect(p).toMatchObject({ state: 'peeking', x: 1280 - 40 - 20, y: 80, facing: -2, lookAround: true });
  p = run(c, t0 + OUT_MS + walk + 1000, t0 + OUT_MS + walk + 1000 + 3500 + 2000 + 20000, env);
  expect(p).toMatchObject({ state: 'rest', x: 1280 - 92 - 80 - 20, y: 0 });
});
it('最後の操作から 25 秒で眠り、右下では寝転ぶ', () => { /* rest に着いたあと SLEEP_MS 経過で asleep: true, lying: true */ });
it('右下に着く前に 25 秒になったら、着いてから眠る', () => { /* viewportW を大きく（例 2560）して toRest 中に 25 秒を越え、歩き中は asleep: false、rest で asleep: true */ });
it('覗いているときにポインターが 180px 未満なら、びっくりして引っ込み、照れて帰る', () => {
  // peeking 中に activity(now, 179) → state 'caught', face 'surprise', mark 'bang'
  // 0.5 秒後から 3 倍の速さで右の外へ → walkHome, face 'shy', mark 'sweat', y 0
});
it('ポインターが 180px 以上、またはポインターが無ければウインクしてから帰る', () => {
  // activity(now, 180) → 'wink'; activity(now, null) → 'wink'; 0.9 秒後 peekOut → 外に着くと walkHome
});
it('歩いて出かける途中・休憩中の操作では、その場から家へ歩いて帰る', () => { /* walkOut 中の activity → walkHome、x はそのまま */ });
it('眠っているときの操作で寝ぼけ、0.6 秒後に ? を出し、1.7 秒後に帰り始める', () => {
  // face 'sleepy', mark null → 0.6 秒後 mark 'question' → 1.7 秒後 'walkHome'
});
it('家で眠っているときに起こされたら、帰らずに家にいる', () => { /* reduced: true で 25 秒 → asleep: true, lying: false → activity → wake → 1.7 秒後 home */ });
it('動きを減らす設定では出かけず、途中で切り替わったら家に戻る', () => {
  // reduced: true で 60 秒進めても home。walkOut 中に reduced: true の update → home, x 0, y 0
});
it('帰り道は家で止まり、x は 0 より左に行かない', () => {});
it('出かけているときに画面の幅が狭くなっても、x は画面の右の外を越えない', () => {
  // peeking 中に viewportW を 375、size を 60 → x は 375 - 30 - 20 の位置に移る（右の外を越えない）
});
it('操作が続くあいだは家から出ない', () => {
  // 1 秒ごとに activity を呼びながら 60 秒進めても state 'home'
});
```

テスト名と期待値はこのとおりに、コメントの行は期待値を書いた `expect` にする。

- [ ] **Step 2: 失敗を確かめる** — `npx vitest run tests/unit/features/mascot/trip.test.ts` → モジュールが無く FAIL
- [ ] **Step 3: `trip.ts` を実装し、`idle.ts` とそのテストを削除する**（この時点では `Mascot.tsx`・`RobotRenderer.ts` が `idle.ts` を import しているので、Task 3・4 が終わるまで `tsc` は通らない。このタスクではユニットテストだけを確かめる）
- [ ] **Step 4: 通ることを確かめる** — `npx vitest run tests/unit/features/mascot/trip.test.ts` で PASS
- [ ] **Step 5: コミット** — `feat: マスコットが出かける流れ（歩く・覗く・休む・眠る）の状態機械を追加する`

---

### Task 3: レンダラーで歩く・覗く・寝転ぶ姿と、表情・記号を描く

**Files:**
- Modify: `src/features/mascot/renderer/RobotRenderer.ts`

**Interfaces:**
- Consumes: `TripController`・`TripPose`・`TripEnv`（Task 2）、`FACE_BITMAPS`・`MARK_BITMAPS`・`MarkName`（Task 1）
- Produces（Task 4 が使う）:
  - `RobotRendererOptions` の `idle: IdleTracker` を `trip: TripController` に置き換え、`onTrip: (pose: TripPose) => void` を足す。`onFaceChange` に渡す値は `FaceName | 'sleep'` のまま（出かけているときの表情も `FaceName`）
  - `centerOnScreen(): { cx: number; cy: number }` — 今のキャンバスの中心（クライアント座標。出かけている分のずれを含み、ジャンプは含まない）

描き方（見本の `Robot.draw`・`blocks`・`mark`・`zzz` に合わせる）:

- 毎回の `draw` で `pose = trip.update(now, { viewportW: window.innerWidth, size, reduced })` を呼び、`onTrip(pose)` を呼ぶ
- 表示する顔: `faces.current(now)` が `'eyes'` 以外ならそれ（優先）。`'eyes'` なら `pose.asleep` で `'sleep'`、`pose.face` があればそれ、無ければ `'eyes'`
- 向き: `pose.facing` が null ならポインター（今のまま）、それ以外はその段階。ポインターの正規化に使う中心は `center`（家＋フッターの持ち上げ。`measureCenter` が測る）に `(pose.x, -pose.y)` を足したもの
- 歩く: 0.2 秒ごとに左右の足を交互に 1 ドット上げ、足を上げているあいだ体を 1 ドット上げる（屈伸の代わり）
- 覗く（`lookAround`）: 目の位置をおよそ 1 秒ごとに左右・上下へ変える
- 寝転ぶ（`lying`）: 立った眠りの絵（目を閉じた線、アンテナはゆっくり点滅）を同じ大きさの別の 2D キャンバスに描き、表示用キャンバスへ中心で −90 度回して写す。回した絵の体の下端が、立ち姿の足の下端の行にそろうよう下へずらす。回転は 90 度の倍数なので 1 ドット = 整数デバイスピクセルのまま
- 記号: `MARK_BITMAPS` を 1 マス 2×2 ドットでキャンバスの右上に描く（x = 列数 − 記号の幅 − 2、y = max(1, round(行数 × 0.08))、体と一緒に屈伸・歩きで上下）。音符は 1.4 秒周期のうち 0.9 秒だけ出て、出ているあいだ 2 ドット上がる。`Z` は眠っているあいだだけ、見本の `zzz` と同じく浮かんで消える。色は汗だけ `#7cc4ff`、ほかは `colors.glow`
- 顔の画面の表情は今と同じ 1 マス = 1 ドット（新しい `wink`・`sleepy`・`shy` は `FACE_BITMAPS` から引くだけ）

- [ ] **Step 1: `RobotRendererOptions`・コンストラクタ・`draw` を上のとおりに変える**
- [ ] **Step 2: 型と既存のテストを確かめる** — `npx tsc --noEmit` で `RobotRenderer.ts` のエラーが無い（`Mascot.tsx` のエラーは Task 4 で直す）。`npx vitest run tests/unit/features/mascot` が PASS
- [ ] **Step 3: 見本と見比べる** — Task 4 の後でまとめて確かめる（このタスクでは描画を画面で見られないため）。ここでは `npm run check` が通ることを確かめる
- [ ] **Step 4: コミット** — `feat: マスコットが歩く・覗く・寝転ぶ姿と、新しい表情・記号を描く`

---

### Task 4: `Mascot` で入れ物を動かし、操作を伝える

**Files:**
- Modify: `src/features/mascot/components/Mascot.tsx`
- Modify: `src/features/mascot/styles/Mascot.module.css`
- Test: `tests/unit/features/mascot/Mascot.test.tsx`

**Interfaces:**
- Consumes: `TripController`・`TripPose`（Task 2）、`RobotRenderer.centerOnScreen`・`onTrip`（Task 3）、`footerLift`（既存）

やること:

- `const [trip] = useState(() => new TripController(performance.now()))`（`IdleTracker` を置き換える。レンダラーの effect の依存は `[faces, trip]`）
- 操作（`pointermove`・`pointerdown`・`scroll`・`keydown`、`visibilitychange` で `visible` になったとき）で `trip.activity(now, d)` を呼ぶ。`d` は最後に記録したポインターと `renderer.centerOnScreen()` の距離（ポインターが一度も無ければ `null`）
- `onTrip(pose)` で:
  - 入れ物の `transform` を `translate(${x}px, ${-(y + lift)}px)` にする（x・y・lift は整数のデバイスピクセルに丸める。すべて 0 なら `''`）。フッターの持ち上げ（`updateLift`）も同じ関数で書く
  - `wrapper.dataset.trip = pose.state`、`wrapper.dataset.pose = pose.lying ? 'lie' : pose.walking ? 'walk' : 'stand'`（値が変わったときだけ書く）
- `updateLift` で `lift` が変わったときだけ `renderer.remeasure()` を呼ぶ（今のまま）。出かけている分のずれでは測り直さない
- CSS: `.container[data-pose="lie"] .hit` に寝転んだ姿の範囲を書く（Task 3 で寝転んだ絵の体が占めるキャンバス上の範囲に合わせる。値を決めた根拠をコメントに書く）

- [ ] **Step 1: 失敗するテストを書く**（`RobotRenderer` は今のテストと同じくモックし、`create` に渡された `options.onTrip` と `options.trip` を取り出して使う）

```ts
it('TripController を 1 回だけ作り、StrictMode の再実行でも作り直さない', () => { /* StrictMode で render → create に渡された trip が 2 回とも同じインスタンス */ });
it('onTrip の位置で入れ物を動かし、フッターの持ち上げを足す', () => {
  // innerHeight 800、フッターの top 760（lift 40）にしてから onTrip({ ...pose, x: 100, y: 80 })
  // → wrapper.style.transform === 'translate(100px, -120px)'
});
it('data-trip と data-pose を書く', () => {
  // onTrip({ ...pose, state: 'rest', lying: true }) → data-trip 'rest', data-pose 'lie'
  // onTrip({ ...pose, state: 'walkOut', walking: true }) → data-pose 'walk'
});
it('ポインターの操作で、キャンバスの中心からの距離を activity に渡す', () => {
  // renderer.centerOnScreen を { cx: 100, cy: 100 } に、pointermove (100, 250) → trip.activity(now, 150)
});
it('ポインターが一度も無いときのスクロールでは、距離を null で渡す', () => {});
it('タブが見えるようになったら activity を呼ぶ', () => {});
it('出かけている最中に体をクリックすると、ジャンプしてにっこりする', () => {
  // onTrip で walkOut に動かしたあと .hit に pointerdown → renderer.jump と faces の click、trip.activity も呼ばれる
});
```

- [ ] **Step 2: 失敗を確かめる** — `npx vitest run tests/unit/features/mascot/Mascot.test.tsx` → FAIL
- [ ] **Step 3: `Mascot.tsx` と CSS を実装する**
- [ ] **Step 4: 通ることを確かめる** — `npx vitest run tests/unit/features/mascot` が PASS、`npx tsc --noEmit` と `npm run check` が通る
- [ ] **Step 5: 見本と見比べる** — `npm run dev` で開発サーバーを起動し、ログインしたページで Playwright の `page.clock` を使って時間を進め、歩く・覗く・休む・寝転ぶ・帰る（びっくり・ウインク・寝ぼけ・照れ）のスクリーンショットを撮り、見本（`docs/superpowers/specs/2026-12-08-mascot-mischief-mockup.html`）と見比べる。PageTop とフッターに重ならないことも確かめる。違いがあれば Task 3 の描画を直す
- [ ] **Step 6: コミット** — `feat: 操作が止まるとマスコットが画面の中に出かけ、戻ると反応して帰る`

---

### Task 5: e2e とドキュメント

**Files:**
- Modify: `tests/e2e/feature/mascot/mascot.spec.ts`
- Modify: `.claude/reference/architecture.md`（「マスコット」の節）

- [ ] **Step 1: e2e を足す**（WebGL2 が無ければ今のテストと同じく skip。`page.clock.install()` のあと `page.clock.runFor(ms)` で進める。画素は見ず、`data-trip`・`data-pose`・`data-face` と入れ物の `getBoundingClientRect` で確かめる）

```ts
test('操作が止まると出かけて右の端から覗き、右下で休んで寝転ぶ', async ({ page }) => {
  // 10 秒 → data-trip 'walkOut'、data-face 'smile'
  // さらに進めて data-trip 'peeking'：入れ物の右端が画面の右端より外、左端は内側、下端は画面の下から 100px
  // さらに進めて data-trip 'rest'：入れ物の右端 ≤ 画面の幅 − 92
  // 最後の操作から 25 秒以上で data-pose 'lie'、data-face 'sleep'
});
test('覗いているところへポインターを近づけると、びっくりして帰る', async ({ page }) => {
  // peeking でマウスを入れ物の中心から 100px の所へ動かす → data-face 'surprise' → data-trip 'walkHome'、data-face 'shy'
});
test('寝ているときに操作すると寝ぼけてから、左下へ帰る', async ({ page }) => {
  // data-pose 'lie' のあとキーを押す → data-face 'sleepy' → data-trip 'walkHome' → 'home' で入れ物が左下（left 20px, bottom 20px）
});
test('動きを減らす設定では出かけない', async ({ page }) => {
  // emulateMedia({ reducedMotion: 'reduce' }) で 30 秒進めても data-trip 'home'、data-face 'sleep'、data-pose 'stand'
});
```

- [ ] **Step 2: 通ることを確かめる** — `npx playwright test tests/e2e/feature/mascot` が全プロジェクトで PASS（WebGL2 が無いものは skip）
- [ ] **Step 3: `architecture.md` の「マスコット」の節に書き足す** — 出かける流れ（10 秒・25 秒、位置、反応）、`TripController` が `IdleTracker` を置き換えたこと、`data-trip`・`data-pose`、入れ物の `translate` にフッターの持ち上げを足すこと、e2e が `page.clock` で時間を進めること。「60 秒操作が無いと眠る」の記述は 25 秒に直す
- [ ] **Step 4: コミット** — `test: マスコットが出かける・覗く・眠る・帰る流れを e2e で確かめる` と `docs: マスコットが画面の中に出かける仕組みを architecture.md に書き足す`
- [ ] **Step 5: `/pre-push` を実行する**（check → build → test → e2e → react-doctor → コードレビュー）。push と PR はユーザーの承認を得てから
