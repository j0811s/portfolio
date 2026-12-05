# 職務経歴書ページと agent view 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 職務経歴書ページ `/resume/` を新設し、職務経歴書と記事詳細に「agent view（Markdown 表示）」と生の Markdown（`index.md`）を追加する。

**Architecture:** 職務経歴は microCMS の経歴用サービス（`careers` リスト・`resume` オブジェクト）から取得する。Markdown は `src/libs/markdown/` の純粋関数で生成し、agent view のページと `index.md` の Route Handler が同じ関数の結果を使う。agent view は別 URL（`…/agent/`）の静的ページで、静的生成と ISR（`revalidate = 3600`）を保つ。

**Tech Stack:** Next.js 16.4.6（App Router）、microcms-js-sdk、turndown（新規）、Vitest + Testing Library、Playwright、CSS Modules、Biome

**Spec:** `docs/superpowers/specs/2026-12-05-resume-and-agent-view-design.md`

## Global Constraints

- Next.js 16 は学習データと API が違うことがある。Route Handler の静的化・`generateStaticParams`・`revalidate`・`metadata` を書く前に `node_modules/next/dist/docs/` の該当ガイドを読む
- microCMS のデータを使うページ・Route Handler には `export const revalidate = 3600;`
- 取得関数の `catch` は `handleMicroCMSError`（`src/libs/microcms/handleMicroCMSError.ts`）を通す
- 新しいページ・ルートはすべて `src/app/(login)/` の下（ログイン必須）。`src/proxy.ts` は変更しない
- 職務経歴のデータをリポジトリに書かない（テストの値は架空のものにする）
- CSS Modules ではネスト構文を使わない。色は既存の CSS 変数（`--text-primary`・`--text-secondary`・`--focus-ring` など）を使い WCAG AA を満たす
- `next.config` は `trailingSlash: true`。内部リンクは末尾 `/` 付き（`index.md` は除く）
- `.md` のレスポンスは `Content-Type: text/markdown; charset=utf-8`
- agent view のページは `robots: { index: false, follow: false }`、`alternates.canonical` は人間向けページ
- `npx -y react-doctor@latest . --verbose` の指摘 0 件を維持する
- `src/` を編集すると PostToolUse フックが Biome を実行する。エラーが残れば `/biome-autofix`

## Review Focus

1. **職務経歴がほぼ空**（`resume` の全フィールドが空・`careers` が 0 件・`info` が空）→ ページは 404 にも 500 にもならず、空の見出しを出さない（Task 2・Task 5 のテスト）
2. **コードブロックの中にバッククォート 3 つ**（記事本文に ```` ``` ```` を含むコード）→ フェンスを 4 つ以上にして Markdown が壊れない（Task 3 のテスト）
3. **`data-filename` の無いコードブロック・`<pre>` 直下に `<code>` が無い HTML** → 変換が落ちず、ファイル名なしのフェンスになる（Task 3 のテスト）
4. **クリップボードが使えない**（`navigator.clipboard` が無い・`writeText` が reject）→ 「コピーできませんでした」を表示し、例外を外に出さない（Task 4 のテスト）
5. **存在しない記事 ID の `/blog/xxx/agent/`・`/blog/xxx/index.md`** → 404（500 にしない）（Task 7 のテスト）

---

## ファイル構成

| ファイル | 役割 |
|---|---|
| `src/types/global.d.ts`（変更） | `Resume`・`Career`・`CareerInfo` 型を追加 |
| `src/libs/microcms/historyClient.ts`（新規） | 経歴用サービスのクライアント（`skill.ts` から移す） |
| `src/libs/microcms/skill.ts`（変更） | `historyClient` を import するだけにする |
| `src/libs/microcms/resume.ts`（新規） | `fetchResume`・`fetchCareerAll` |
| `src/libs/resume/technologies.ts`（新規） | 技術スタックの分割とスキルとの突き合わせ（人間向けと Markdown で共有） |
| `src/libs/markdown/resumeToMarkdown.ts`（新規） | 職務経歴書の Markdown |
| `src/libs/markdown/blogPostToMarkdown.ts`（新規） | 記事の Markdown（turndown） |
| `src/libs/markdown/markdownResponse.ts`（新規） | `.md` の `Response` を作る |
| `src/features/agent-view/`（新規） | `AgentView`・`CopyMarkdownButton`・`ViewSwitcher`・`index.ts`・`styles/` |
| `src/features/resume/`（新規） | `ResumeDocument`（人間向けの本文）・`index.ts`・`styles/` |
| `src/app/(login)/resume/page.tsx`・`agent/page.tsx`・`index.md/route.ts`（新規） | 職務経歴書のルート |
| `src/app/(login)/blog/[postId]/agent/page.tsx`・`index.md/route.ts`（新規） | 記事の agent view と生の Markdown |
| `src/app/(login)/blog/[postId]/page.tsx`（変更） | `ViewSwitcher` を追加 |
| `src/features/header/components/DrawerMenu.tsx`・`src/features/footer/components/GlobalFooter.tsx`（変更） | 「職務経歴書」のリンク |

---

### Task 0: ブランチと API の型の確認

- [ ] **Step 1:** `git switch -c feat/resume-agent-view`（main から）。設計書と本計画を `git add docs/superpowers/` でコミット（`docs: 職務経歴書と agent view の設計と計画を追加`）
- [ ] **Step 2:** API の型を確かめる。ユーザーに、microCMS 管理画面の「API プレビュー」で `careers` が `contents` 配列、`resume` が単一オブジェクトで返ることを確認してもらう（`.env*` は読まない）。違えば停止して報告する

### Task 1: 型・経歴用クライアント・取得関数

**Files:**
- Modify: `src/types/global.d.ts`、`src/libs/microcms/skill.ts`
- Create: `src/libs/microcms/historyClient.ts`、`src/libs/microcms/resume.ts`
- Test: `tests/unit/libs/microcms/resume.test.ts`

**Interfaces:**
- Produces（`global.d.ts` の `declare global` 内。既存の `SkillSet` に合わせる）:
  ```ts
  type CareerInfo = { fieldId: 'infomation'; project?: string; details?: string; url?: string; role?: string; member?: string; technologies?: string; achievements?: string };
  type Career = { id: string; company?: string; period?: string; info?: CareerInfo[] } & MicroCMSDate;
  type Resume = { summary?: string; strengths?: string; selfPr?: string } & MicroCMSDate;
  ```
- Produces: `historyClient`（`historyClient.ts` の名前付き export）、`fetchResume(): Promise<Resume>`、`fetchCareerAll(): Promise<Career[]>`

- [ ] **Step 1: 失敗するテストを書く**（`tests/unit/libs/microcms/blog.test.ts` のモック方法に合わせる）
  - `fetchResume` が `historyClient.getObject({ endpoint: 'resume' })` の結果を返す
  - `fetchCareerAll` が `historyClient.getAllContents({ endpoint: 'careers' })` の結果を返す
  - SDK が 404 のエラーを投げたら、どちらも `notFound()` のエラーを投げる（`tests/unit/helpers/microcms.ts` の `createMicroCMSError({ status: 404 })` と `createNotFoundError()` を使う）
  - SDK が 500 のエラーを投げたら、同じエラーを投げ直す
- [ ] **Step 2:** `npx vitest run tests/unit/libs/microcms/resume.test.ts` → FAIL（モジュールが無い）
- [ ] **Step 3:** `historyClient.ts` に `skill.ts` の環境変数チェックとクライアント生成を移す。`skill.ts` はそれを import する。`resume.ts` に 2 関数を実装（`catch` で `handleMicroCMSError(error)`）
- [ ] **Step 4:** `npx vitest run tests/unit/libs/microcms` → PASS（既存の skill 関連のテストも含む）
- [ ] **Step 5:** コミット `feat: 職務経歴を microCMS から取得する関数を追加`

### Task 2: 技術スタックの突き合わせと職務経歴書の Markdown

**Files:**
- Create: `src/libs/resume/technologies.ts`、`src/libs/markdown/resumeToMarkdown.ts`
- Test: `tests/unit/libs/resume/technologies.test.ts`、`tests/unit/libs/markdown/resumeToMarkdown.test.ts`

**Interfaces:**
- Consumes: `Resume`・`Career`・`SkillSet`（Task 1）
- Produces:
  ```ts
  // technologies.ts
  export const splitTechnologies: (value: string | undefined) => string[];
  export type SkillUsage = { category: string; skills: { name: string; projects: string[] }[] }[];
  export const buildSkillUsage: (skillSets: SkillSet[], careers: Career[]) => SkillUsage;
  // resumeToMarkdown.ts
  export const resumeToMarkdown: (resume: Resume, careers: Career[], skillSets: SkillSet[]) => string;
  ```

- [ ] **Step 1: `technologies` の失敗するテスト**
  - `splitTechnologies('React\nNext.js, TypeScript、Sass')` → `['React', 'Next.js', 'TypeScript', 'Sass']`
  - `splitTechnologies('  \n , ')` → `[]`、`splitTechnologies(undefined)` → `[]`
  - `buildSkillUsage`: スキル `React` に対し、`technologies` が `'react'` のプロジェクト「案件A」と `'React'` の「案件B」→ `projects: ['案件A', '案件B']`（大文字小文字を無視、前後の空白を除く）
  - `NextJS` はスキル `Next.js` と一致しない
  - `hidden: true` のスキルは結果に含まれない。スキルが全部 `hidden` のカテゴリも含まれない
  - `project` が空のプロジェクトは `projects` に入れない
- [ ] **Step 2:** `npx vitest run tests/unit/libs/resume` → FAIL
- [ ] **Step 3:** 実装（区切りは `/[\n,、]/`）
- [ ] **Step 4:** PASS を確認
- [ ] **Step 5: `resumeToMarkdown` の失敗するテスト**（架空のデータで）。出力の形:
  ```md
  # 職務経歴書

  ## 職務要約

  {summary}

  ## 活かせる経験・スキル

  {strengths}

  ## 職務経歴

  ### {company}（{period}）

  #### {project}

  - URL: {url}
  - 役割: {role}

  **詳細**

  {details}

  **メンバー**

  {member}

  **技術スタック**

  - {technology}

  **成果**

  {achievements}

  ## 技術スキル

  ### {category}

  - {name}（{project}、{project}）
  - {name}

  ## 自己PR

  {selfPr}
  ```
  - 上の全項目が入ったデータで、出力が上の形と完全一致する（末尾は改行 1 つ）
  - テキストエリアの改行が保たれる（`'1行目\n2行目'` がそのまま出る）
  - 空の項目は見出しごと出ない: `resume` が全部空・`careers` が `[]`・`skillSets` が `[]` → `'# 職務経歴書\n'`
  - `company` だけ空 → `### （2016 ~ 2018）` ではなく `### 2016 ~ 2018`。`period` だけ空 → `### 会社名`。両方空 → 見出しを出さずに中のプロジェクトを出す
  - `url` が `https://` で始まらないとき（例 `example.com`）も Markdown ではそのまま `- URL: example.com`
- [ ] **Step 6:** FAIL を確認 → 実装 → `npx vitest run tests/unit/libs/markdown` PASS
- [ ] **Step 7:** コミット `feat: 職務経歴書の Markdown を生成する`

### Task 3: 記事の Markdown（turndown）

**Files:**
- Modify: `package.json`（`npm install turndown` と `npm install -D @types/turndown`。install script の警告が出たら `.claude/reference/architecture.md` の allowScripts の節に従う）
- Create: `src/libs/markdown/blogPostToMarkdown.ts`
- Test: `tests/unit/libs/markdown/blogPostToMarkdown.test.ts`

**Interfaces:**
- Produces: `export const blogPostToMarkdown: (post: Blog) => string;`

- [ ] **Step 1: 失敗するテスト**。出力の先頭:
  ```md
  # {title}

  - 公開日: 2026-01-02
  - 更新日: 2026-01-03
  - カテゴリ: {name}、{name}
  - タグ: {name}、{name}
  - URL: {SITE_URL}/blog/{id}/

  ---

  {本文}
  ```
  - 日付は Asia/Tokyo の `YYYY-MM-DD`（`publishedAt: '2026-01-01T16:00:00.000Z'` → `2026-01-02`）。`publishedAt` が無ければ公開日の行を出さない。カテゴリ・タグが空なら行を出さない
  - `<h2 id="a">見出し</h2><p>本文<a href="https://example.com">リンク</a></p>` → `## 見出し` と `[リンク](https://example.com)`
  - `<img src="https://images.microcms-assets.io/x.png" alt="図">` → `![図](https://images.microcms-assets.io/x.png)`
  - `<div data-filename="app.ts"><pre><code>const a = 1;</code></pre></div>` → 次の形（言語は `highlight.js` の `highlightAuto(code).language`、取れなければ空）
    ````md
    `app.ts`

    ```typescript
    const a = 1;
    ```
    ````
  - `data-filename` が無い・空 → ファイル名の行なしのフェンスだけ
  - コードに ```` ``` ```` を含む → フェンスは ```` ```` ```` （中の最長の連続より 1 つ長く）
  - `<pre>` の直下に `<code>` が無い → `pre` のテキストでフェンスを作り、例外を出さない
  - `content` が空文字 → 先頭部分だけ（`---` の後に本文なし）
- [ ] **Step 2:** FAIL を確認
- [ ] **Step 3:** 実装。`TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' })` に、`pre` を処理するルールと、`data-filename` を持つ親 `div` を外すルールを足す。`highlight.js` は `ArticleDetail.tsx` と同じ import。`SITE_URL` は `src/constants/site.ts`
- [ ] **Step 4:** `npx vitest run tests/unit/libs/markdown` PASS
- [ ] **Step 5:** コミット `feat: 記事本文を Markdown に変換する`

### Task 4: agent view の部品

**Files:**
- Create: `src/features/agent-view/components/AgentView.tsx`、`CopyMarkdownButton.tsx`、`ViewSwitcher.tsx`、`src/features/agent-view/index.ts`、`src/features/agent-view/styles/AgentView.module.css`、`ViewSwitcher.module.css`
- Test: `tests/unit/features/agent-view/CopyMarkdownButton.test.tsx`、`AgentView.test.tsx`、`ViewSwitcher.test.tsx`

**Interfaces:**
- Produces:
  ```ts
  AgentView(props: { markdown: string; rawHref: string; humanHref: string }): JSX.Element   // Server Component
  CopyMarkdownButton(props: { markdown: string }): JSX.Element                              // 'use client'
  ViewSwitcher(props: { current: 'human' | 'agent'; humanHref: string; agentHref: string }): JSX.Element
  ```

- [ ] **Step 1: 失敗するテスト**
  - `CopyMarkdownButton`: クリックで `navigator.clipboard.writeText` が `markdown` で呼ばれ、`role="status"` に「コピーしました」。`writeText` が reject → 「コピーできませんでした」。`navigator.clipboard` が `undefined` → 「コピーできませんでした」（例外を投げない）
  - `AgentView`: 「agent view」の表示、`copy markdown` ボタン、`raw .md` のリンク（`href` が `rawHref`）、`view as human` のリンク（`href` が `humanHref`）、`markdown` が `<pre>` の中にそのまま出る（`#` が残る）
  - `ViewSwitcher`: `current='human'` → 「human」はリンクでなく `aria-current="page"`、「agent」は `agentHref` へのリンク。`'agent'` はその逆
- [ ] **Step 2:** FAIL を確認
- [ ] **Step 3:** 実装。見た目は e2e.com の agent view を参考にする（上部に `[ agent view ]`・ボタン 2 つ・右に `[ view as human ]`、本文はモノスペース `var(--font-mono)`、`white-space: pre-wrap`、最大幅は記事本文に合わせる）。状態表示は `aria-live="polite"`
- [ ] **Step 4:** `npx vitest run tests/unit/features/agent-view` PASS
- [ ] **Step 5:** コミット `feat: agent view の表示部品を追加`

### Task 5: 職務経歴書ページ（人間向け）とナビゲーション

**Files:**
- Create: `src/features/resume/components/ResumeDocument.tsx`、`src/features/resume/index.ts`、`src/features/resume/styles/ResumeDocument.module.css`、`src/app/(login)/resume/page.tsx`、`src/styles/pages/resume.module.css`
- Modify: `src/features/header/components/DrawerMenu.tsx`、`src/features/footer/components/GlobalFooter.tsx`
- Test: `tests/unit/features/resume/ResumeDocument.test.tsx`、既存の `tests/unit/features/header`・`footer` のナビゲーションのテスト

**Interfaces:**
- Consumes: `fetchResume`・`fetchCareerAll`（Task 1）、`fetchSkillAll`（既存）、`splitTechnologies`・`buildSkillUsage`（Task 2）、`ViewSwitcher`（Task 4）
- Produces: `ResumeDocument(props: { resume: Resume; careers: Career[]; skillSets: SkillSet[] }): JSX.Element`

- [ ] **Step 1: 失敗するテスト**
  - 全項目ありで、見出し「職務要約」「活かせる経験・スキル」「職務経歴」「技術スキル」「自己PR」が出る。順番は Task 2 の Markdown と同じ
  - 全部空（`resume` 空・`careers` `[]`・`skillSets` `[]`）→ 上の見出しが 1 つも出ず、例外なし
  - `url` が `https://…` → `target="_blank" rel="noreferrer"` のリンク。`example.com` → テキスト
  - 技術スキルの節に「React」と、それを使った「案件A」が出る
  - ヘッダーのドロワーとフッターに `/resume/` への「職務経歴書」のリンクがある（既存のナビゲーションのテストに追加）
- [ ] **Step 2:** FAIL を確認
- [ ] **Step 3:** 実装。`page.tsx` は `revalidate = 3600`、`Promise.all` で 3 つを取得、`metadata` はルートの `metadata` をスプレッドして `title: '職務経歴書'`。本文の上に `<ViewSwitcher current="human" humanHref="/resume/" agentHref="/resume/agent/" />`、見出しは `SectionTitle`（既存）を使う。テキストエリアは `white-space: pre-line`。パンくずと BreadcrumbList の JSON-LD は記事ページと同じ形
- [ ] **Step 4:** `npx vitest run tests/unit/features` PASS
- [ ] **Step 5:** コミット `feat: 職務経歴書ページを追加`

### Task 6: 職務経歴書の agent view と index.md

**Files:**
- Create: `src/app/(login)/resume/agent/page.tsx`、`src/app/(login)/resume/index.md/route.ts`、`src/libs/markdown/markdownResponse.ts`
- Test: `tests/unit/app/resume/index-md.test.ts`

**Interfaces:**
- Consumes: Task 1 の取得関数、`resumeToMarkdown`（Task 2）、`AgentView`（Task 4）
- Produces: `export const markdownResponse: (markdown: string) => Response;`（`Content-Type: text/markdown; charset=utf-8`）

- [ ] **Step 1: 失敗するテスト**: 取得関数をモックし、`GET()` の `Content-Type` が `text/markdown; charset=utf-8`、本文が `resumeToMarkdown(...)` の結果と一致する
- [ ] **Step 2:** FAIL を確認
- [ ] **Step 3:** 実装。Route Handler・ページとも `revalidate = 3600`。取得を `cache()` でくるむ関数はページと Route Handler で共有せず、それぞれのファイルで呼ぶ（別のリクエストのため）。agent ページは `robots: { index: false, follow: false }`、`alternates.canonical: '/resume/'`、`<AgentView markdown={…} rawHref="/resume/index.md" humanHref="/resume/" />`
- [ ] **Step 4:** `npx vitest run tests/unit/app/resume` PASS
- [ ] **Step 5:** `npm run build` が成功し、ビルドログで `/resume`・`/resume/agent`・`/resume/index.md` が静的（ISR）として出ることを確認する。`/resume/index.md` が動的（ƒ）になったら、Next.js のドキュメントで Route Handler の静的化の条件を確かめて直す
- [ ] **Step 6:** コミット `feat: 職務経歴書の agent view と Markdown を追加`

### Task 7: 記事の agent view と index.md

**Files:**
- Create: `src/app/(login)/blog/[postId]/agent/page.tsx`、`src/app/(login)/blog/[postId]/index.md/route.ts`
- Modify: `src/app/(login)/blog/[postId]/page.tsx`（`ArticleDetail` の上に `ViewSwitcher`）
- Test: `tests/unit/app/blog/index-md.test.ts`

**Interfaces:**
- Consumes: `fetchBlogDetail`・`fetchAllBlogId`（既存）、`blogPostToMarkdown`（Task 3）、`markdownResponse`（Task 6）、`AgentView`・`ViewSwitcher`（Task 4）

- [ ] **Step 1: 失敗するテスト**
  - `GET(_, { params: Promise.resolve({ postId: 'abc' }) })` が `text/markdown; charset=utf-8` で `blogPostToMarkdown(post)` を返す
  - `fetchBlogDetail` が `notFound()` のエラーを投げたら、そのまま投げる（握りつぶさない。Next.js が 404 にする）
- [ ] **Step 2:** FAIL を確認
- [ ] **Step 3:** 実装。agent ページと Route Handler に `generateStaticParams`（記事詳細と同じく `fetchAllBlogId('blog')`）と `revalidate = 3600`。agent ページは `robots` を noindex、canonical は `/blog/{id}/`、`rawHref` は `/blog/{id}/index.md`、`humanHref` は `/blog/{id}/`。記事ページの `ViewSwitcher` は `agentHref` が `/blog/{id}/agent/`。プレビュー（`/blog/[postId]/preview/`）には何も足さない
- [ ] **Step 4:** `npx vitest run tests/unit/app/blog` PASS
- [ ] **Step 5:** `npm run build` で `/blog/[postId]/agent` と `/blog/[postId]/index.md` が記事の数だけ生成されることを確認
- [ ] **Step 6:** コミット `feat: 記事の agent view と Markdown を追加`

### Task 8: e2e とドキュメント

**Files:**
- Create: `tests/e2e/resume/page.spec.ts`、`tests/e2e/blog/agent-view.spec.ts`、`tests/e2e/guest/agent-view-auth.spec.ts`
- Modify: `.claude/reference/architecture.md`、`README.md`（ページ一覧があれば）

- [ ] **Step 1: e2e を書く**（microCMS の実データを使う。既存の `tests/e2e/blog/post.spec.ts` と同じく、記事 ID は一覧から取る）
  - `/resume/`: 見出し「職務経歴書」があり、「agent」のリンクで `/resume/agent/` へ移動し、`view as human` で戻る
  - `/resume/index.md` を `page.request.get` → 200、`content-type` が `text/markdown` を含み、本文が `# 職務経歴書` で始まる。**リダイレクトされない**（`trailingSlash` で `index.md/` にならない）こと
  - `copy markdown`: `context.grantPermissions(['clipboard-read', 'clipboard-write'])` の上でクリック → 「コピーしました」が出て、クリップボードの中身が `# 職務経歴書` で始まる
  - 記事: 1 件目の記事ページ → 「agent」→ `/blog/{id}/agent/`、`<pre>` の先頭が `# {タイトル}`。`/blog/{id}/index.md` が 200 で `text/markdown`
  - 存在しない `/blog/__no_such_post__/agent/` と `/blog/__no_such_post__/index.md` → 404
  - guest（未ログイン）: `/resume/`・`/resume/agent/`・`/resume/index.md`・`/blog/{任意}/index.md` が `/auth` へリダイレクトされる（`tests/e2e/guest/proxy-matcher.spec.ts` の書き方に合わせる）
- [ ] **Step 2:** `npm run e2e` → 全部 PASS
- [ ] **Step 3:** `architecture.md` に節「職務経歴書と agent view」を追加（ルート一覧、経歴用サービスの `careers`・`resume`、`technologies` の区切りと突き合わせのルール、Markdown を同じ関数から作る理由、`index.md` の Route Handler の静的化）。フィーチャー構成の表に `agent-view/`・`resume/` を追加
- [ ] **Step 4:** `/pre-push` を実行（check → build → test → e2e → レビュー）。push・PR 作成はユーザーの指示を待つ
- [ ] **Step 5:** コミット `docs: 職務経歴書と agent view の説明を追加`（テストは `test:` で別コミットにしてよい）
