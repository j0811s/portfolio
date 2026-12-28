# Portfolio Site

Next.js (App Router) + MicroCMS で構築したポートフォリオサイト。

技術スタック・システム構成・開発ワークフロー・品質ゲート・実行環境を 1 ページにまとめた資料は [docs/portfolio-guide.html](docs/portfolio-guide.html) にあります（ブラウザで開いてください。外部のリソースを読み込まないので、オフラインでも表示できます）。

## 技術スタック

| カテゴリ | ライブラリ |
|---|---|
| フレームワーク | Next.js 16 (App Router) |
| 言語 | TypeScript |
| CMS | MicroCMS |
| API | Hono |
| 認証 | NextAuth.js v4 |
| メール送信 | Resend |
| チャット | Claude API（`@anthropic-ai/sdk`。マスコットのチャットボット） |
| フォーム | react-hook-form |
| 状態管理 | Jotai |
| スタイル | CSS Modules |
| 3D 描画 | three（ログイン後のページの左下と、ナビの部屋に出すドット絵のロボット「ナビ」） |
| フォント | next/font（Noto Sans JP / JetBrains Mono をビルド時に自己ホスト） |
| Lint / Format | Biome |
| ユニットテスト | Vitest |
| E2E テスト | Playwright |

## セットアップ

### 環境変数

`.env.local` を作成して以下を設定します。

```
MICROCMS_SERVICE_DOMAIN=
MICROCMS_API_KEY=
MICROCMS_HISTORY_SERVICE_DOMAIN=
MICROCMS_HISTORY_API_KEY=
SITE_URL=http://127.0.0.1:3000
GA_ID=
GTM_ID=
AUTH_USERNAME=
AUTH_PASSWORD=
NEXTAUTH_SECRET=
NEXTAUTH_URL=
RESEND_API_KEY=
RESEND_FROM_EMAIL=
CONTACT_TO_EMAIL=
ANTHROPIC_API_KEY=
```

`ANTHROPIC_API_KEY` はマスコットのチャット（`POST /api/chat`）が使う Claude API のキーです。未設定のとき、開発環境（`NODE_ENV` が `production` 以外）では固定のモックの返事を返し、本番では 500 になります。

チャットの費用と信頼の前提:

- 費用の確実な上限は、Anthropic Console でこのキーのワークスペースに設定する月の使用額の上限（spend limit）です。必ず設定してください。サーバーの回数の制限（IP ごとに 1 分 10 回）はサーバーのメモリで数えるため、Vercel のインスタンスが増えたり入れ替わったりすると素通りしうる目安です。
- 回数の制限は `x-forwarded-for` の先頭を IP として使います。Vercel はクライアントが送った値を上書きするので信じられますが、AWS（Amplify・CloudFront）はクライアントが送った値の後ろに付け足すため先頭を偽れます。AWS へ移すときは IP の取り方（`clientIp`）を見直してください。
- サーバーは、クライアントが送ってきた会話の履歴（マスコットの返事を含む）をそのまま使います。書き換えた履歴で答えを誘導できますが、マスコットにはツールもサイトのデータも渡しておらず、1 回の費用も `max_tokens` と発言の長さ・件数の上限で抑えられるため、受け入れたリスクとしています。
- Claude API のエラーのうち、混雑・障害・通信エラー・タイムアウトは 502、キーの誤りなど待っても直らないものは 500 を返します。画面は返事を 45 秒待って来なければ取り消します。

### 起動

```bash
npm install
npm run dev
```

[http://localhost:3000](http://localhost:3000) で起動します。

## コマンド

```bash
npm run dev          # 開発サーバー起動 (port 3000)
npm run dev:safe     # 開発サーバー起動 (メール・Claude API・GA のキーを空にする)
npm run build        # プロダクションビルド
npm run lint         # Biome lint チェック
npm run lint:fix     # Biome lint 自動修正
npm run format       # Biome フォーマット自動修正
npm run check        # Biome lint + format チェック
npm run doctor       # React の問題の検査 (react-doctor)
npm run knip         # 使っていないファイル・export・依存の検査
npm run test         # ユニットテスト (Vitest)
npm run coverage     # ユニットテスト + カバレッジ (目安を下回ると終了コードが 1 になる。詳しくは coverage/index.html)
npm run e2e          # E2E テスト (Playwright。毎回本番ビルドしてポート 3100 で起動)
npm run e2e:report   # Playwright HTML レポート表示
npm run e2e:codegen  # E2E テスト自動生成
npm run lighthouse   # 主なページの Lighthouse スコアを表で出す (合格ラインを下回ると失敗する)
```

`npm run lighthouse` は、本番ビルドを手元の `next start` で動かして測ります。Vercel 本番のスコアではありません（通信や CDN の差を含まない）。合格ラインは `tests/lighthouse/scores.spec.ts` の `PASS_SCORES`（ページごとの例外は `TARGETS`）にあり、レポートは `lighthouse-report/` に残ります。CI では流しません。

カバレッジの目安は `vitest.config.mts` の `thresholds` にあります。`src/` の ts/tsx をすべて数え、テストから読まれないファイルは 0% になります。ユニットテストだけの値で、E2E で通る画面は数に入りません。

## CI

`.github/workflows/check.yml` が PR と `main` への push（`src/`・`tests/`・依存や設定ファイルの変更時のみ）で `npm run check`（Biome lint + format）・`npm run knip`（使っていないコードの検査）・`npm run test`（Vitest）を実行します。カバレッジは CI では測らず、手元の `npm run coverage` の値を参考にします（目安を下回ってもマージは止まりません）。

`main` はリポジトリルールセットで保護されており、変更は PR 経由のみで、Check が通過していない PR はマージできません。

`.github/workflows/release.yml` が `main` へのマージ時に、前回の `v*` タグ以降のコミットの型（Conventional Commits）から次のバージョンを決めて GitHub Release を自動作成します（`feat` → minor、`fix` → patch、破壊的変更 → major、それ以外のみならリリースなし）。GitHub Actions の障害などで実行が取りこぼされた場合は、`gh workflow run release.yml` で手動で再実行できます。どの実行も実行時点の `main` の最新を基準にするため、リリース済みなら何もせず、遅れて動き出した古い実行とも重複しません。

## ページ構成

| パス | 説明 |
|---|---|
| `/` | トップページ（投稿一覧・スキル）。メインビジュアルの後ろで、ドットの盤面がポインターやクリックに合わせて浮き沈みする |
| `/blog/` | ブログ記事一覧・検索・ページ送り（`?q=`・`?page=`） |
| `/blog/[postId]/` | ブログ記事詳細 |
| `/blog/[postId]/preview/` | 下書きのプレビュー（MicroCMS プレビュー参照） |
| `/blog/page/[num]/` | `/blog/?page=[num]` へリダイレクト（旧ページネーションURL） |
| `/blog/categories/[catId]/` | カテゴリー別記事一覧（`page/[num]/` でページ送り） |
| `/blog/tags/[tagId]/` | タグ別記事一覧（`page/[num]/` でページ送り） |
| `/blog/archive/[year]/` | 年別アーカイブ（`page/[num]/` でページ送り） |
| `/blog/categories/`・`/blog/tags/`・`/blog/archive/` | 一覧ページは持たず、404 を返す（`noindex`） |
| `/blog/search/` | `/blog/?q=` へリダイレクト（旧検索結果URL） |
| `/resume/` | 職務経歴書（経歴用 microCMS の `careers`・`resume`・スキルから生成）。ドロワー・フッター・404 の端末からはリンクせず、URL を知っている人だけが開く |
| `/resume/agent/`・`/resume/index.md` | 職務経歴書を Markdown で表示（agent view）・生の Markdown |
| `/blog/[postId]/agent/`・`/blog/[postId]/index.md` | 記事を Markdown で表示（agent view）・生の Markdown |
| `/contact/` | お問い合わせフォーム。どこからもリンクせず、URL を知っている人だけが開く |
| `/room/` | ナビの部屋。横から見た部屋のドット絵にナビが住んでいて、歩かせる（←→・床のクリック）・家具を調べる（パソコンで最新の投稿 3 件、本棚でスキル、ベッドで眠ると夢に過去の投稿が 1 件、レコードで音楽、出口のドアでトップページへ）・話しかける（右下の、つかんで動かせるオンラインゲーム風のチャットログ）ことができる。窓の外は日本時間の昼・夕方・夜、照明はテーマで変わる（ダークではナビの体も部屋の明かりで照らす）。ヘッダーだけでフッターは出さない。メニューとフッターのリンクから入るときは、左下のナビがドアを開けて中へ入る動きを見せ、出口のドアから出るときはその逆を見せる。パソコンから投稿を開くときは、モニターの中へ入り、映像が乱れながら記事が映る。夢から投稿を開くときは、雲が画面を包み、晴れると記事が見える（どれもクリックなどで飛ばせる） |
| `/auth/` | ログイン |
| `/offline/` | オフライン時のフォールバックページ |
| （存在しないパス） | 404 ページ。ブラウザ内で動くターミナル演出から `bash blog.sh` などでページを移動できる。未ログインでは `/auth/` へリダイレクトされる |
| `/sitemap.xml` | サイトマップ（自動生成）。ログイン必須で、未ログインには公開しない |
| `/robots.txt` | クローラー設定（自動生成）。未ログインでも取得でき、主要 AI クローラーはサイト全体を拒否 |
| `/manifest.webmanifest` | Web App Manifest（自動生成、PWAインストール可能化） |

## API ルート

`src/app/api/[[...route]]/route.ts` に Hono でまとめています。

| エンドポイント | 認証 | 説明 |
|---|---|---|
| `GET /api/draft` | — | プレビューモード有効化 |
| `GET /api/draft/disable` | — | プレビューモード解除 |
| `GET /api/blog` | 必須 | ブログ一覧取得（`q`・`limit`・`offset`対応） |
| `POST /api/contact` | 必須 | お問い合わせメール送信（Resend） |
| `POST /api/chat` | 必須 | マスコットのチャットの返事（Claude API。サイトの案内と雑談だけ） |

## MicroCMS プレビュー

MicroCMS の管理画面から下書きコンテンツをプレビューできます。

**設定手順：**

1. MicroCMS 管理画面で `API設定 > 画面プレビュー` を開く
2. 遷移先 URL に以下を設定する

```
https://your-domain.com/api/draft?id={CONTENT_ID}&draftKey={DRAFT_KEY}
```

プレビュー画面には「プレビューモードで表示中」バナーが表示され、バナー内のリンクからプレビューを終了できます。

## ディレクトリ構成

```
src/
├── app/                  # ページ・API ルート
│   ├── (login)/          # 認証が必要なページ
│   │   ├── blog/         # ブログ関連ページ
│   │   └── contact/      # お問い合わせページ
│   ├── (room)/           # ナビの部屋（認証が必要。ヘッダーだけのレイアウト）
│   ├── (logout)/         # 認証不要なページ (ログイン画面)
│   ├── api/              # API ルート (Hono)
│   ├── offline/          # オフライン時のフォールバックページ
│   ├── not-found.tsx     # 404 ページ
│   ├── sitemap.ts        # sitemap.xml 自動生成
│   ├── robots.ts         # robots.txt 自動生成
│   └── manifest.ts       # manifest.webmanifest 自動生成
├── features/             # 機能別コンポーネント
│   ├── agent-view/       # agent view（Markdown 表示）の部品
│   ├── blog/
│   ├── contact/          # お問い合わせフォーム (react-hook-form)
│   ├── header/
│   ├── footer/
│   ├── hero/
│   ├── theme/
│   ├── resume/           # 職務経歴書ページの表示部品
│   ├── skills/
│   ├── skeleton/
│   ├── mascot/           # 左下のドット絵のロボット「ナビ」(three) とチャット
│   ├── room/             # ナビの部屋（部屋の絵・配置・ナビの状態機械・チャットログ）
│   └── not-found/        # 404 ページのターミナル演出 (@wterm/react + @wterm/just-bash)
├── components/           # 共通 UI コンポーネント
├── libs/                 # ユーティリティ
│   ├── microcms/         # MicroCMS クライアント
│   ├── blog/             # ブログヘルパー
│   ├── markdown/         # 記事・職務経歴書の Markdown 生成
│   ├── resume/           # 職務経歴書の整形・技術スタックの突き合わせ
│   ├── contact/          # お問い合わせの入力検証（クライアントと API で共有）
│   └── seo/              # メタデータ生成
├── styles/               # グローバル CSS（index.css）とページ単位の CSS Modules（pages/）
├── hooks/                # カスタムフック
├── types/                # TypeScript 型定義
├── constants/            # 定数
└── proxy.ts              # 認証ミドルウェア（未ログインを /auth へリダイレクト）

scripts/
└── next-version.sh       # 自動リリース用: 前回タグ以降のコミットの型から次のバージョンを判定

tests/
├── unit/                 # Vitest
├── e2e/                  # Playwright
│   └── guest/            # 未ログインで実行するテスト（認証ミドルウェアの対象外パス・robots.txt）。auth/page.spec.ts も未ログインで実行
└── lighthouse/           # Lighthouse の計測（Playwright で実行。npm run e2e と CI には入らない）
```

`public/sw.js` — 手書きの Service Worker。`/_next/static/*` を cache-first、ページ遷移を network-first でキャッシュし、オフライン時は事前キャッシュ済みの `/offline/`（スタイル込み）にフォールバックする。プリキャッシュとランタイムキャッシュ（件数上限付き）を別キャッシュに分離している。
