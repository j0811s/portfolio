---
name: verify-auth-boundary
description: 未ログインで届くパスが、公開すると決めたものだけであることを、すべてのパスについて検証する。src/proxy.ts の matcher、src/app のルート（ページ・route.ts・sitemap などの追加・移動）、public/ のファイル、next.config.js の basePath・i18n・rewrites・pageExtensions を変えたとき、Next.js を更新したとき、tests/unit/proxy のテストが失敗したときに使う。
---

# 認証の境界の検証

**性質**: 認証（`src/proxy.ts`）を通らずに届くパスは、公開すると決めた一覧のものだけである。
**壊れたときの害**: 記事や職務経歴書を、ログインしていない人が読める。

`matcher` は正規表現なので、一致する文字列の集合をオートマトンにして、集合どうしを比べる（`refa`）。例を試すテストと違い、長さの上限なしにすべてのパスを調べる。

## 実行

```bash
npx vitest run tests/unit/proxy
```

数秒で終わる。`npm run test` と CI の `check` にも入っている。`refa` の版は `package.json` で固定している。

## 調べていること

テストは実際のコードを読むので、手で書き写したモデルは無い。

| 確かめること | 読んでいるコード |
| --- | --- |
| proxy を通らないパス ⊆ 公開する一覧（`PUBLIC_PATHS`） | `src/proxy.ts` の `config.matcher` を、Next.js の `getMiddlewareMatchers` で変換した正規表現 |
| 公開する一覧 ⊆ proxy を通らないパス（外れるとログイン画面が自分へ転送され続ける） | 同上 |
| `PUBLIC_ROUTES`・`PUBLIC_FILES` に無いルートとファイルは、どの URL でも proxy を通る | `src/app` と `public/` のファイル一覧（`tests/unit/proxy/appRoutes.ts` が URL に変換） |
| 前提（ルートは `src/app` だけ・`next.config.js` はオブジェクトで `rewrites`・`pageExtensions` なし・Next.js が認めるルートをすべて変換できる） | `next.config.js`、Next.js の `createValidFileMatcher` |
| 変換が正しい | Next.js の `getMiddlewareRouteMatcher` と、組み合わせで作った多数のパスで結果を比べる |
| 検証が失敗できる | 壊した `matcher` と、公開パスの下に置いた架空のページを検出する |

## 失敗の読み方

失敗すると、性質を破るパスかルートが差分に出る。

1. **「検証の正しさ」の「Next.js の照合と同じ結果になる」が失敗**: 変換（`pathLanguage.ts`）の誤り。ほかの結果は信用せず、先にこれを直す。
2. **「proxy を通らないパスは…」が失敗**: 出たパスは未ログインで届く。`matcher` の書き方の誤り（`.` のエスケープ漏れ、末尾の `$` や `/` の漏れ）なら、`matcher` を直す。
3. **「公開するパスは…」が失敗**: 出たパスが `/auth` へ転送される。`/auth` 自身なら誰もログインできない。`matcher` を直す。
4. **「認証が要るルートとファイルは…」が失敗**: `file` のページに、`example` の URL で未ログインのまま届く。ページを公開パスの外へ移すか、`matcher` を直す。
   - `[...slug]` のように先頭が動的なルートでは、公開するルートとファイル自身の URL は差し引いてある（Next.js が固定のルートを優先するため）。出た `example` は、そのページに届くパスとして扱う。
5. **「検証の前提」が失敗、または `Error` で止まる**: `matcher` の形（配列・`has`・`missing`）、フォルダー名（`@slot`・`(.)` など）、シンボリックリンク、拡張子、Pages Router、`next.config.js` の `rewrites`・`pageExtensions`・関数形式の export、Next.js の内部関数のどれかが、検証の対応範囲を外れた。`JavaScript heap out of memory` で落ちたときも同じ扱いにする（`matcher` が複雑で変換しきれない）。漏れの有無は分からない状態なので、検証を新しい形に合わせる。

テストを通すために一覧を広げたり、条件を弱めたりしない。漏れを見つけたら、パスと害を報告する。

## 意図して公開範囲を変えるとき

1. `src/proxy.ts` の `matcher` を変える。
2. `tests/unit/proxy/matcher.formal.test.ts` の `PUBLIC_PATHS` と、ルートなら `PUBLIC_ROUTES`、`public/` のファイルなら `PUBLIC_FILES` に足す（減らすなら消す）。
3. `tests/e2e/guest/proxy-matcher.spec.ts` の `PUBLIC_PATHS`・`LOOKALIKE_PATHS` も合わせる。
4. 検証を実行し、PR に「何を、なぜ未ログインで見せるか」を書く。

## 対象外

- `proxy()` の中のトークンの確認（`getToken` と転送）。`tests/e2e/guest/` が見る。
- `/api/*` のハンドラーの認証。matcher は `/api/` 全体を外しているので、各ハンドラーが `getServerSession` で確かめる。API を足したら、この検証が通っても認証は別に確かめる。
- Vercel のルーティング。Vercel が同じ正規表現を同じ意味で評価することを前提にしている。
- 照合したパスと違うページにルーターが解決する場合（`..`・`%2F` など）。
- 調べるのは、空白・制御文字・`?`・`#` を含まないパス（HTTP のリクエスト行に現れるもの）。Next.js はデコードしたパスでも照合し、どちらかが一致すれば proxy を動かすので、デコード前だけを調べれば漏れは見落とさない。

## 対象のコードと同期

- `src/proxy.ts` の `config.matcher`
- `src/app` のルートのファイル名とフォルダー、`public/`、`next.config.js`
- Next.js 16.5.1 の `getMiddlewareMatchers`（`next/dist/build/analysis/get-page-static-info`）・`getMiddlewareRouteMatcher`（`next/dist/shared/lib/router/utils/middleware-route-matcher`）・`createValidFileMatcher`（`next/dist/server/lib/find-page-file`）。どれも公開 API ではない
- デコード前後の両方で照合する処理（`next/dist/server/lib/router-utils/resolve-routes.js` の `matchesMiddleware`）

最後に一致を確かめたコミット: `699036d`

```bash
git diff --stat 699036d -- src/proxy.ts src/app public next.config.js package.json
```

`src/app`・`public`・`matcher` の値はテストが毎回読み直すので、差があっても検証が通れば足りる。見直しが要るのは、`proxy.ts` の構造が変わった、Next.js の版が変わった（上に挙げた内部の処理とルートのファイル規約を読み直す）、新しい種類のルートのファイルを使い始めたとき。

コミットを進めるのは、進める先のコードをこの検証が正しく表していると確かめた後だけにする。テストが通っただけでは進めない。
