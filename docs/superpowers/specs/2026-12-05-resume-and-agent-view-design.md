# 職務経歴書ページと agent view の設計

日付: 2026-12-05

## 目的と背景

採用担当者・転職エージェントにログイン情報を渡し、ブログを含むサイト全体を見てもらう。そのための職務経歴書ページを新設し、あわせて「AI に渡すための Markdown 表示（agent view）」を用意する。読み手は人間だが、内容を自分の AI に読ませることも想定する。

参考にしたのは e2e.com のトップ（`/?view=agent`）。通常ページとは別に、同じ内容を Markdown のまま見せる画面があり、次の要素を持つ。

- 上部に `[ agent view ]` の表示
- `copy markdown`（Markdown をクリップボードへコピー）
- `raw .md`（生の Markdown を返す URL へのリンク）
- `[ view as human ]`（通常表示へ戻る）
- 通常ページ側には「view as: human / agent」の切り替え

## ゴール

1. 職務経歴書ページ `/resume/`（人間向け）を新設する
2. 職務経歴書と記事詳細（`/blog/[postId]/`）に agent view と生の Markdown を用意する
3. 人間向けページと agent view を相互に切り替えられるようにする

## 非ゴール

- 認証の変更（全ページログイン必須のまま。`src/proxy.ts` の `matcher` は変更しない）
- `llms.txt` やサイト全体の Markdown インデックス
- トップ・ブログ一覧・アーカイブ・タグ・カテゴリ・お問い合わせの agent view
- 記事プレビュー（`/blog/[postId]/preview/`）の agent view
- AI チャット等の対話 UI

## アンチゴール（動いても失敗とみなすもの）

- 記事詳細ページの静的生成と ISR が効かなくなること
- 職務経歴の内容が git に残ること（リポジトリにデータファイルを置かない）
- 生の Markdown（`.md`）がログインなしで取得できること
- agent view と `raw .md` と `copy markdown` で内容がずれること

## 制約

- Next.js 16.4.6。実装前に `node_modules/next/dist/docs/` の該当ガイド（Route Handler の静的化・`revalidate`、`generateStaticParams`）を読む
- `next.config` は `trailingSlash: true`
- microCMS のデータを表示するページ・ルートには `revalidate = 3600` を付ける
- 取得関数の `catch` は `handleMicroCMSError` に集約する（400/404 → `notFound()`、それ以外は投げ直す）
- CSS Modules ではネスト構文を使わない
- react-doctor の指摘 0 件を維持する
- 色・フォーカスリングは既存の CSS 変数（`--text-secondary`、`--focus-ring` など）を使い、WCAG AA を満たす

## 検討した作り方

### agent view の URL

| 案 | 内容 | 結果 |
|---|---|---|
| **A（採用）** | 別 URL（`…/agent/`）と生の Markdown（`…/index.md`）。どちらも静的生成と ISR | 静的生成と ISR を保てるため採用 |
| B | `?view=agent` をサーバーで読む | ページが動的になり、静的生成と ISR が効かなくなるため不採用 |
| C | `?view=agent` を画面内で切り替える | 全記事ページが Markdown を余分に持ち、直接開くと通常の表示が一瞬出るため不採用 |

A を採用したため、URL は e2e の `?view=agent` 形式にはならない。これは受け入れている。

### 職務経歴データの置き場所

| 案 | 内容 | 結果 |
|---|---|---|
| X | リポジトリ内の TypeScript データファイル | 内容を git に残したくないため不採用 |
| **Y（採用）** | microCMS の API | 採用 |

## 決まっていること

### ルート

| パス | 種類 | 内容 |
|---|---|---|
| `/resume/` | ページ | 職務経歴書（人間向け） |
| `/resume/agent/` | ページ | 職務経歴書の agent view |
| `/resume/index.md` | Route Handler | 職務経歴書の生の Markdown（`Content-Type: text/markdown; charset=utf-8`） |
| `/blog/[postId]/agent/` | ページ | 記事の agent view（`generateStaticParams` で全記事を生成） |
| `/blog/[postId]/index.md` | Route Handler | 記事の生の Markdown（`generateStaticParams` で全記事を生成） |

- すべて `src/app/(login)/` の下に置き、ログイン必須とする。今の `matcher` で `.md` も認証の対象になっている
- agent view のページは `robots: { index: false }` とし、canonical は人間向けページにする
- 記事の agent view・`.md` は公開済みの記事だけを対象にする（ドラフトは対象外）

### 職務経歴書の構成（人間向け・Markdown 共通）

1. 職務要約
2. 活かせる経験・スキル
3. 職務経歴（会社・期間ごと → プロジェクトごと: プロジェクト名・URL・詳細・役割・メンバー・技術スタック・成果）
4. 技術スキル（既存の microCMS `skill` から取得したカテゴリとスキル名。`hidden` は除く）
5. 自己PR

資格の節は持たない（`resume` API に資格のフィールドを作っていないため）。全フィールドが任意入力なので、空のフィールドは見出しごと出さない。

### microCMS

- 職務経歴の API は、`skill` と同じ**経歴用サービス**（`MICROCMS_HISTORY_SERVICE_DOMAIN` / `MICROCMS_HISTORY_API_KEY`）に作成済み（2026-12-05）。以前の `career` API を作り直したもの
- Claude Code の microCMS MCP は**ブログ用サービスにつながっている**（API は `blog`・`categories`・`tags` だけ）。経歴用サービスの API の確認・変更は管理画面で行う
- 既存の `skill` は「カテゴリ 1 件の中に、スキルを繰り返しフィールドで持つ」形（`SkillSet.skills: SkillInfo`）。スキル 1 つ 1 つは独立したコンテンツではないため、参照フィールドで結べない。プロジェクトの「技術スタック」はテキストで持ち、表示時に `skill` のスキル名と突き合わせる（一致しないものはテキストのまま出す）

#### スキーマ（作成済み。管理画面のスキーマのエクスポートより）

全フィールド任意入力。リッチエディタは使っていない（Markdown への変換が単純で、人間向けとの表示がずれにくい）。

- `careers`（リスト形式）: 職歴 1 件 = 会社・期間 1 つ
  - `company`（会社）: テキスト
  - `period`（期間）: テキスト（例: `2016 ~ 2018`。日付ではないので計算や並べ替えには使わない）
  - `info`（情報）: 繰り返しフィールド（カスタムフィールド `infomation`。綴りは microCMS のまま）
    - `project`（プロジェクト名）: テキスト
    - `details`（詳細）: テキストエリア
    - `url`（URL）: テキスト
    - `role`（役割）: テキスト
    - `member`（メンバー）: テキストエリア
    - `technologies`（技術スタック）: テキストエリア
    - `achievements`（成果）: テキストエリア
- `resume`（オブジェクト形式）: 職務経歴書の共通の項目
  - `summary`（職務要約）: テキストエリア
  - `strengths`（活かせる経験・スキル）: テキストエリア
  - `selfPr`（自己PR）: テキストエリア

エクスポートの JSON には API の型（リスト・オブジェクト）が含まれない。上の型は作成時の取り決めによる。取得時に型が違えば SDK の呼び出し（`getAllContents` / `getObject`）が失敗するので、実装の最初に確かめる。

#### 表示のルール（Claude の判断）

- テキストエリアの改行はそのまま残す（人間向けは `white-space: pre-line` 相当、Markdown では改行を保つ）
- `technologies` は改行・`,`・`、` で区切って 1 技術ずつに分ける
- `url` は `http://` か `https://` で始まるときだけリンクにする（それ以外はテキスト）
- 職歴の並び順は microCMS が返す順のまま（管理画面の並び順で調整する）

#### 「技術スタック」と `skill` の突き合わせ（Claude の判断）

- 一致の判定: 前後の空白を除き、大文字・小文字を区別せずに名前が完全一致したら一致とする。表記ゆれ（`Next.js` と `NextJS` など）は一致とみなさない（microCMS 側の表記をそろえて対応する）
- `hidden` のスキルは突き合わせの対象外（「技術スキル」の節に出さないため）
- 使い道は「技術スキル」の節だけ。人間向け・Markdown とも、スキルごとに「使ったプロジェクト」を並べる（例: `- React（案件A、案件B）`）。AI が「どの案件で使ったか」を答えられるようにするため
- プロジェクト側の「技術スタック」は、一致の有無にかかわらず microCMS に入力した表記のまま、テキストで出す（人間向けにロゴは出さない）

### 取得

- `src/libs/microcms/resume.ts` に取得関数を置く（`resume` は `getObject`、`careers` は `getAllContents`）。型は `src/types/global.d.ts` に追加する。経歴用サービスのクライアントは、`skill.ts` から切り出して共有する
- 取得関数の `catch` は `handleMicroCMSError` を通す
- 1 回の描画の中での重複は React の `cache()` で除く。`/resume/`・`/resume/agent/`・`/resume/index.md` はそれぞれ `revalidate = 3600`

### Markdown の生成

- 生成関数を `src/libs/markdown/` に置く。agent view のページと `.md` の Route Handler は**同じ関数の結果**を使う（内容のずれを防ぐため）
  - `resumeToMarkdown(resume, careers, skills): string`
  - `blogPostToMarkdown(post): string`
- 記事本文は microCMS のリッチエディタの HTML なので、`turndown` を新しく入れて変換する（サーバー側だけで使う）
  - コードブロック: 親要素の `data-filename` をファイル名として残し、言語は `highlight.js` の自動検出（`highlightAuto(...).language`）をフェンスに付ける
  - 記事の Markdown の先頭には、タイトル・公開日・更新日・カテゴリ・タグ・記事の URL を入れる

### agent view の画面

- 新しいフィーチャー `src/features/agent-view/` に共通のレイアウト部品を置く
  - 上部: `[ agent view ]`、`copy markdown`（Client Component。`navigator.clipboard.writeText`、コピー後に結果を表示し、失敗も表示する）、`raw .md` へのリンク、`view as human` へのリンク
  - 本文: Markdown の文字列を、そのままモノスペースで表示する（`<pre>`、折り返しあり）。HTML へ描画し直すことはしない
- 人間向けの `/resume/` と `/blog/[postId]/` には、本文の上に「view as: human / agent」の切り替えを置く。e2e のような全ページ共通のフッターには置かない（agent view があるのは 2 種類のページだけのため）
- 共通ヘッダー・フッターは通常どおり表示する

### ナビゲーション

- ヘッダーとフッターのナビゲーションに「職務経歴書」（`/resume/`）を追加する

### テスト

- ユニットテスト: `resumeToMarkdown`、`blogPostToMarkdown`（見出し・リスト・リンク・画像・コードブロックのファイル名と言語・空の項目）、`.md` の Route Handler の `Content-Type` と本文、`copy markdown` の成功と失敗
- e2e:
  - human と agent の切り替えリンク
  - `raw .md` が `text/markdown` を返すこと
  - 未ログインで `/resume/`・`/resume/agent/`・`/resume/index.md`・`/blog/[postId]/index.md` が `/auth` へリダイレクトされること（`tests/e2e/guest/`）

### ドキュメント

- `.claude/reference/architecture.md` に、職務経歴書・agent view・Markdown 生成・経歴用サービスの新しい API について追記する

## 実装する人に任せること

- 職務経歴書の人間向けの見た目（表・タイムラインなど）と、agent view の細かいスタイル
- Markdown の細かい書式（見出しの深さ、期間の書き方など）
- スキーマのフィールド ID の細部
- `turndown` の細かい変換ルール（表・埋め込みなど、記事で使われている要素に合わせる）
