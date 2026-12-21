# アーキテクチャ

## ルートグループと認証

`src/proxy.ts` の Next.js ミドルウェアが全ルートを保護し、未認証リクエストを `/auth` にリダイレクトする。認証の対象外にするパスは `matcher` の否定先読みに列挙するが、前方一致で公開範囲が広がらないよう、ディレクトリは `api/|api$` のように「`/` か終端」、ファイルは `sw\\.js$` のように「`.` をエスケープして終端」で区切る（`_next/static/`・`_next/image` もディレクトリと同じ扱い）。対象外のパスそのものは未ログインで取得でき、同じ文字列で始まる別のパスや `.` を置き換えたパスは `/auth` へリダイレクトされることを `tests/e2e/guest/proxy-matcher.spec.ts` で検証しており、matcher を変更したらこのテストの一覧も更新する。

ルートグループは3つ：

- `src/app/(login)/` — 認証必須。コンテンツページやブログ全般
- `src/app/(room)/` — 認証必須。ナビの部屋（`/room/`）だけ。レイアウトはヘッダーだけを置き、`(login)` のフッターと左下のマスコットを出さない（「マスコット」の「ナビの部屋」の節）。認証は他のページと同じ `src/proxy.ts`、エラーの画面は `(login)/error.tsx` を部屋の中でスクロールできるように包んで出す
- `src/app/(logout)/` — 公開。`/auth` ログインページのみ

next-auth の `SessionProvider` はどこにも置いていない。クライアント側でセッションを参照する箇所（`useSession`・`getSession`・`signOut` 等）が無く、クライアントで `next-auth/react` は使っていない（ログインも下記の自前の fetch）。`SessionProvider` はマウント時に `/api/auth/session` を取得し、ログイン画面ではログインの送信と並行すると CSRF Cookie が上書きされて CSRF 検証に失敗する原因にもなっていた（PR #19）。セッションが必要になった場合は Provider を追加するより、Server Component で `getServerSession(authOptions)` を使う。

ログインは `next-auth/react` の `signIn` ではなく、`src/libs/auth/credentialsSignIn.ts` で NextAuth の API を直接呼ぶ。`signIn` は送信のたびに `/api/auth/providers` → `/api/auth/csrf` → `/api/auth/callback/credentials` を直列に取得し（送信後に `getSession` でセッションも取得する）、`trailingSlash: true` のためそれぞれの URL に 308 のリダイレクトが挟まる（providers・csrf・callback・session の各リクエストが、リダイレクトを含めて 2 往復ずつになる。往復数の実測はしていない）。本番の Vercel ではこれが関数の起動待ちと重なって、ログインボタンを押してから TOP が出るまで数秒かかっていた。今は `LoginForm` の表示時に `/api/auth/csrf/` を 1 回だけ先読みし（入力中に関数の起動待ちも済む）、送信時は末尾 `/` 付きの `/api/auth/callback/credentials/` への POST（`json=true`）だけを行う。成功時の遷移先は `url.origin` が今のオリジンと同じときだけ使い、違えば（`javascript:` なども含め）`/` にする。失敗かどうかはクエリの `error` ではなく、返ってきた `url` の pathname がサインインページ（`/auth`・`/api/auth/signin` など）かで判定し、`error=CredentialsSignin` だけを「IDまたはパスワードが間違っています」にして、`csrf=true` やその他の `error` は一般的な失敗にする（成功時の callbackUrl に `?error=1` が付いていても成功のまま）。先読みが終わる前に送信されたら先読みの完了を待つ（CSRF Cookie を発行する取得を並行させない。PR #19 と同じ理由）。成功後は `window.location.replace` でドキュメントごと遷移する。`router.replace` だと、プリフェッチできない `/` への遷移でルートの `loading.tsx` が先に出て、React が Suspense のフォールバックを最低 300ms 見せるため、RSC が届いた後も待たされていた。NextAuth v4 の HTTP の取り決め（成功・失敗を JSON の `url` の送り先ページと `error` / `csrf=true` で返す）に依存しているので、NextAuth を更新したら `tests/unit/libs/auth` と `tests/e2e/auth` で確かめる。

`LoginForm` は送信中の再送信を禁止し、NextAuth が CSRF 検証失敗を `error` なしの `signin?csrf=true` で返すケースもエラーとして表示する（次の送信ではトークンを取り直す）。

認証は NextAuth v4 の Credentials プロバイダー（`src/app/api/auth/[...nextauth]/route.ts`）で処理し、`AUTH_USERNAME` / `AUTH_PASSWORD` 環境変数を照合する。照合は `src/libs/auth/verifyCredentials.ts` にまとめており、どちらかの環境変数が未設定・空文字なら（`undefined === undefined` で誰でも通ってしまうのを防ぐため）入力に関わらず拒否して未設定の変数名だけを `console.error` に出す（値や入力は出さない）。比較は両側を SHA-256 でハッシュして `timingSafeEqual` で行い（長さの違いも漏らさない）、ID とパスワードの両方を比較してから判定する。セッションは JWT 戦略（`maxAge` は開発: 60分、本番: 24時間）。

## API レイヤー（Hono）

カスタム API ルートは `src/app/api/[[...route]]/route.ts` の単一 Hono アプリにまとめられている。Hono は v5 で、Next.js の Route Handler（`GET`・`POST`）への接続には `@hono/vercel` の `handle` を使う（v5 でアダプターが `hono/vercel` から別パッケージに移った。中身は `app.fetch(req)` を呼ぶだけ。#126）。エンドポイント：

- `GET /api/blog` — ブログ一覧・検索（`getServerSession` による認証必須。未ログインはクエリの検証や microCMS への問い合わせより前に 401 `{ error: 'Unauthorized' }` を返す。検索語は本文も `content[contains]` で探すため、未ログインで呼べると一致した記事の有無や totalCount から本文を 1 文字ずつ推測できた。#102）。`limit`（1〜100）・`offset`（0 以上）は整数の表記（`0`、または 1〜9 の数字で始まる半角数字の並び）だけを受け付け、範囲外や `abc`・`1.5`・`1e2` などは microCMS に送らず 400 `{ error: 'Invalid query' }` を返す（microCMS に送ると 400 → `notFound()` で 404 になっていたため。#73）。未指定・空文字は microCMS の既定値に任せる
- `GET /api/draft` — Next.js ドラフトモード有効化、`draft_key` Cookie をセット、`/blog/:id/preview/` にリダイレクト
- `GET /api/draft/disable` — ドラフトモード無効化
- `POST /api/contact` — お問い合わせメール送信（`getServerSession` による認証必須、Resend 経由で送信）。Resend クライアントはリクエスト時に生成し、`RESEND_API_KEY` / `RESEND_FROM_EMAIL` / `CONTACT_TO_EMAIL` のいずれかが未設定なら 500 を返す（未設定の変数名をログ出力）。キー未設定の環境（Vercel Preview など）でもビルドは通る。ボディは `src/libs/contact/validateContact.ts`（クライアントの `ContactForm` と共有するルール: 全フィールド文字列・空白のみ不可・メール形式・文字数上限・`name`/`email`/`subject` の改行禁止）で検証し、不正なら 400 を返す。`resend.emails.send` の戻り値 `error` と reject の両方を 500 `{ error: 'Failed to send email' }` で返し、入力値を含まない形でログ出力する
- `POST /api/chat` — マスコットのチャットの返事（Claude API）。順に、`getServerSession` による認証（401）→ JSON の解析（400）→ `src/libs/chat/validateChat.ts` の検証（400）→ IP ごとのレート制限（429）→ `ANTHROPIC_API_KEY` の確認 → Claude API の呼び出し。詳しくは「マスコット」の「チャット」の節。返事は `{ reply }`、エラーは `{ error }`（400・401・429・500・502）

`/api/blog` の取得エラーは `respondFetchError` にまとめている。取得関数が `notFound()` を投げた場合（microCMS の 400 / 404）だけ 404 `{ error: 'Not found' }` を返し、それ以外（5xx・429・ネットワークエラーなど）は上流の障害として 502 `{ error: 'Failed to fetch' }` を返して、エンドポイント名とエラーメッセージをログに出す（検索語などリクエストの中身は含めない）。`notFound()` の判定には Next.js 内部の `isHTTPAccessFallbackError`（`next/dist/client/components/http-access-fallback/http-access-fallback`）を使っているため、Next.js を更新したら `tests/unit/app/api` の「本物の `notFound()`」のテストで壊れていないことを確認する。検索画面（`SearchExperience`）は、401（`/blog/` を開いたままログインの期限が切れた場合など）なら「ログインし直してください」と `/auth?callbackUrl=<今の /blog/ の URL（q・page を含む）>` へのリンクを出し（入力中のキーワードを消さないよう自動ではリダイレクトしない。#104）、それ以外の 200 以外はすべて「検索に失敗しました。」と表示する。

API ルートはミドルウェアの `matcher` 対象外のため認証されない。認証が必要なエンドポイントはハンドラー内で `getServerSession(authOptions)` を呼んでセッションを確認する。一覧・検索の `/api/blog` もハンドラーで確かめる（#102。未ログインで検証・取得より前に 401 になることは `tests/unit/app/api/blog.test.ts` と `tests/e2e/guest/blog-api.spec.ts` で検証）。未ログインで呼べる Hono の API は `/api/draft` と `/api/draft/disable`（記事は返さない）だけ。記事の詳細（`/api/blog/:id`）とスキル一覧（`/api/skills`）は、使われていないのに未ログインで記事の本文やスキルの一覧を返していたため削除した（#99。`tests/unit/app/api/removed-endpoints.test.ts` で 404 を検証）。API を追加するときは、未ログインで返してよい内容か、認証を確かめるかを決める。

## MicroCMS データ取得

ブログとスキルのデータは `src/libs/microcms/` 経由で MicroCMS から取得する（`blog.ts` と `skill.ts` の2クライアント）。ブログ記事・アーカイブ・カテゴリ・タグ別一覧は `generateStaticParams` による SSG + ISR（`revalidate = 3600`）、トップページも ISR（`revalidate = 3600`）。`revalidate` を付けないページはビルド時の内容に固定され、microCMS で公開終了にした記事が次のデプロイまで残るため、microCMS のデータを表示するページには必ず付ける。1レンダリング内の重複リクエストは React `cache()` で排除している。

サイドメニュー（`AsideMenu`）が使う全記事の id・カテゴリ・タグ・公開日は `fetchBlogSummaryAll`（`blog.ts`）で取得し、`unstable_cache`（`revalidate: 3600`）で Next.js のデータキャッシュに保存する。`AsideMenu` は記事詳細とアーカイブ・カテゴリ・タグ別一覧のすべてのページで描画され、`cache()` では1ページの中でしか重複を除けないため、以前はページの数だけ全件取得を繰り返してビルド中に microCMS のレート制限（429）に当たることがあった（#72）。ビルドでは並列ワーカーの最初の数回だけ取得され、microCMS へのリクエストは 430 → 194 に減った。キャッシュが無いときの失敗は保存されずに投げ直される（ビルドの失敗、またはエラー画面）。期限切れのキャッシュがあるときは、再取得に失敗しても Next.js が `console.error`（`revalidating cache with key: ...`）に記録して古い集計を返す。`handleMicroCMSError` は通さず、400 / 404 も `notFound()` にせず投げ直す（全件の集計は個別のページではないため。`notFound()` にするとサイドメニューのある全ページが 404 になる）。ドラフトモードでは `unstable_cache` は使われない（Next.js の仕様）。キャッシュはデプロイをまたいで残るため、サイドメニューと `page/[num]` の生成ページ数は、再デプロイの直後も含めて最大で `revalidate` の分だけ古い集計になりうる（生成されなかったページはアクセス時に生成される）。

タグ・カテゴリーの名前（一覧ページのタイトル・パンくずリスト・OG 画像）と、その一覧の `generateStaticParams` は、`fetchTaxonomyAll`（`blog.ts`。id と名前だけを全件取得し、`fetchBlogSummaryAll` と同じく `unstable_cache` で 1 時間保存）から引く。ページは `fetchTaxonomy` で 1 件を取り出し、キャッシュに無い id（キャッシュより後に作ったもの）のときだけ microCMS から 1 件を直接取得する（存在しなければ以前と同じく `notFound()`）。以前はページごとに 1 件ずつ取得しており、ビルド中に 44 回の問い合わせになっていた（#122）。名前の変更や削除は、再デプロイの直後も含めて遅れて反映される。期限切れのデータキャッシュでページが再生成されると、そのページがさらにページの `revalidate` の間残るため、最大でおよそ `revalidate` の 2 倍（約 2 時間）になる（削除したタグ・カテゴリーも、その間は 404 にならず、記事の無い空の一覧ページになる）。

ビルド中の同時生成数は、`next.config.js` の `experimental.staticGenerationMaxConcurrency: 1`（ワーカーごと。既定は 8）で抑えている。microCMS の GET のレート制限はサービス全体で 1 秒あたり 60 回（CDN のキャッシュから返った分は数えない）で、キャッシュの無いビルドでは 1 秒あたり最大 163 回に達していた（#122）。データキャッシュ（`.next/cache/fetch-cache`）を空にしたビルドでの計測（ワーカー 7 つ）は、変更前が合計 202 回・1 秒あたり最大 163 回、`fetchTaxonomyAll` の導入後が 163 回・118 回、同時生成数 1 で 163 回・54〜63 回（約 5 秒に分散。ビルド時間はほぼ変わらない）。Next.js 16.5 に上げたあとも 166 回・54 回でほぼ変わらない（#125）。残りの大半は記事一覧（約 97 回）と記事詳細（約 35 回）のページごとの取得で、キャッシュでは減らせない。ワーカー数は基本的に、使える CPU 数（Next.js 16.5 からは `os.availableParallelism()`。コンテナでは割り当てに合わせて少なくなることがある）− 1 で決まり（ページ数が少ないと減る）、同じ設定でもマシンによって全体の同時数は変わる。どちらも実験的な設定なので、Next.js を更新したら `node_modules/next/dist/docs/` の `staticGeneration` の説明を確かめる。429 が残っても、microCMS の SDK（`retry: true`）が最大 2 回再試行する（1 回目は 5 秒以上、2 回目はさらに長く待つ）。

アーカイブ・カテゴリ・タグ別一覧の `page/[num]` は、`fetchBlogSummaryAll` の結果から年・カテゴリ・タグごとの記事数を数えて、記事数に応じたページだけを `generateStaticParams` で生成する（記事の無いものは1ページ目だけ。#65）。ページ番号の計算は `src/libs/blog/pagination.ts` にまとめており、1 以上の整数でない番号は microCMS に問い合わせる前に、記事数を超える番号は取得結果の `totalCount` で判定して `notFound()` にする（ビルド後に記事が減った場合や URL の直接入力のため）。年別アーカイブは年を 1000〜9999 の 4 桁の数字に限り（`20` のような部分一致や、前年が負になる `0000` を防ぐ）、記事の無い年は `notFound()` にする（年は記事の公開日から作るため。年ごとの集計は `src/libs/blog/countPostsByYear.ts` でサイドメニューと共有）。年は日本時間で決める。集計は `jstYearOf`（`src/libs/date/formatJstDate.ts`）で数え、年別一覧の取得は `buildYearFilter` で日本時間のその年の範囲（`publishedAt[greater_than]前年-12-31T14:59:59.999Z[and]publishedAt[less_than]その年-12-31T15:00:00.000Z`）を指定する。microCMS の `greater_than` / `less_than` は UTC で指定し、境界と同じ値を含まないため、下限は日本時間の 1 月 1 日 0:00 の 1 ミリ秒前にする。以前は `publishedAt.slice(0, 4)` と `publishedAt[contains]年` で UTC の年になり、日本時間の 1 月 1 日 0:00〜8:59 の記事が前年に入っていた（#115）。集計と取得の境界を変えるときは両方をそろえる（サイドメニューの記事数と一覧の件数・ページ数がずれないように。`tests/unit/libs/blog/countPostsByYear.test.ts` で検証）。タグ・カテゴリー・年別一覧の URL（パンくずリスト・JSON-LD・canonical・`Pagination` のリンク）は `src/libs/blog/listPath.ts` の `listPath` で組み立て、手書きしない（手書きで ID や年が抜けていた。#64）。`page/[num]` の canonical は、1 ページ目は一覧の先頭（同じ内容のため。`noindex` も付ける）、2 ページ目以降は自身を指す。`Pagination` のリンクも同じく、1 ページ目は一覧の先頭、2 ページ目以降は末尾が `/` の `page/N/` を指す（`trailingSlash: true` のため、末尾の `/` が無いとクリックのたびにリダイレクトが入っていた。#78）。`Pagination` のページ番号は、数字の後ろに `.sr-only` の「ページ目」を付けて「2 ページ目」と読ませる（見た目は数字だけ。`.sr-only` は絶対配置でブロック扱いになるため、ブラウザの名前は数字との間に空白が入る。e2e では `/^2\s*ページ目$/` で探す。`aria-label` は今のページの `div` では無視されうるため使わない。#96）。

取得関数（`fetchBlogList`・`fetchBlogDetail`・`fetchSkillAll`）の `catch` は `src/libs/microcms/handleMicroCMSError.ts` に集約しており、microCMS が 400 / 404 を返したときだけ `notFound()` にし（400 はコード側の fields / filters の誤りでも返るため `console.warn` でリクエスト先を記録する。filters に検索語が入るため、記録するのはパスとクエリのパラメータ名だけで値は出さない）、それ以外（5xx・429・ネットワークエラー・401/403）は投げ直す。一時的な障害まで `notFound()` にすると ISR の再生成で 404 が正常な結果としてキャッシュされ、最大1時間 404 のままになるため（#63）。投げ直せば再生成は失敗扱いになり、前回のページが出続ける。キャッシュの無いページやビルド時はエラーになる（ビルド時は SDK の再試行2回のあとビルドが失敗する）。なお、全件の集計 `fetchBlogSummaryAll`、タグ・カテゴリーの全件 `fetchTaxonomyAll`（#122）と、記事詳細の `generateStaticParams` が使う ID の一覧 `fetchAllBlogId` は、個別のページではないので `handleMicroCMSError` を通さず、400 / 404 も含めてそのまま投げる（#75）。

リクエスト時のエラーは `src/app/(login)/error.tsx` が受け止め、ヘッダー・フッターを残したまま 500 の画面（`retry()` による再試行と、トップページへのリンク）を出す。エラーメッセージは表示せず、サーバーログと照合できる `digest` だけを出す。`src/app/layout.tsx` と `(login)/layout.tsx` はデータを取得しないので `global-error.tsx` は置いていない。`error.tsx` は同じセグメントの `layout.tsx` のエラーを受け止めないため、`(login)/layout.tsx` に取得処理を足すなら `global-error.tsx`（または上位の `error.tsx`）が必要になる。ISR のキャッシュがあるページは、再生成に失敗しても前回のページが出続ける（エラー画面はキャッシュされない。#69 で本番ビルドにより確認済み）。

スキルと職務経歴は、ブログとは別の「経歴用」microCMS サービス（`historyClient.ts`。環境変数は `MICROCMS_HISTORY_SERVICE_DOMAIN` / `MICROCMS_HISTORY_API_KEY`）から取得する。使う API は `skill`（スキルセット）、`careers`（職務経歴。リスト形式）、`resume`（職務要約。オブジェクト形式）。`resume` は公開されていない（または未作成の）と `fetchResume` が `notFound()` になり、`/resume/` が 404 になる。これは意図した挙動で、中身の無い職務経歴書を公開しないための仕様。

## ブログ一覧・検索の統合

`/blog/` は `?q=`（検索キーワード）・`?page=`（ページ番号）を受け付ける唯一のブログ一覧エントリーポイントで、`src/features/blog/components/SearchExperience.tsx`（Client Component）が入力・ページ送りの両方をデバウンス付きの `/api/blog` フェッチと `window.history.replaceState` によるURL同期でライブに処理する（`next/navigation` のナビゲーションは発生しない）。キーワード入力のデバウンス検索は、`useEffect`（依存は `keyword` だけ）のタイマーから `useEffectEvent` 経由で `runSearch` を呼ぶ。`runSearch` を依存配列に足すと（Biome の `useExhaustiveDependencies` の unsafe fix）、待ち時間中の再レンダー（ページを 1 に戻す・前の検索結果が届く）でクリーンアップがタイマーを消し、再実行された effect は `previousKeywordRef` のガードで return するため、検索が実行されなくなる（#92。ユニットテストで検証）。ページ送りのボタンを押すと、押したボタンは「今のページ」の `div` に置き換わってフォーカスが `<body>` に戻るため、`handlePageChange` はスクロール先と同じ先頭の見出し（`SectionTitle` に `ref` と `tabIndex={-1}` を渡す）へフォーカスを移す。キーワード入力・リセットでは入力欄からフォーカスを奪わないよう動かさない（#94。e2e の `tests/e2e/blog/search.spec.ts` で検証）。検索欄はサーバーで描画されるため、ハイドレーションの前にも入力できる。React はハイドレーション時に DOM の値を残すが `onChange` は呼ばないため、マウント時の effect で DOM の値を `keyword` に移し、いつもどおりデバウンスして検索する（以前は入力が表示されたまま検索されなかった。ユニットテストで `renderToString` → DOM の値を変更 → `hydrateRoot` の順に検証）。`/blog/page/[num]` と `/blog/search` は `permanentRedirect` によって `/blog/` へのリダイレクトのみを行う薄いルートになっている。`?page=` と `/blog/page/[num]` のページ番号は `parsePageNumber`（`src/libs/blog/pagination.ts`）で読み、`1e2`・`01`・offset が安全な整数を超える巨大な値などの不正な番号は、`?page=` なら URL はそのままで 1 ページ目を表示し（canonical は `/blog/`）、`/blog/page/[num]` なら `/blog/` へ転送する（#81）。

`src/app/(login)/blog/loading.tsx` はNext.jsのファイル規約上、`/blog/` 自身だけでなく `/blog/[postId]`・`/blog/archive/*`・`/blog/tags/*`・`/blog/categories/*` とそれぞれの `page/[num]` など、配下の全ルートの遷移時フォールバックにもなる（`loading.tsx` はそのセグメント以下の子ルート全てをSuspense境界でラップするため）。これにより、これらのページへの遷移時もルート直下の `src/app/loading.tsx`（ヘッダー・フッターごと覆う全画面オーバーレイ）ではなく、ヘッダー・フッターを残した狭いフォールバックに変わる。意図して設計した副作用ではなく、`/blog/` の統合ページ化に伴う波及効果だが、個別に切り分けるにはルートグループの再編が必要になる規模のため、現状は許容している。

## ブログコンテンツのレンダリング

MicroCMS から取得したブログ記事の HTML は `html-react-parser` でレンダリングする。`ArticleDetail` は `<pre>` ブロックを `highlight.js`（自動検出モード）でシンタックスハイライトした出力に置き換える。コードのファイル名は親要素の `data-filename` 属性から読み取る。ハイライトのテーマ `highlight.js/styles/hybrid.css` は `src/styles/index.css` から `@import ... layer(components)` で読み込む（レイヤーの外にあると `ArticleDetail.module.css` から色や余白を上書きできないため。コメント・meta・meta の中のキーワードの色 `#707880` は背景に対して 3.69:1 で AA に届かず、記事側で 5.26:1 の色に上書きしている）。本番ビルドでは `@import` の中身が `index.css` 本体より前に置かれ、`index.css` の中のレイヤー順の宣言より先に reset・components 層が現れる。そのため、順番の宣言だけを書いた `src/styles/layers.css` を `layout.tsx` の最初に import して順番を保つ（`tests/unit/styles/layerOrder.test.ts` はソースだけを見るため、この並びは検出できない）。

記事本文の文字組みは読みやすさのため、段落の前を `1.5em`（見出しの直後は `1rem`）、リストの行間を本文と同じ `1.8`、項目の間を `0.5em` にしている。インラインコードと表の見出しは `--theme-primary` を文字色に使わず `--text-primary` にする（`--bg-secondary` の上でライト 1.95:1・ダーク 3.51:1 と AA の 4.5:1 に届かないため）。コードブロックの背景はテーマによらず `#1d1f21` で、ダークではページの背景とほぼ同じ色になるため、`--code-block-border` で枠線を出す（ライトは `transparent`）。

目次（ToC）は `src/libs/blog/extractToc.ts` で生の HTML から正規表現により `id` 属性を持つ `<h2>`〜`<h3>` タグを抽出して生成する。

関連記事は、microCMS の `blog` API に追加する複数コンテンツ参照のフィールド（フィールド ID は `related`、参照先は `blog` 自身）で記事ごとに選び、`ArticleDetail` が本文と「一覧へ戻る」の間に `RelatedArticles` で出す（見出しは「関連記事」の `h2`、カードは一覧と同じ `ArticleCardList`）。新しい取得はしない。`fetchBlogDetail` は `depth` を指定しないため、既定の `depth=1` で選んだ記事の全項目が返る。ただし、その記事の中の参照フィールド（`category`・`tag`・`related`）は `{ id }` だけで、型（`BlogPost`）にある `name` などは入っていない（実データで確認済み。カードにカテゴリーやタグを出すなら、`depth` を上げるか別に取得する）。フィールドを追加する前の記事には `related` のキーが無く、未選択なら `[]` で、どちらも何も出さない。編集者が記事自身を選んでいても、その記事は出さない。見出しは本文の HTML の外にあるため、目次には入らない。agent view（Markdown）には出さない。

公開日・更新日は `src/libs/date/formatJstDate.ts`（`Intl.DateTimeFormat` の `timeZone: 'Asia/Tokyo'`）で日本時間の日付にする。人間向けページ（`DateTime`・`PublishDate` の「更新日を出すか」の判定）と Markdown（`blogPostToMarkdown`）の両方がこれを使う。Vercel のサーバーは UTC で動くため、タイムゾーンを指定しない整形（以前の dayjs）では日本時間の 0:00〜8:59 の記事が前日になり、Client Component の `SearchExperience` 配下ではブラウザ（JST）と食い違っていた（#113）。日付を表示するときはこの関数を使い、`new Date().toLocale…` や環境のタイムゾーンに依存する整形を使わない。年別アーカイブの年も日本時間で決める（#115。「MicroCMS データ取得」の節）。

## CSS のカスケードレイヤー

スタイルは `src/styles/index.css` 先頭の `@layer reset, variables, base, components, feature, page, utilities, overwrite;` の順番で重ねる（後ろのレイヤーほど強い）。レイヤーの順番は最初に現れた `@layer` で決まるが、本番ビルドでは Next.js（Turbopack）が CSS をチャンクにまとめ、CSS Modules を `index.css` より前に置くことがある。職務経歴書と agent view を追加したとき、`@layer page { … }` で始まるファイルが共有チャンクの先頭に来て、reset（kiso.css の `img { max-width: 100% }` など）が page・feature より強くなり、本番だけ TOP の経験アイコンなどが崩れた（開発サーバーでは再現しない）。そのため `@layer` を使う CSS ファイルはすべて先頭で同じ順番を宣言する。新しい CSS ファイルにも同じ 1 行を入れる（`tests/unit/styles/layerOrder.test.ts` が検証する）。スタイルはすべて `@layer` ブロックの中に置く。レイヤーの外のスタイルはどのレイヤーよりも強く、`className` やページ側から上書きできないため（`FormInput` は #135、`DraftBanner`・`TableOfContents` は #137 でレイヤーに入れた）。同じテストが、コメント・`@import`・レイヤーの順番の宣言・`@layer` ブロックを除いて何も残らないことを確かめる。`<head>` のインライン `<style>` では Next.js の `<link>` より後ろに出るため効かなかった。

## テーマシステム

ダーク/ライトテーマは Cookie（`theme=light|dark`）に保存する。FOUC を防ぐため、`src/app/layout.tsx` のインラインスクリプト（中身は `src/libs/theme/themeInitScript.ts` の `themeInitScript`。テストのため切り出している。#96）が React ハイドレーション前に Cookie を読み取り `<html>` の `data-theme` をセットする（`light` / `dark` 以外なら `prefers-color-scheme` に従い、例外は握って表示を止めない）。ハイドレーション後は `ThemeProvider`（`src/features/theme/`）が Jotai の `themeAtom` と Cookie・DOM を同期する。初期テーマはインラインスクリプトが決めた `data-theme` を読むだけで、Cookie と `prefers-color-scheme` の判定は二重に持たない（`data-theme` が無いときだけ OS の設定に従う。#113）。初期化が済んだかは `useRef` で持ち、初期化の effect のクリーンアップで false に戻す。開発時の StrictMode が effect を再実行するとき、ref が true のまま残ると、同期の effect が最初の描画の古い atom（既定の `light`）で `data-theme` と Cookie を上書きし、開発サーバーではテーマが `light` に戻っていた（本番では再実行されないため起きない。#139）。

色は `src/styles/index.css` の CSS 変数で、ライト・ダーク（`data-theme` と `prefers-color-scheme` の両方）ごとに定義する。文字色は WCAG AA（4.5:1）を満たすよう、控えめな文字は `opacity` で薄くせず `--text-secondary` を、ブランドカラー（`--theme-primary`）の背景に載せる文字は `--text-on-theme-primary` を使う。

入力欄（`FormInput`・お問い合わせのテキストエリア）は、ニューモーフィズムの影だけでは境界が背景に対して 3:1（WCAG 1.4.11）に届かないため、`--input-border`（ライト `#7d808a` で 3.28:1、ダーク `#6b6e78` で 3.36:1）の 1px の枠線を付ける（ブログの検索欄 `SearchForm` は、枠の無い入力欄をフォーム全体の影で囲むデザインのままで、#132 の対象外）。ボタン（`CtaActionButton`・`CtaLinkButton`）は既定では背景と同じ色の凸ボタンで、画面で一番大事な操作（ログイン・お問い合わせの送信・エラー画面の再試行）だけ `variant="primary"` で `--theme-primary` に塗る（文字は `--text-on-theme-primary`。#132）。主要ボタンは 1 画面に 1 つを目安にする。スキルのアイコン（microCMS の画像。`SkillSet`・`HeroShapes`）は、黒っぽいロゴ（GitHub・WordPress など）がダークの背景に溶けるため、`filter: var(--icon-outline)` でダークのときだけ 1px ぼかした白い影（`drop-shadow`）で縁取る（ライトは `none`。影は画像の透明でない部分に沿うため、背景が透明なロゴ画像を前提にする。#134）。共通部品の CSS もレイヤーの外に置かない（「CSS のカスケードレイヤー」の節。`FormInput` は #135 で components 層に入れた）。リンク（`a`）の折り返しは `overflow-wrap: anywhere` で、行に収まらないときだけ単語の途中で折る（以前の `word-break: break-all` はカードのタイトルの英単語を途中で切っていた）。

フォーカスリングは `index.css` の `:focus-visible` で共通化し、色は `--focus-ring`（`--text-primary` と同じ。ライト・ダークとも背景に対して 3:1 以上）を使う。`--theme-primary` はライトのオレンジが背景に対して 2.12:1 で WCAG 1.4.11 の 3:1 に届かないため、リングに使わない（#96）。`outline: none` で既定のリングを消す要素は、代わりのリングを必ず出す（検索欄は枠の無い入力欄なので、`.form:has(.input:focus-visible)` でフォーム全体に出す。`:focus-within` にするとボタンのクリックでも出るため使わない）。なお、リセット CSS の `kiso.css` は `[tabindex="-1"]:focus` のリングを `!important` で消すため、プログラムからフォーカスを移す見出し（#94）にはリングが出ない（意図どおり）。

## フィーチャー構成

`src/features/` はドメインごとに分割されている。各フィーチャーは `components/` と `index.ts` バレルエクスポートを持ち、必要に応じて `styles/`・`hooks/`・`stores/`・`types/` を含む。

| フィーチャー | 概要                                                                                      |
| ------------ | ----------------------------------------------------------------------------------------- |
| `blog/`      | 記事一覧・詳細・カテゴリ・タグ・検索・アーカイブ・ToC・シンタックスハイライト。アーカイブ・カテゴリ・タグ別一覧ページは `BlogListLayout` で共通化 |
| `contact/`   | お問い合わせフォーム（react-hook-form）。`POST /api/contact` へ送信し Resend でメール配信 |
| `hero/`      | トップページのヒーローセクション（スキルアイコンをランダム表示）。アニメーションは `motion` を `LazyMotion`（`domAnimation`）+ `m` で読み込む |
| `agent-view/` | agent view（Markdown の生テキスト表示）の部品。`AgentView`（`<pre>` と操作ボタン）・`CopyMarkdownButton`・`ViewSwitcher`（human / agent の切り替え） |
| `resume/`    | 職務経歴書ページ（`ResumeDocument`）の表示部品 |
| `skills/`    | スキルセット一覧。アイコンの下に名前を文字で出し、アイコンは `alt=""`（名前を 2 回読ませない） |
| `header/`    | グローバルヘッダー。ハンバーガーメニュー（`DrawerMenu`。`<dialog>` の `showModal()`）は、開くボタンと同じ左側から出る幅 320px（画面の 85% まで）のパネルで、背景は `--bg-primary`、影はニューモーフィズム（`--neumorphism-shadow`）。リンクは凸のカードでホバーで押し込んだ影になり、閉じるボタンは共通の `CtaActionButton` のまま。パネルの外は黒で覆わず、`--bg-primary` を 60% 重ねてぼかす（ライト・ダークとも背景色に追従する）。動きを減らす設定ではスライドとフェードをしない |
| `footer/`    | グローバルフッター（ナビゲーション・PageTop）                                             |
| `theme/`     | ダーク/ライトテーマ切替（Jotai + Cookie）                                                 |
| `skeleton/`  | ローディングスケルトン                                                                    |
| `mascot/`   | ログイン後のページの左下に出すドット絵のロボット（Three.js）。`components/`（`Mascot`・`MascotClient`・ブラウザが空くのを待つ `whenIdle.ts`（ナビの部屋と共有）・体のポインター操作と投げの滑りをつなぐ `bodyDrag.ts`）・`hooks/`（表情の FaceController を作ってテーマとページ移動に反応させる `useMascotFaces`）・`renderer/`（`RobotRenderer`）・`libs/`（グリッド・顔・色・きっかけ・眠り・出かける流れ（`trip.ts`）・ドラッグ（`drag.ts`）・家の範囲と保存（`placement.ts`）・チャット欄の置き場所（`chatPlacement.ts`）・レンダラーが受け取る姿の型（`pose.ts`。ナビの部屋と共有）の純粋な計算）・`styles/`。チャットは `components/` の `MascotTalk`（入り口のボタンと欄）・`MascotChat`（吹き出しのチャット欄）・`chatBridge.ts`（`Mascot` とのつなぎ）で、`POST /api/chat` と話す（「マスコット」の「チャット」の節） |
| `room/`     | ナビの部屋（`/room/`）。`components/`（`RoomClient`（`dynamic(..., { ssr: false })` で読み込む）・`Room`・ループとイベントを受け持つ `mountRoom.ts`・吹き出しの `RoomPanel`）・`libs/`（家具の配置 `layout.ts`・状態機械 `roomController.ts`・クリックの当たり判定 `hitTest.ts`・時間帯 `timeOfDay.ts` の純粋な計算）・`renderer/`（部屋の絵をキャンバスに描く `RoomArt`・絵の部品 `paint.ts`・照明 `lighting.ts`・画素のバッファ `raster.ts`）・`styles/`（「マスコット」の「ナビの部屋」の節） |
| `not-found/` | 404 ページ（`src/app/not-found.tsx`）のターミナル演出。`<main>` 全体を 1 枚のターミナルにする。ウィンドウ枠の `TerminalFrame`（`src/components/ui/`。wterm に依存しない Server Component）と、枠の中で端末の出力の体裁にした `<h1>`（404・ページが見つかりませんでした）とトップページへのリンクはサーバーで描画し、JavaScript の読み込み前・無効時も出る。端末そのものは `NotFoundTerminalClient` が `dynamic(..., { ssr: false })` で `TerminalShell`（`src/components/ui/`。`@wterm/react` + `@wterm/just-bash`）をブラウザだけで読み込み、ページ側が確保した領域（`.shell`）いっぱいに絶対配置する（読み込み後に高さが変わらない）。端末の中はサイトのテーマにかかわらず黒い背景のため、文字色・リンク色・`--focus-ring` は `TerminalFrame.module.css` の `.window` で定義する端末用の変数（`--terminal-*`）を使う。`styles/` は持たない（ページのレイアウトと見出しは `src/styles/pages/not-found.module.css`、枠の見た目は `src/components/styles/ui/TerminalFrame.module.css`）。wterm の CSS はレイヤーの外にあり上書きできないため、`TerminalShell` はインラインの `style` で背景・角丸・影を変える。wterm は読み込みが終わると入力欄へ自動でフォーカスを移す（以前からの動き。404 では端末にすぐ打ち込めることを優先して残している）ため、スクリーンリーダーは見出しを飛ばして端末から読み始める。代わりに見出しの下に「Esc を押してから Tab で端末を抜けられる」案内を出す。端末のまわりにはフォーカスリングを出さない（wterm がフォーカス中だけカーソルを塗りつぶして点滅させ、それが目印になる。リングは読み込み直後から出たままになり目立っていた） |

## 職務経歴書と agent view

職務経歴書と、人間向けページの内容を Markdown で見せる「agent view」を追加している。AI エージェントなどが HTML を解析せずに内容を読めるようにするため。

ルート（すべて `src/app/(login)/` 配下で、認証必須）：

- `/resume/` — 職務経歴書（人間向け）。`revalidate = 3600`
- `/resume/agent/` — 同じ内容の Markdown を `<pre>` で表示する agent view（`robots` は `noindex`）
- `/resume/index.md` — Markdown の生テキスト（`text/markdown`。Route Handler）
- `/blog/[postId]/agent/`・`/blog/[postId]/index.md` — 記事の agent view と Markdown。公開済みの記事だけを返し、ドラフトキーは読まない

人間向けページと agent view の上には `ViewSwitcher`（`view as: human / agent`）を置く。agent view の `AgentView` には `copy markdown`（クリップボードへコピー。結果は `role="status"` に「コピーしました」と出す）・`raw .md`（`index.md` への通常の `a` 要素。Next.js のページではないのでクライアント遷移させない）・`view as human` がある。ドロワーメニュー（`DrawerMenu`）・フッター（`GlobalFooter`）・404 の端末（`NotFoundTerminal`）からは職務経歴書へリンクしない（導線を隠し、URL を知っている人だけが開く。ページと `robots` の設定はそのまま）。

職務経歴の技術スタック（`CareerInfo.technologies`）はテキストエリアの文字列で、改行・半角カンマ・読点（`、`）で区切る（`src/libs/resume/technologies.ts` の `splitTechnologies`）。スキル一覧との突き合わせ（`buildSkillUsage`）は、前後の空白と大文字小文字を無視した完全一致だけで行う（`NextJS` と `Next.js` は別のスキル扱い。曖昧な一致で別のスキルを使ったことにしないため）。`hidden` のスキルと、表示するスキルが無いカテゴリは出さない。そのため、スキル名と技術スタックの表記は microCMS 側でそろえる必要がある。

Markdown は人間向けページと同じデータ・同じ整形関数（`src/libs/resume/format.ts` など）から作る（`src/libs/markdown/resumeToMarkdown.ts`・`blogPostToMarkdown.ts`）。別々に書くと、片方だけ更新されて内容がずれるため。agent view の画面と `index.md` も同じ関数の結果を使う。記事本文は `turndown` で HTML から Markdown にし、コードブロックは本文中の最長のバッククォートより長いフェンスで囲む。

`index.md` の Route Handler は `export const revalidate = 3600` と `generateStaticParams`（記事）で静的に生成する。`revalidate` でビルド時に生成して ISR で再生成し、記事側は `generateStaticParams` で公開済みの記事の ID を渡す（リクエストごとに microCMS へ問い合わせないため）。取得に失敗したときは握りつぶさず投げる（ISR の再生成は失敗扱いになり、前回の内容が出続ける）。`trailingSlash: true` でも、拡張子のあるパス（`index.md`）は末尾に `/` が付かずリダイレクトされない。認証は他のページと同じ `src/proxy.ts` のままで、`.md` も `matcher` から除外していない（未ログインでは `/auth` へリダイレクトされる）。

e2e は `tests/e2e/resume/page.spec.ts`・`tests/e2e/blog/agent-view.spec.ts`・`tests/e2e/guest/agent-view-auth.spec.ts`。経歴の実データ（会社名など）は書かず、構造とコードで決まる見出し・Markdown の先頭行だけを検証する。クリップボードの読み取り権限は Chromium だけが付与できるため、コピーのテストは WebKit（Desktop Safari・iPhone 15）ではスキップする。

## SEO

JSON-LD 構造化データは `src/libs/seo/jsonLd.ts` で生成（WebSite・BreadcrumbList・BlogPosting）し、`<JsonLd>` コンポーネント経由で注入する。値は microCMS の記事データ由来のため、`<JsonLd>` は `<` を `\u003c` にエスケープして `</script>` で script 要素を抜けられないようにしている。パンくずリストの `ListItem.item` は、`createBreadcrumbJsonLd` が相対パスを `SITE_URL` で絶対 URL にする（JSON-LD には canonical と違い `metadataBase` が効かないため）。パンくずのデータ（トップページを含む）は相対パスで書く。同じデータを `Breadcrumb` のリンクにも使うため、`SITE_URL` の絶対 URL にすると、`SITE_URL` が違う環境（e2e のサーバーなど）で別のサイトへ移ってしまう（`tests/e2e/blog/list.spec.ts`・`post.spec.ts` で検証）。各ページのメタデータは `src/app/layout.tsx` のルート `metadata` エクスポートをスプレッドして構成する。

OG 画像（各 `opengraph-image.tsx`、`next/og` の `ImageResponse`）は Node.js Runtime で生成する（Edge Runtime は Next.js で非推奨のため使わない）。

`src/app/sitemap.ts` — MicroCMS の記事・カテゴリ・タグを取得して `/sitemap.xml` を生成する（ビルド時に静的生成し、ISR の `revalidate = 3600` で再生成）。取得に失敗したら空の一覧にせずに投げる（ISR の再生成は失敗扱いになり前回の sitemap が出続ける。Next.js がエラーをログに出し、約 30 秒後に再生成をやり直す。ビルド時はビルドが失敗する。以前は `.catch(() => [])` で抜けのある sitemap を 1 時間キャッシュしえた。#79）。個別のページではないので `handleMicroCMSError` は通さない。認証ミドルウェアの対象のままで、未ログインでは取得できない（サイト全体がログイン必須でクローラーは中身を読めず、記事 ID・カテゴリ・タグの一覧を外部に出さないため）。そのため `robots.txt` に `Sitemap:` 行は出さない。
`src/app/robots.ts` — 全クローラーは `/api/`・`/auth/`・`/blog/*/preview/` を拒否。主要 AI クローラー（GPTBot・Google-Extended・ClaudeBot 等 6種）はサイト全体を拒否。`robots.txt` は認証ミドルウェア（`src/proxy.ts` の `matcher`）から除外しており、未ログインのクローラーも取得できる。

## フォント

Noto Sans JP と JetBrains Mono は `src/app/layout.tsx` で `next/font/google` により読み込み（ビルド時に自己ホスト、外部の Google Fonts へはリクエストしない）、`<html>` に付けた CSS 変数 `--font-noto-sans-jp` / `--font-jetbrains-mono` を `src/styles/index.css` の `--font-sans` / `--font-mono` から参照する。Noto Sans JP は可変フォントのため `weight` を指定しない（ウェイトごとにファイルを分けずに済む。分割された各ファイルが全ウェイトを含む）。日本語グリフが unicode-range で分割配信されるため `preload: false`。以前は丸ゴシックの M PLUS Rounded 1c だったが、長い記事の本文が読みにくかったため変えた。

## react-doctor

`npx -y react-doctor@latest . --verbose --no-score` の指摘は 0 件を維持する（`--no-score` はスコアの API・共有 URL・クラッシュ報告に、プロジェクト名やスコアを送らないため）。誤検知・意図的なものは該当行の直前に `react-doctor-disable-next-line <rule> -- <理由>` を書いて抑制する（現在 6 箇所: `LoginForm` の callbackUrl、`credentialsSignIn.ts` の 401 を含む応答の読み取り、`offline/page.tsx` の a 要素、`site.ts` の `new URL`、`PageTop` / `DrawerMenu` のポータル先 `document.body`）。

## マスコット

ログイン後のページの左下に、ドット絵のロボット「ナビ」（`src/features/mascot/`）を出す。`src/app/(login)/layout.tsx` が `MascotClient` を置き、`MascotClient` は `dynamic(..., { ssr: false })` で `Mascot` をブラウザだけで読み込む（`three` と WebGL はサーバーで使えないため。`/auth` などの `(logout)` 側には出さない）。`three` を含むチャンクは gzip で約 137KB あるため、`MascotClient` は `requestIdleCallback`（最大 2 秒待つ）でブラウザが空くまで `Mascot` を描かない（ページの表示と操作の反応を遅らせないため。アンマウントしたら待つのを取り消す）。`requestIdleCallback` が無いブラウザ（Safari などの WebKit）では、`load` を待ってから 1 秒後（`IDLE_FALLBACK_DELAY_MS`）に読み込む。`MascotClient` の effect はレイアウトのハイドレーション時に動き、ページ本体はまだハイドレーションされていないため、以前の `setTimeout(1)` ではすぐに `three` の読み込みで描画が中断され、ページ本体のハイドレーションが待たされていた（iPhone 15 の e2e で検索欄のハイドレーションが約 240ms → 約 770ms に遅れ、その間の入力が失われて `tests/e2e/blog/search.spec.ts` の 401 のテストが毎回失敗した）。ルート要素は `aria-hidden="true"` で、キャンバスはフォーカスを受けない（飾りのため）。404 ページ（`src/app/not-found.tsx`）も `<MascotClient lost />` を置く。`lost` のときは `TripController` が `lost` の状態で始まり、家で `?` を出して `LOST_MS`（4 秒）きょろきょろ見回してから（動きを減らす設定では見回さない）、いつもどおり家で待つ（出かけるまでの 10 秒は家に戻ってから数える）。

描画は React Three Fiber を使わず、`RobotRenderer`（`renderer/RobotRenderer.ts`）が `three` を直接使う。ロボットを 1 ドット = 2 CSS px の粗い解像度で描いて読み戻し、顔の画面・目・アンテナなどのドットを描き足してからキャンバスに出すため、R3F の描画の流れ（シーンを毎フレーム描いてそのまま出す）に合わない。1 ドットを整数のデバイスピクセルにするため、キャンバスの CSS の大きさは「ドット数 × デバイスピクセル ÷ `devicePixelRatio`」で、dpr 1・1.5・2・3 ではちょうど 80px（768px 未満は 60px）になる。小数の dpr では、ドットの大きさをそろえるほうを優先して表示の大きさが変わる。Windows の 125% 表示（dpr 1.25）では 96px（60px は 72px）、1.75 では約 91px と大きくなり、Pixel 7 の 2.625 では少し小さくなる。描画は 15fps（動きを減らす設定では 2fps）。

`RobotRenderer` は姿の出どころを知らない。描くたびにオプションの `pose`（`libs/pose.ts` の `PoseSource`。`(now, { size, reduced }) => NaviPose`）を呼んで、向き・歩く・眠る・寝転ぶ・表情・記号と、入れ物の基準の位置からのずれを受け取る。左下のマスコットでは `Mascot` が `TripController.update()` に画面の大きさと家を足して呼び、同じ呼び出しの中で入れ物の `transform` と `data-trip`・`data-pose` を書く。ナビの部屋では `mountRoom` が `RoomController` の直近の姿を返す（状態機械を進めるのは部屋のループだけ）。`footLine()` は、最後に描いた立ち姿の足の下端の行（キャンバスのドット）を返し、部屋はこれで足を床・座面にそろえる。

ロボットはポインターの方を向く（体を左右 5 段階で回し、目を動かす）。向きの計算（`libs/grid.ts` の `normalizePointer`）は、キャンバスの中心からポインターまでの距離を、ポインターがある側の画面の端までの距離で割る（左なら中心の x、右なら画面の幅 − 中心の x。上下も同じ）。左下の隅に置くと左側は数十 px しか無く、画面の幅の半分で割ると左を向けなかったため。ジャンプはキャンバスの中では跳ばず、キャンバス要素を `transform: translateY(...)` で上へ動かす（整数のデバイスピクセル分）。大きさの決まったキャンバスの中で跳ぶと、頂点でアンテナや頭が切れていたため。`transform` はレイアウトを変えないので、ルート要素の大きさ・位置は変わらない。WebGL2 が使えないとレンダラーを作らず、ルート要素を `data-state="unsupported"` にして隠す。

家は既定で左下にあり、体をドラッグして好きな場所へ動かせる。速く払って離すと滑って端で跳ね返り、止まった場所が家になる（「ドラッグと家」「投げ」の節）。下のリンクやフッターを覆わないようにしている。キャンバスとルート要素は `pointer-events: none` で、クリックを受けるのは体のおおよその範囲に重ねた `.hit` 要素だけ（キャンバスの透明な部分のクリックは下へ通る）。ページの一番下でフッターが見えると、フッターの上端から 20px 空くまでルート要素を持ち上げる（`libs/footerLift.ts`。持ち上げる量は `max(0, フッターの見えている高さ + 20 − 家の高さ)` で、家がすでに高い位置にあれば持ち上げない。家の座標・出かけている分のずれと足した 1 つの `translate` で書く。「出かける流れ」参照。移動量は整数のデバイスピクセルにそろえる）。計算し直すのはスクロール・画面の大きさの変化・`ResizeObserver` で見た `body` の高さの変化（ページの移動で中身が変わったとき）のとき。持ち上げたら `RobotRenderer.remeasure()` で向きの計算に使う中心の位置を測り直す。ドラッグ中・滑っている間は持ち上げを足さず、計算もしない（家が決まったら計算し直す）。本文の途中でロボットの体の真下にあるものは押せない（出かけた先の端の覗く場所・本文の上に置いた家でも同じ。WCAG 2.4.11 の観点で、フッターは持ち上げで、PageTop は家の位置を押し出して必ず避ける）

顔の画面の表情は `FaceController`（`libs/faceController.ts`）が優先度と表示時間で切り替える。きっかけと優先度は、サイト内のリンクのクリック → 読み込み中（`loading`、4）、ページの移動が終わる → チェック（`check`、4。読み込み中のときだけ）、テーマの切り替え → びっくり（`surprise`、3）、体のタップ（押して 4px 未満で離す。離したときに反応する）→ にっこり＋ジャンプ（`smile`、2）、長いページの一番下まで読む → ハート（`heart`、1。ページごとに 1 回）、チャットの返事を待つ・返事・失敗（`loading`・`smile`・`surprise`、4。「チャット」の節）。表示中より優先度が低いものは捨てる。眠るのは最後の操作から 25 秒後で、次の「出かける流れ」の `TripController` が決める。表情は React の state にせず、`onFaceChange` でルート要素の `data-face` を直接書き換える（毎フレームの再レンダーを避けるため）。

テーマはマウント時に `data-theme`（`themeInitScript` が決めた値）を読み、`themeAtom` の変化で色を変えてびっくりする。ただし、`ThemeProvider` が `data-theme` を atom に移す前の atom は古い値（既定の `light`）のことがあるため、atom が `data-theme` と一致するまでは色も変えず、びっくりもしない（一致したときを最初の同期とする）。「最初の 1 回の実行」で判定すると、StrictMode の effect の再実行で古い atom がびっくりを起こしていた。この判定は `hooks/useMascotFaces.ts` にあり、その effect は `Mascot` のレンダラーを作る effect より先に動く（hook の呼び出しが先のため）。最初の同期ではまだレンダラーが無いので、同期したテーマを `syncedThemeRef` に残し、レンダラーはその色（同期前なら `data-theme`）で作る（`data-theme` が無く atom が `dark` のときに `light` で描かないように）。

e2e（`tests/e2e/feature/mascot/mascot.spec.ts`・`tests/e2e/guest/mascot.spec.ts`）は WebGL の描画結果を読まず、`data-face`・`data-state`・`data-trip`・`data-pose` と位置・大きさで確かめる（出かける流れは「出かける流れ」の節）。WebGL2 が使えないブラウザでは `data-state="unsupported"` を見て skip する。

### 出かける流れ（TripController）

最後の操作（`pointermove`・`pointerdown`・`scroll`・`keydown`、タブが `visible` に戻ったとき）から 10 秒（`OUT_MS`）経つと、マスコットは家から、近いほうの端（キャンバスの中心が画面の幅の半分より左なら左、そうでなければ右）へ歩いて画面の外へ出て、その端から 3.5 秒覗き、家へ歩いて帰る。右下で休む場所は無い。25 秒（`SLEEP_MS`）経つと、家で体ごと 90 度倒れて寝転ぶ。家へ帰り方は 2 通りある。(1) 覗き終わって自分で帰ってきたとき: 次の操作までもう出かけず、`max(最後の操作 + 25 秒, 着いた時刻 + 5 秒（SETTLE_MS）)` に眠る（最後の操作から 25 秒経っていても、着いた瞬間には寝転ばないため）。(2) 操作のために帰ってきたとき（驚いた・ウインク・寝ぼけ・歩いている途中の操作）: 着いてから 10 秒で出かけ、眠るのも着いてから 25 秒。この状態機械は `libs/trip.ts` の `TripController` で、以前の `IdleTracker` を置き換えた。DOM・時計・乱数を持たない純粋な計算で、時刻と環境は呼び出し側が毎フレーム渡す（`RobotRenderer` が画面の幅・高さ・大きさ・動きを減らす設定と、`Mascot` から受け取った家の座標を渡す）。

- 位置: 「家」は画面の左下からキャンバスの左下までの座標 `{ x, y }`（CSS px）で、既定は `{ x: 20, y: 20 }`（`DEFAULT_HOME`）。ドラッグで置いた場所に変わる（`TripEnv.home`。`Mascot` が持ち、`RobotRenderer` の `home()` が毎フレーム渡す）。歩く道の下端は家の高さ、覗く高さは家から 80px 上（ヘッダーの下端に収まらないときは収まる高さまで下げる。`TripEnv.viewportH` はヘッダーに覆われた分を除いた高さ）で、覗くときはキャンバスの 5/8（80px なら 50px、60px なら 38px）を画面の内側に出す。左へ出かけるときは負の向きにずれる。速さは 60 CSS px／秒（びっくりして引っ込むときは 3 倍）。画面の幅は `document.documentElement.offsetWidth`（`scrollbar-gutter: stable` の溝を除く。PageTop と同じ基準）
- 反応: 覗いているときにポインターがキャンバスの中心から 180px 未満にいればびっくり（`!`）して素早く引っ込み、遠ければウインクして引っ込む。どちらも家へ帰る（照れ目と汗）。寝ているときの操作は寝ぼけ（半目と `?`）てから家へ歩いて帰る。歩いている途中の操作は、その場から家へ帰る。ポインターが一度も動いていなければ「遠い」扱い。操作のために歩いて帰ったあと（上の (2)）は、着いてから 10 秒は出かけない（出かける時刻は最後の操作と家に着いた時刻の遅いほうから数える）。家で眠るのも着いた時刻から 25 秒数え、眠っているあいだは出かけない（長く歩いて帰ってきても、着いた瞬間に寝転ばず、起きたまま 10 秒後に出かける）。自分で帰ってきたあと（(1)）は出かけず、上の式で眠る
- スクロール: 家で起きているときにスクロールすると、最後のスクロールから 300ms（`SCROLL_WALK_MS`）のあいだ、その場で足踏みする（`TripPose.walking` が true になり、`data-pose="walk"`。スクロールには終わりのイベントが無いため時間で決める）。`Mascot` の `handleScroll` は、操作として `trip.activity()` を、足踏みのために `trip.scroll()` を呼ぶ。眠っているときは足踏みしない（スクロールの操作で寝ぼけになる）。`scroll()` は `home` のときだけ時刻を記録するので、ほかの状態（出かけている・寝ぼけ・つままれている・滑っている・目を回しているなど）の姿は変えず、つままれている間のスクロールで置いた直後に足踏みすることもない。ページの移動の先頭へのスクロールや目次のジャンプなど、プログラムからのスクロールでも足踏みする
- 動きを減らす設定（`prefers-reduced-motion: reduce`）では出かけず、歩かず（スクロールでも足踏みせず）、寝転ばない（左下で目を閉じるだけ）。途中で切り替わったら家に戻す
- 今の表情（クリック・ページ移動・テーマ切替・最後まで読む）は `FaceController` の優先度のまま、出かけているときの表情より優先する。記号（♪・!・?・汗・Z）は 1 マス = 2×2 ドット（寝転んだときの Z だけ 1 倍）で、向いている側の上に描く
- `Mascot` は状態をルート要素の `data-trip`（`TripState`: `home`・`walkOut`・`exit`・`peekIn`・`peeking`・`caught`・`wink`・`peekOut`・`wake`・`walkHome`・`held`（つままれている）・`thrown`（投げられて滑っている）・`dizzy`（滑って止まり目を回している）・`talk`（チャット欄を開いて話している。「チャット」の節））と `data-pose`（`stand`・`walk`・`lie`）に書く。`data-pose="lie"` のとき CSS が `.hit` を寝転んだ姿の範囲に切り替える
- 入れ物（`.container`）は CSS では左下（`left: 0; bottom: 0`）に置き、位置は `transform: translate` だけで決める。値は家の座標に、出かけている分のずれ（`onTrip`）とフッターの持ち上げ（`footerLift`）を足した 1 つの値で、整数のデバイスピクセルに丸めて、家にいるときも書く。家の座標は同じ呼び出しで `RobotRenderer.setBase()` に伝え、向きの計算に使う中心の位置（`RobotRenderer` が出かけている分を差し引いて測る）を家の分だけずらす（測り直さなくても合う）
- e2e（`tests/e2e/feature/mascot/mascot.spec.ts` の「出かける流れ」）は、`page.clock.install()` で時計を差し替え、`page.clock.runFor(ms)` で時間を進める。時計は install のあとも実時間で進むため、時間を決め打ちせず、`data-trip`・`data-pose`・`data-face` が目的の値になるまで 100ms ずつ進めて確かめる。びっくり（0.5 秒）や寝ぼけ（1.7 秒）のような短い状態は、`MutationObserver` で `data-*` の変わり目を時刻つきで記録して確かめる（値を直接見ると取りこぼす）。最後の操作から 25 秒で寝転ぶことも、この記録の時刻で確かめる。位置は入れ物の `getBoundingClientRect` で確かめ、画素は読まない

### ドラッグと家（DragController・placement）

体（`.hit`）をつまんで動かすと、離した場所が新しい家になる。待つ・出かける・帰る・眠るはその家を起点に続く（出かけるのは家から近いほうの左右の端）。

- タップとドラッグ: `components/bodyDrag.ts` の `bindBodyDrag` が、`.hit` の `pointerdown`（主ボタン・タッチ・ペン）で `setPointerCapture` し、`libs/drag.ts` の `DragController` に渡す（座標は左下基準。y は `innerHeight − clientY`）。4px（`DRAG_START_PX`）未満で離したらタップで、ジャンプとにっこりを `pointerup` で起こす（押しただけでは反応しない。家は変わらない。家にいればチャット欄も開く）。`window` の `pointerdown` による `trip.activity()` は今のまま呼ぶので、覗いているときのびっくり・ウインク、寝ぼけなどのタップの反応も残る。4px 以上動いたらドラッグで、`trip.hold()` で `held` にし（出かける流れは止まり、操作も数えない。ドラッグ中・滑っている間は、ポインター・スクロール・キー・タブの表示のどれでも `activity` を呼ばない）、`data-trip="held"` をすぐ書く
- つまんだ点: `DragController` に渡すキャンバスの左下は、今見えている位置（家 + 出かけている分 + フッターの持ち上げ）。覗いている・歩いているところをつまんでも、家へ飛ばない。押してから 4px 動くまでに自分で動いた（押した操作で覗くのをやめて引っ込み始めたなど）ときは、ドラッグの始まりで `DragController.rebase()` に今見えている位置を渡してつまみ直す（押した点からの動きはそのまま足す）。速さの記録も同じだけずらし、自分で動いた分（引っ込む・歩いて帰る・フッターの持ち上げの変化）を離したときの速さに入れない（入れると、ゆっくり置いたつもりが投げになる）
- 押している間の `pointermove`・`pointerup`・`pointercancel` は `window` で受ける（`setPointerCapture` できたときは体から伝わる。つかめずに体の外で離しても `held` のまま残らないように）。`lostpointercapture` は体で受ける。ボタンが押されていない move（`buttons === 0`。ウィンドウの外で離した・Cmd/Alt+Tab で up を取りこぼした）は取り消しとして終える（ボタンを離したまま付いてこないように）。`setPointerCapture` の例外は `InvalidStateError`・`NotFoundError` の `DOMException` だけを握る。ドラッグの途中でアンマウント（Fast Refresh・effect の再実行）されたら、保存せずに `trip.place()` で `held` を終える（`trip` は `useState` で残るため）。localStorage の読み書きの失敗は種類ごとに 1 回だけ `console.warn` に出す（`libs/warnOnce.ts`。`RobotRenderer` の「表示しない理由」も同じ関数で 1 回だけ出す）
- 大きさ: 家を収める計算（`resolveHome`・`homeFromStored`・`serializeHome`）には、名目の 80 / 60 ではなく `RobotRenderer.cssSize()`（実際のキャンバスの CSS の大きさ。dpr 1.25 では 96 / 72）を使う。名目の大きさだと小数の dpr で右・上の端から最大 16px はみ出し、PageTop との重なりも見落とすため。`devicePixelRatio` の変化でも家を収め直す。出かける流れの `TripEnv.size` にも `cssSize()` を渡す（名目の大きさだと、dpr 1.25 で左の外へ出たときに体の右 16px が残り、覗くときに 5/8 の 50px ではなく約 66px 見えていた。96 / 72px では覗く量は 60 / 46px）
- ドラッグ中の位置: `pointermove` を rAF にまとめ、ドラッグ中だけ動く rAF で `transform` を書く（15fps の描画に縛らない。描画の `onTrip` はドラッグ中は位置を書かない）。`Mascot` はつままれている・滑っている間の位置を `free` に持ち（家にいる・出かけているときは `null`）、`free` があるときはそれをそのまま書く。フッターの持ち上げは足さない。画面の外にも出せる（離したときに収める）。`RobotRenderer.setBase()` には、測ってある中心が持ち上げを含むため、位置から持ち上げを引いた値を渡す
- 離す: `pointerup`・`pointercancel`・`lostpointercapture` で家を決める（取り消しも、その時点の位置で離したのと同じ。4px 未満の取り消しは何もしない）。`libs/placement.ts` の `resolveHome` でキャンバス全体を画面の内側（余白 0。上端はヘッダーの下端）に収め、PageTop（右・下から 12〜76px）に重なれば、左か上のうち移動量の小さいほうへ押し出す（画面の外になる向きは選ばない）。PageTop がまだ出ていなくても避ける。そのあと `trip.place()` で家に入り、出かける・眠る時刻を数え直す（`data-trip="home"` は次の描画を待たずに書く）
- ヘッダー: マスコット（z-index 9990）は sticky のヘッダー（10000）より下の重なり順で、ヘッダーの裏に入ると隠れる。z-index を上げると体（`.hit`）がメニューやテーマ切り替えのボタンを覆う（WCAG 2.4.11）ため、上げずに、家・投げ・覗く高さの範囲からヘッダーを外す。`components/headerInset.ts` の `watchHeaderInset` が `[data-global-header]` の下端を `headerInset`（`libs/placement.ts`）で測り、`Viewport.h` を `innerHeight − ヘッダーの高さ` にする（ヘッダーの無いページでは 0）。測り直すのは `resize` と、ヘッダーの `ResizeObserver`（画面の幅で padding が変わる・フォントの読み込み）のとき（ヘッダーは sticky で常に上端に張り付いている前提。位置の変化は見張らない）。ドラッグ中だけはヘッダーの裏にも運べ、離したときに下端へ収める。保存した家がヘッダーの裏にあっても、読み込み時に収め直す。例外として、フッターの持ち上げには上限が無く、背の低い画面（スマホの横向きなど）でフッターが大きく見えると持ち上げでヘッダーの裏に入りうる（フッターとヘッダーの両方に重ならない場所が無いため）
- 保存: localStorage の `mascot-home` に `{ v: 1, xRate, y }` で保存する（`serializeHome`。`xRate` は `x / (画面の幅 − 大きさ)`、`y` は下からの CSS px）。横を割合で持つので、画面の幅が変わっても右寄りの家は右寄りのまま。書くのは離して家が決まったときだけ。マウント時に読み（`parseStoredHome` → `homeFromStored`。壊れた値・版の違いは既定の家）、`resize` と `(min-width: 768px)` の変化（60/80px の切り替え）では保存した値から家を決め直すが、保存はしない（元の大きさに戻れば元の位置に戻る）。localStorage の読み書きの例外は握り、表示を止めない（書けなければそのページの間だけ新しい家）。404 ページ（`lost`）も保存した家を使う
- CSS: `.hit` は `touch-action: none`（体の上から始めたスワイプはスクロールせずドラッグになる。体の外からは今どおりスクロールする）・`user-select: none`・`cursor: grab`、`held` の間は `cursor: grabbing`。`pointerdown` で `preventDefault` し、ドラッグで文字が選択されないようにする。`.container` の最初の `transform: translate(20px, -20px)` は `DEFAULT_HOME` に合わせてある（effect が保存した家を書くまでの最初の描画用）
- つままれている（`held`）間はジタバタする: 表情は `surprise`、足を交互に上げる間隔を歩くとき（0.2 秒）より速い 0.08 秒（`RobotRenderer` の `STRUGGLE_STEP_S`）にする。`data-pose` は `walk`。動きを減らす設定では足を動かさない
- e2e（`mascot.spec.ts` の「ドラッグ」）: マウスでドラッグして置いた位置・クリックでにっこり・再読み込みで残る・PageTop から押し出される・右寄りの家から右の端へ覗く・文字が選択されない・速く払うと `thrown` を経て画面の内側で `home` になる・動きを減らす設定では `thrown` にならない、を確かめる。置くテストは、動かしたあと `page.clock.runFor(200)` で止めてから離す（離す直前 100ms の動きが速いと投げになるため）。投げは `MutationObserver` の記録で `thrown` を通ったことを確かめ、`data-trip` が `home` になるまで時計を進める。タッチのドラッグは Playwright の `touchscreen` がタップしか持たないため、CDP の `Input.dispatchTouchEvent` で送り、Chromium のモバイル（Pixel 7）だけで動かす（他は skip）

### 投げ（DragController の滑り）

速く払って離すと、重力なしでその向きへ滑り、画面の端で跳ね返って、止まった場所が家になる。

- 判定: `DragController.up()` が、離す直前 100ms（`THROW_WINDOW_MS`）の位置の記録のうち一番古いものから離した位置までの速さを求め、300px/秒（`THROW_MIN_SPEED`）以上なら投げ（`kind: 'throw'`）、未満なら置く。速さの上限は 3000px/秒（`THROW_MAX_SPEED`）。時間の下限は 16ms（ごく短い動きから巨大な速さが出ないように）。`bindBodyDrag` は move・up・滑りのすべてで `performance.now()` を使う（同じ時計で測る）。取り消し（`pointercancel`・`lostpointercapture`・ボタンを離した move）は速くても投げにしない
- 滑り: 投げたら `trip.throw()` で `thrown` にし（表情は `surprise`）、`data-trip="thrown"` をすぐ書く。そのあとは `bindBodyDrag` の rAF が毎フレーム `DragController.step(now, bounds)` を呼んで位置を書く（15fps の描画に縛らない。フッターの持ち上げは足さず、`setBase()` にはドラッグ中と同じく持ち上げを引いた値を渡す）。`bounds` はキャンバス全体が画面に入る範囲（`{ maxX: offsetWidth − 大きさ, maxY: innerHeight − ヘッダーの高さ − 大きさ }`。ヘッダーの下端で跳ね返る。大きさは `cssSize()`）。速さは `v0 × exp(−3t)`（`THROW_FRICTION`。3000px/秒で投げて約 1000px 滑る）で減り、上下左右の端で跳ね返るたびに 0.6 倍（`BOUNCE_RESTITUTION`）になり、20px/秒（`THROW_STOP_SPEED`）未満で止まる。1 回の刻みは最大 250ms（`STEP_MAX_DT_MS`）で、タブが隠れて rAF が止まっていても、戻ったときに瞬間移動しない。範囲の外から滑り始めた（画面の端の外で離した）・滑っている間に範囲が縮んだ（画面の大きさの変化・回転）ときは、進める前に端へ寄せる。これは跳ね返りではないので速さを減らさず `hitHard` にもせず、外へ向かう速さだけ 0 にして端に沿って滑らせる（以前は範囲で折り返していたため、外にいた分だけ反対側へ瞬間移動し、目も回していた）。滑っている途中は PageTop を避けない
- 止まる: `data-pose` は `stand` に戻す。置いたときと同じく `resolveHome` で収めて PageTop から押し出し、保存して `trip.place()` で家に入る。端に 600px/秒（`HARD_HIT_SPEED`）以上でぶつかった投げなら、`trip.place(now, { dizzy: true })` で先に 1.5 秒（`DIZZY_MS`）目を回し（`dizzy` の顔。`data-trip="dizzy"`）、そのあと `home` に入って出かける・眠る時刻を数える
- つかみ直し: 滑っている最中に体を押すと、滑りを止めて `DragController.grab()` でその場からつまみ直し、押した時点で `held` にする（動かせばドラッグ、速く払えばまた投げ）。動かさずに離したときはタップの反応（ジャンプ・にっこり）をせず、その場で止めて家にする（目は回さない）
- 外れる: 滑っている途中・つかみ直して押している途中でアンマウント（Fast Refresh・effect の再実行）されたら、rAF を止め、保存せずに `trip.place()` で終える（ドラッグの途中と同じ）
- 動きを減らす設定: `up(now, { reduced: true })` で、速く払っても滑らず、離した場所に置く。目も回さない（`dizzy` は `hitHard && !reduced`）。滑っている途中で動きを減らす設定になったら、次のフレームでその場に止めて家にする（目は回さない）。つままれてもジタバタしない
- e2e の投げは、`page.clock.pauseAt()` で時計を止めてから押す・動かす・離す（同じ時刻になり、速さは距離 ÷ 下限の 16ms で決まる）。実時間で進むままだと、遅い CI で離すまでに 100ms 以上かかって置くになることがある

### チャット（MascotChat・chatBridge・POST /api/chat）

家にいるマスコットの体をタップする（眠っていても、押した `pointerdown` で寝ぼけてから開く）と、頭の上に吹き出しのチャット欄（`components/MascotChat.tsx`）を開き、`POST /api/chat` を通して Claude API と話す。知っているのはサイトの案内と雑談だけで、microCMS のデータ（記事の中身など）は渡さない。

- 開く: 体のタップ（`bodyDrag` の `onTap`。ジャンプとにっこりは今までどおり）で、`trip.isHome()`（`home`・`wake`）のときだけ開く。出かけている・話しているときのタップは今までの反応だけ。キーボードでは、マスコットの入れ物（`aria-hidden`）の外に置いた「ナビと話す」ボタン（`MascotTalk`。フォーカスしたときだけ見える。WebGL が使えないときは `.container[data-state="unsupported"] ~ .talkButton` で一緒に隠す）から開く。出かけているときにボタンで開くと、欄は家の上に出て、マスコットは家へ歩いて帰ってから話す。つままれている・滑っている間は開かない（`TripController.talk()` が false を返す）
- 話す姿: `TripController` の `talk` の状態（`data-trip="talk"`）。家にいて（x = y = 0）、出かけず眠らず、操作（`activity`）があっても `talk` のまま。目はポインターを追い、記号は出さない。帰る途中で開いたら、家に着いたときに `talk` に入る（`talkPending`）。閉じると `endTalk()` で `place()` と同じく家に入り、出かける・眠る時刻を数え直す。体をつまむ（ドラッグの始まり）と欄を閉じ（フォーカスは戻さない）、`held` になる
- つなぎ: `components/chatBridge.ts` の `MascotChatBridge`（`Mascot` が `useState` で 1 つ作る）。`Mascot` は transform を書くたびに `publish(家, 持ち上げ, 大きさ, 画面)` で欄の位置の元を伝え、タップで `open()`、ドラッグの始まりで `dismiss()` を呼ぶ。`MascotTalk` は `useSyncExternalStore` で欄の位置（閉じていれば null）を読む。欄の開閉で再レンダーするのは `MascotTalk` だけで、`Mascot` は再レンダーしない。開く前にフォーカスがあった要素を覚え、Escape・閉じるボタンで閉じたらそこへ戻す（ボタンから開いたらボタンへ。体のタップで開いたときは、`pointerdown` の `preventDefault` でフォーカスが動かないので、その前の要素へ）。レンダラーを作れない（WebGL が使えない）と `publish` されず、開かない
- 置く場所: `libs/chatPlacement.ts` の `placeChatPanel`。幅は `min(320px, 画面の幅 − 24px)`。家（+ フッターの持ち上げ）のキャンバスの上 12px に、中心をマスコットにそろえて置き（画面の左右 12px の内側に収める）、吹き出しのしっぽをマスコットの中心へ向ける。上に 220px 入らなければ右横（入らなければ左横）、それも入らなければ下に置き、どこにも入らなければいちばん高さのとれる場所にする。画面の高さはヘッダーの下端まで（`watchHeaderInset`）。欄の中で発言の並びがスクロールする。家・持ち上げ・画面の大きさが変わると、開いたまま付いていく
- 欄: モーダルでない `<dialog open>`（ページの操作を止めない。`showModal()` は使わず、閉じるときは要素ごと外す）で、見出し「ナビとおしゃべり」を `aria-labelledby` で名前にする。base 層の `dialog`（ドロワーメニュー向けの全画面・中央寄せ・トランジション）は `.panel` で打ち消す。開くと入力欄へフォーカスを移す。Escape（変換中は除く）と閉じるボタンで閉じる。入力は 500 文字までで、文字数を出す。Enter で送り、Shift+Enter で改行する。変換を確定する Enter（`isComposing`、Safari の `keyCode` 229）では送らない。返事を待つあいだは「考え中…」を出し、送るボタンを押せない。返事は `aria-live="polite"` の器（常に置き、中身だけを差し替える）で読み上げる。中身は返事ごとに `key` を変えた要素で入れ替える（文字列のまま差し替えると、前と同じ文の返事では DOM が変わらず読み上げられないため）。エラーの文字色は `--text-primary` にし、`--error` は左の線だけに使う（`--error` はライトの背景に対して 3.51:1 で、小さい文字の AA に届かない）
- 履歴: `MascotChat` の state だけに持ち、閉じると消える（ページの再読み込みでも消える。保存しない）。送るのは直近 10 往復（19 件）だけ。返事を受け取れなかったときは、送った発言を履歴から外して入力欄の先頭に戻す（user が続く履歴はサーバーが 400 にするため。待っているあいだに打った文は改行を挟んでその後ろに残し、合わせて 500 文字（textarea と同じ UTF-16 のコード単位。サロゲートペアの途中では切らない）に収める）。閉じたら待っている取得を `AbortController` で取り消す（何も出さない）。45 秒（`CHAT_TIMEOUT_MS`）待っても返事が来なければ同じ `AbortController` で取り消し、失敗として案内して `chatError` で読み込み中の顔を終える。`AbortSignal.any` は Next.js の対象ブラウザ（Safari 16.4・Chrome 111・Firefox 111）より新しい（Safari 17.4・Chrome 116・Firefox 124）ため使わず、タイマーと「時間切れ」の印で閉じたときの取り消しと見分ける
- エラーの案内: 401 は「ログインし直してください」と `/auth?callbackUrl=<今のパスとクエリ>` へのリンク（`SearchExperience` と同じく自動ではリダイレクトしない）、429 は「少し待ってから、また話しかけて」、500（サーバーの設定の誤り。送り直しても直らない）は「いまはお話しできないみたい。また今度話しかけてね。」、それ以外（502・通信エラー・45 秒の時間切れ・`reply` が無い）は「うまく話せなかった。もう一度送ってみてね」
- 表情: `FaceController` のきっかけに `chatWait`（返事を待つ → `loading`、4。最長 60 秒。ふつうはチャット欄の 45 秒の時間切れの `chatError` で先に終わる）・`chatReply`（返事 → `smile`、4）・`chatError`（失敗 → `surprise`、4）・`chatCancel`（閉じる → いつもの目）を足した。`chatReply`・`chatError`・`chatCancel` は、`chatWait` の読み込み中の顔を出しているときだけ効く（ページの移動の `navEnd` もページの移動の読み込み中だけに効き、チャットの読み込み中をチェックにしない）。返事を待つあいだはクリック・テーマなどの低い優先度の表情に変わらない
- 動きを減らす設定でも同じように動く（`talk` は動きを減らす設定でも家に戻さない）

サーバー（`POST /api/chat`。`src/app/api/[[...route]]/route.ts`）:

- 検証（`validateChat`。クライアントと共有）: `messages` は 1〜19 件の奇数で、`user` から始まり `user` で終わって交互に並ぶ。中身は文字列だけ。`user` は前後の空白を除いて 1〜500 文字（除いた値を使う。UTF-16 のコード単位）、`assistant` は 2000 文字（コードポイント。返事の切り詰めと同じ `truncateAssistantContent` で数える）まで。エラーの文には入力の値を含めない
- クライアントが送る履歴を信じる: `assistant` の発言もクライアントが送ったものをそのまま Claude API に渡す（サーバーは会話を保存せず、本当にマスコットが返した文かを確かめない）。書き換えた履歴で口調や答えを誘導できるが、受け入れたリスクとする。マスコットにはツールも microCMS などのデータも渡しておらず、漏れるものが無いこと、費用は `max_tokens` と発言の長さ・件数の上限で 1 回あたりが抑えられることが理由
- レート制限: クライアントの IP（`x-forwarded-for` の先頭）ごとに 1 分あたり 10 回（`src/libs/chat/rateLimiter.ts` の `createRateLimiter`。直近 1 分の時刻を持つ）。不正なリクエスト（400）は数えない。**メモリに持つので、Vercel のインスタンスごとに別々で、インスタンスが入れ替わると消える（ベストエフォート）**。確実に絞るなら、外部のストア（Upstash Redis など）が要る。`x-forwarded-for` の先頭を信じられるのは、Vercel がクライアントの送った値を上書きするため。AWS（Amplify・CloudFront）へ移すと、クライアントが送った `x-forwarded-for` の後ろに付け足す形になり、先頭を偽れるので、`clientIp` の取り方を見直す
- 費用の上限: 確実な上限は、Anthropic Console でこのキーのワークスペースに設定する月の使用額の上限（spend limit）にする。上のレート制限はベストエフォートで、インスタンスが増えると素通りしうるため、費用の歯止めにはならない
- モデルと呼び出し: `claude-haiku-5-5`、`output_config: { effort: 'low' }`、ストリーミングしない `messages.create`、`max_tokens: 1000`（`src/libs/chat/mascotPrompt.ts`。サーバーだけで読む）。`thinking`・`temperature`・`top_p`・`top_k`・assistant の prefill は送らない（Haiku 5.5 は既定で考える（adaptive thinking）。考えた分も `max_tokens` に数える）。クライアント（`@anthropic-ai/sdk`）はリクエストごとに作り、`timeout` 20 秒・`maxRetries` 1（既定の 10 分・2 回では待たせすぎるため）。返事は `type === 'text'` のブロックだけをつなげ、2000 文字（コードポイント。絵文字などのサロゲートペアの途中では切らない）で切る（次の送信の履歴が `assistant` の上限で 400 にならないように）。テキストが空（考えただけで `max_tokens` に達したなど）なら `stop_reason` をログに出して 502。テキストがあって `stop_reason === 'max_tokens'`（途中で切れた）なら、そのまま返して `console.warn` に残す
- 拒否: `stop_reason === 'refusal'`（HTTP 200 で返る。Haiku にはサーバー側の代わりのモデルが無い）なら、決まったおわびの返事（`CHAT_REFUSAL_REPLY`）を返す
- システムプロンプト（`MASCOT_SYSTEM_PROMPT`）: このサイトのマスコットとして、日本語で 2〜3 文、Markdown を使わずに答える。案内してよいのは、トップページ（ヒーロー・投稿・経験（スキル））、`/blog/`（本文も探す検索・ページ送り・サイドメニューのカテゴリー・タグ・年別アーカイブ）、`/contact/`、ヘッダー（メニュー・テーマの切り替え）とフッターだけ。記事の中身やサイトの持ち主の経歴・個人情報は知らないと答え、ページを作り上げない。職務経歴書（`/resume/`）には触れない（導線を隠しているため。「職務経歴書と agent view」の節。`tests/unit/app/api/chat.test.ts` で、プロンプトに `resume`・`職務経歴` が無いことを確かめる）
- エラー: 待てば直るかもしれない SDK のエラー（`RateLimitError`、`InternalServerError` とその子（`OverloadedError` の 529 など）、`RequestTimeoutError` の 408、`APIConnectionError` とタイムアウトの `APIConnectionTimeoutError`）は 502 `{ error: 'Failed to reply' }`。それ以外の SDK のエラー（キーの誤り 401・権限 403・リクエストの誤り 400・モデルが無い 404 など）は待っても直らないので 500 `{ error: 'Server misconfiguration' }`。`APIConnectionError` も `APIError` の子なので、一時的かどうかを先に判定する。SDK 以外のエラー（想定外）は 502。どれもクラスで見分け、メッセージの文字列では判定しない。ログには、API のエラーならクラス名・`status`・`error.type`・`request-id`、通信エラーならクラス名と原因のコード（`cause` を数段たどる。undici では `TypeError: fetch failed` の `cause` の `code`）だけを出す（メッセージには発言の中身が入りうるので出さない）
- 環境変数 `ANTHROPIC_API_KEY`（必須）: 未設定のとき、`NODE_ENV` が `production` なら変数名だけをログに出して 500 `{ error: 'Server misconfiguration' }`。それ以外（開発サーバー）では、Claude API を呼ばずに決まったモックの返事（「（モックの返事）APIキーを設定すると、ここに本物の返事が出るよ。」と、最後の発言の先頭 30 文字）を返す（キーを用意する前に画面で動きを確かめるため）。どちらも、認証・検証・レート制限は先に通す。キーはリクエストのたびに読むので、キーの無い環境（Vercel Preview など）でもビルドは通る
- テスト: ユニット（`tests/unit/app/api/chat.test.ts`）は `@anthropic-ai/sdk` を差し替え（エラーのクラスは本物を使う）、送る引数をそのまま比べる。e2e（`mascot.spec.ts` の「チャット」）は `/api/chat` を `page.route` で差し替え、体のクリック・キーボードのボタンから開く・返事が出る・話しているあいだは出かけない・Escape で閉じてフォーカスが戻る・429 の案内を確かめる。e2e のサーバーは `ANTHROPIC_API_KEY` を空にし（`NODE_ENV=production` なので 500）、本物の Claude API を呼ばない。本物の Claude API に送った確認はしていない（キーが無いため）

### ナビの部屋（/room/。RoomController・RoomArt）

`/room/` は、ヘッダーの下の高さいっぱいに、ナビが住む部屋を横から見た断面（壁の切り口に斜線）のドット絵で出す。ドロワーメニュー（`DrawerMenu`）とフッター（`GlobalFooter`）からリンクする。

- ページ: `src/app/(room)/room/page.tsx`（Server Component。`revalidate = 3600`）が、最新の投稿 3 件（`fetchBlogList('blog', { limit: 3, fields: 'id,title' })`。並びは `/blog/` と同じ microCMS の既定）と、隠していないスキル（`fetchSkillAll()` のカテゴリーごと。名前の無いカテゴリーは出さない）を取得して、`RoomClient` に渡す。`RoomClient` は `dynamic(..., { ssr: false })` で `Room` をブラウザだけで読み込み、`Room` の `mountRoom` は `whenIdle`（`MascotClient` と同じ。`components/whenIdle.ts`）でブラウザが空いてから `RobotRenderer` を `import()` する（部屋の絵とボタンは先に使える）。`(room)/layout.tsx` は `<main>` の幅の上限と余白を `room.module.css` で打ち消し、`overflow: hidden` にする（body のグリッドの `1fr` の行に収まり、スクロールしない）
- 大きさ: 部屋の 1 ドットはナビと同じ `devicePxPerDot(dpr)` デバイスピクセル（dpr 1・2 では 2 CSS px）で、部屋の幅・高さ（ドット）は `floor(部屋の CSS の大きさ ÷ 1 ドットの CSS の大きさ)`。ナビは画面の幅によらず 40 ドット（名目 80px）で、x は部屋のドットにそろえる
- 配置: `libs/layout.ts` の `layoutRoom(幅, 高さ)` が `RoomLayout`（床の高さ・歩ける範囲・家具 `Furniture[]`（`id`・矩形・立つ位置 `spotX`・調べたときの `action`（`pc`・`skills`・`sleep`・`null`））・椅子の座面・枕・飾り）を返す。机と椅子は左の壁際、ベッドは右の壁際、本棚は机の右、窓は残りの壁の真ん中、植物は窓の下。幅 300 ドット未満（スマホ）では、机・椅子・本棚・ベッドを小さくし、間を詰める（モニターも小さく描く）。縦に長い部屋では、窓を大きくし、上の壁に棚・ポスター・時計を足す
- 状態機械: `libs/roomController.ts` の `RoomController`。状態（`RoomState`）は判別可能な共用体で、`idle`・`walking`（行き先と、着いたら立つ・使う・眺める）・`stepping`（矢印キーを押している向き）・`using`（机に座る・本棚を見る。吹き出しを出す）・`visiting`（ひとりで家具を眺める）・`sleeping`・`chatting`。時刻と環境（`layout`・`instant`・`night`）は呼び出し側が `update(now, env)` で毎フレーム渡し、姿（`RoomPose`。x・足の高さ・向き・歩く・寝転ぶ・表情・記号・吹き出し）を返す。最初の `update` で、昼は机に座って（`visiting`）、夜は眠って（`sleeping`）始まる。操作が 15 秒（`WANDER_AFTER_MS`）無いと、机 → 窓 → 本棚 → 植物の順にひとりで歩いて 8 秒ずつ眺め、夜（日本時間 19 時〜翌 5 時）はベッドへ歩いて眠る。眠っているときの操作（歩かせる・調べる・クリック）では、ベッドの前に立って寝ぼけた顔（半目と `?`）を 0.7 秒してから動く。歩く速さは 48 ドット／秒で、遠いときは 2.5 秒で着くよう速める（ひとりで歩くときは 24 ドット／秒）。`chatBridge` の `ChatTalker`（`talk()`・`endTalk()`）も満たし、話しているあいだはその場にいる
- 操作: ←→（A・D）で歩き、↑・Enter・Space で立っている場所（立つ位置から 12 ドット以内）の家具を調べる（何も無ければ `role="status"` で知らせる）。キーは部屋（`<section aria-label="ナビの部屋" tabIndex={0}>`）にフォーカスがあるか、何もフォーカスしていないときだけ受ける。クリックは `libs/hitTest.ts` の `hitTest` で、ナビ（描けているときだけ）→ 調べられる家具（パソコン・本棚・ベッド。歩いて調べる）→ 飾りの家具（その前まで歩く）→ 床（その x まで歩く）の順に判定する。ナビのクリックと「ナビと話す」ボタンでチャット欄（`MascotChat`・`MascotChatBridge`。左下のマスコットと同じ部品）をナビの頭の上に開く。同じ操作のボタン（パソコンを調べる・本棚を調べる・ベッドで眠る・ナビと話す）を部屋の上に置く。ドラッグ・投げはできない
- 吹き出し: パソコンは「パソコン：最新の投稿」（記事へのリンク）、本棚は「本棚：スキル」（カテゴリーごとの名前）を、チャット欄と同じ置き方（`placeChatPanel`・`placementStyle`）と見た目のモーダルでない `<dialog open>`（`RoomPanel`）で出す。開くとダイアログへフォーカスを移し、Escape・閉じるボタンで閉じて、開いたボタン（キー・クリックなら部屋）へフォーカスを戻す。歩き出すと閉じる（フォーカスが中にあれば部屋へ戻す）
- 絵: `renderer/RoomArt.ts` が、1 ドット = 1 画素のキャンバスに描いて CSS で拡大する（`image-rendering: pixelated`）。壁・家具などの動かない部分は（大きさ・テーマ・時間帯）ごとに 1 回だけ描いて照明を掛けておき、毎フレームは窓（空・雲・カーテンの揺れ）・モニターの画面・ガーランド・植物・時計（日本時間の今の時刻）の矩形だけを描き直して `putImageData` で書く。窓の外は日本時間の昼（6〜16 時）・夕方（17〜18 時）・夜（19〜5 時）。照明（`renderer/lighting.ts`）はサイトのテーマで変わり、ダークでは部屋を暗くしてデスクライト・モニター・ガーランド・フロアランプ・窓の光を 4×4 のディザで灯す（光る画素はそのまま）。テーマは `data-theme` を `MutationObserver` で見る。絵はすべてコードで描いたオリジナル
- 動きを減らす設定: ナビは歩かずに行き先へすぐ移り（矢印キー 1 回で 16 ドット）、カーテン・植物は揺れず、絵は時計の分が変わったときだけ描き直す。three を読み込む前・WebGL2 が使えないときも、ナビはすぐ移る扱いで状態機械を進める
- WebGL2 が使えないとき: 部屋の要素を `data-navi="unsupported"` にしてナビを隠し、「ナビと話す」ボタンを出さない（部屋・ほかのボタン・吹き出しは使える）
- e2e（`tests/e2e/feature/room/room.spec.ts`・`tests/e2e/guest/room.spec.ts`）は絵を読まず、部屋の要素の `data-room-state`・`data-navi-x`・`data-navi`・`data-time`・`data-room-panel` で確かめる。`page.clock.install({ time })` で日本時間の昼（夜のテストは夜）に固定し、調べる流れは動きを減らす設定（歩く時間を待たない）で動かす。ナビに触るテストだけ、WebGL2 が使えないブラウザで skip する

## PWA

`src/app/manifest.ts` — `sitemap.ts` / `robots.ts` と同じファイル規約で `/manifest.webmanifest` を生成し、ホーム画面への追加・スタンドアロン起動を可能にする。`shortcuts` により、ホーム画面アイコン長押しメニューからブログ一覧・検索・スキル一覧・お問い合わせへ直接遷移できる。アイコンは `purpose: 'any'`（`icon-192.png` / `logo.png`）と `purpose: 'maskable'`（`icon-maskable-512.png`）を別ファイルに分けている。maskable用はOSのマスク形状（丸型・角丸など）で端が切り取られてもロゴが欠けないよう、セーフゾーン（中央80%円）内に収めた上で背景色（`background_color`）を全面に敷いた専用画像。マニフェスト本体と、そこが参照する `public/icon-192.png` / `public/icon-maskable-512.png` / `public/logo.png` は認証ミドルウェア（`src/proxy.ts` の `matcher`）から除外しており、未ログイン状態でも取得できる。`layout.tsx` の `viewport.themeColor` は OS のカラースキーム（`prefers-color-scheme`）に連動し、サイト内の Cookie ベースのテーマ切替とは独立している。

`public/sw.js` は外部依存のない手書きの Service Worker で、`layout.tsx` のインラインスクリプト（テーマ初期化スクリプトと同じパターン）から登録される。スクリプトの中身は `src/libs/pwa/registerServiceWorker.ts` の `swRegisterScript`。登録に失敗してもページの表示は止めず、原因を追えるよう `console.warn` に残す（#85）。キャッシュは用途別に2系統に分離している。

- `precache-v1`（install時に確定）: `/offline/` とその `<link rel="stylesheet">`（ビルド毎にファイル名がハッシュ化されるため、キャッシュ済みHTMLから実際のhrefを読み取って動的に取得する）、`icon-192.png`。オンラインで一度も `/offline/` を開いたことがなくても、初回オフライン時からフォールバックページがスタイル込みで表示される。
- `runtime-v1`（`/_next/static/*` の cache-first ランタイムキャッシュ）: コンテンツハッシュ付きで実質不変だが、デプロイの度に新しいファイルが積み上がり続けるため、件数上限（`MAX_RUNTIME_ENTRIES`）を超えたら挿入順で古いエントリから間引く。`activate` イベントのクリーンアップは `precache-v1` / `runtime-v1` 以外のキャッシュ名を削除する。

ページ遷移は network-first でオフライン時に `precache-v1` の `/offline/`（`src/app/offline/page.tsx`。共通ヘッダー・フッターや MicroCMS 依存を持たない独立したページ）にフォールバックする。ページ本文や API レスポンスはキャッシュしない。`offline` と `sw.js` も `manifest.webmanifest` / アイコン群と同様に認証ミドルウェアの `matcher` から除外している。

## Node.js のバージョン

Node.js のバージョンは 2 か所で決まる。ローカル（nvm など）と CI（`check.yml` の `node-version-file`）は `.nvmrc`、Vercel のビルドと実行環境（Functions。SSR・API ルート・ISR の再生成）は `package.json` の `engines.node` を使う（Vercel はプロジェクト設定より `engines` を優先する）。`engines.node` は `26.x` のようにメジャーバージョンだけ固定する（Vercel は 26 系の最新版を使うので、マイナー・パッチは `.nvmrc` と一致するとは限らない）。`>=26` のように上限が無いと、Vercel は新しいメジャーバージョンが使えるようになった時点でビルドの Node.js を自動で上げる（ビルドログに `Detected "engines"` の警告が出ていた。#90）。メジャーバージョンを上げるときは、`.nvmrc`・`engines.node` を同じ PR でまとめて更新し、型の `@types/node` も同じメジャーにそろえる（`engines` は `npm install` で `package-lock.json` の写しも更新される）。

## 依存パッケージの overrides

今は `package.json` の `overrides` を使っていない。以前は `guarded-fetch` 配下の `undici` を `7.30.2` に固定していた（#54）。`just-bash@3.6.0` が依存する `guarded-fetch@0.1.3` が `undici@7.29.0` を固定で要求し、`npm audit` に high（GHSA-r53p-7pc4-xj5r など、修正は 7.30.1 以降）が出ていたため。`just-bash@3.6.2` の `guarded-fetch@0.2.0` が `undici@7.30.1` を要求するようになったので、overrides を削除した（#124。残すと、上流が指定する版を固定した版で上書きし続けてしまう）。依存の脆弱性を overrides で抑えるときは、外す条件をこの節に書いておく。

## 依存パッケージの install script（allowScripts）

npm 11.20 は、`package.json` の `allowScripts` に無い依存パッケージの install script を**実行したうえで**警告を出す（`--strict-allow-scripts` ならエラー。npm の docs には「既定でブロック」とあるが、11.20.0 の実装は警告だけ）。`false` にしたパッケージの install script だけが実行されない。次の 3 つは install script が要らないので、`false` で明示的に拒否している（#67。`sass` の依存だった `@parcel/watcher` は、`sass` を削除したので外した。#113）。拒否する前はこれらの install script が実行されていた（ネイティブビルドやビルド済みバイナリのダウンロード）。

- `@mongodb-js/zstd` — `just-bash` の optionalDependencies（zstd 圧縮のネイティブ実装）。`just-bash` は 404 ページのターミナル演出でブラウザ内だけで使い、ブラウザ用バンドルはこれを読み込まない（Node 用バンドルも遅延 import で、無くても落ちない）
- `node-liblzma` — 同じく `just-bash` の optionalDependencies（xz 圧縮）。理由は `@mongodb-js/zstd` と同じ。macOS ではネイティブビルドに失敗して optional として外れるため、ローカルには入っておらず、`npm install-scripts deny` では指定できない（`package.json` を直接編集した）
- `fsevents` — `vite`（Vitest）の optionalDependencies で macOS だけに入る。実際のパッケージには install script も `binding.gyp` も無く、ビルド済みの `fsevents.node` を同梱している。lockfile の `hasInstallScript: true` に由来する警告を消すための記録

依存の更新で install script を持つパッケージが増えると、`npm install` で同じ警告が出るので、そのつど要否を確かめて `deny` か `approve` で記録する。ネイティブビルドを走らせないよう、`npm install-scripts approve --all` は使わない。`npm install-scripts prune`（インストールされていないパッケージの行を消す）は、Linux では `fsevents` が、macOS では `node-liblzma` が入らないため、実行するとその行が消える。prune の後は消えた行を戻す。

## Lint・フォーマット

Biome（`biome.json`）で lint とフォーマットを一元管理する。ESLint は使用していない。husky + lint-staged により `git commit` 時に `src/` 以下のステージ済みファイルへ自動実行される。`.ts/.tsx` はフォーマット後に lint チェック、`.css` は同様。lint エラーはコミットをブロックし、自動修正は行わない。フォーマットのみ自動修正される。

## テスト構成

- **ユニットテスト**: Vitest + jsdom。`tests/unit/` 以下に配置。セットアップファイルは `tests/unit/setup.ts`。`vitest.config.mts` でタイムゾーンを本番（Vercel）と同じ UTC に固定している（日本時間のマシンでも、環境のタイムゾーンに依存する日付の整形を検出できるように。#113）。
- **e2e テスト**: Playwright。`tests/e2e/` 以下に配置。手元では `.env.local` から `AUTH_USERNAME` / `AUTH_PASSWORD` を読み込む。CI（`.github/workflows/e2e.yml`）では、ジョブが実行ごとに作った値を使う（「Claude Code 自動化」の CI の節）。
  - `auth.setup.ts` でログインし、ストレージ状態を `playwright/.auth/storageState.json` に保存する。
  - ほとんどのテストプロジェクトは `setup` に依存し、そのストレージ状態を使用する。
  - `guest` プロジェクトのみ認証状態なしで `auth/page.spec.ts` と `tests/e2e/guest/` 配下を実行する（`playwright.config.ts` の `GUEST_SPECS`。ログイン済みプロジェクトからは除外）。
  - テスト対象のサーバーは、毎回 `next build` した本番ビルドを e2e 専用ポート 3100 で `next start` する（`reuseExistingServer: false`）。開発サーバーは初回アクセス時のコンパイル待ちで `page.goto` がタイムアウトしやすいため使わない。`next dev` は `.next/dev` を使うので、開発サーバーを起動したままでも e2e を実行できる。
  - e2e 用サーバーの環境変数で `NODE_ENV=production`（dotenv で読み込んだ `.env.local` の値が引き継がれるとビルドが失敗するため）、`RESEND_API_KEY` を空（モックが外れても本物のメールを送らない）、`ANTHROPIC_API_KEY` を空（`page.route` の差し替えが外れても本物の Claude API を呼ばない）、`GA_ID`・`GTM_ID` を空（本番のアナリティクスにテストのページビューを送らない。外部スクリプトで load が遅れるのも防ぐ）、`NEXTAUTH_URL` を 3100 に上書きする。
  - `serviceWorkers: 'block'` を既定にしている。Service Worker がページを制御すると `page.route` のモックがすり抜け、実 API にリクエストが届くため（オフラインのテストのみ `test.use({ serviceWorkers: 'allow' })`）。
  - retries は使わない（不安定さを隠さない）。手元では失敗時に `trace: 'retain-on-failure'` でトレースを残す。CI（`CI` 環境変数があるとき）はトレースとスクリーンショットを取らず（公開リポジトリのため）、レポーターは `github`（PR の注釈）と `list`、`forbidOnly` で `test.only` の取り残しを失敗にする。
