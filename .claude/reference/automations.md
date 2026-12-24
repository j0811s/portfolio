# Claude Code 自動化

## Hooks（`.claude/settings.json`）

| 種別 | トリガー | 動作 |
|------|----------|------|
| PreToolUse | Edit / Write で `.env` を含むパスを検出 | 書き込みをブロック |
| PostToolUse | Edit / Write で `src/` 配下のファイルを編集後 | 編集ファイルのみ `npx biome check` を自動実行（末尾20行を表示） |
| SessionStart | セッションの開始・再開・`/clear`・要約のたび | `.claude/hooks/poteto-mode.sh` が、pstack の poteto-mode と Claude Code 用の対応表を読むよう指示する（「作業の進め方」参照） |

## スキル（`.claude/skills/`）

`.claude/` 配下と CLAUDE.md はこのリポジトリで管理する。共通スキル（playwright-cli / review-skill）と `.env` 書き込みブロックの hook は share-claude プラグイン（`share-claude@share-claude`）から提供される。poteto-mode は pstack プラグイン（`pstack@cursor-plugins`）から提供される。どちらも `.claude/settings.json` の `extraKnownMarketplaces` と `enabledPlugins` に書いてあり、このリポジトリを開いたセッションで入る。

| スキル | 提供元 | 用途 |
|--------|--------|------|
| `/pre-push` | `.claude/skills/` | push・PR 作成前の品質ゲート（check → knip → test（カバレッジは参考） → e2e またはビルド → コードレビュー） |
| `/wrap-up` | `.claude/skills/` | セッション終了時に `docs/sessions/` にセッションサマリーを書く（コミットはしない。`/wrap-up` と打ったときだけ動く） |
| `/biome-autofix` | `.claude/skills/` | `biome check --write src` で自動修正（import の並び替えを含む）を一括適用し、残りを報告 |
| `/verify-auth-boundary` | `.claude/skills/` | 未ログインで届くパスが公開すると決めたものだけであることを、すべてのパスについて検証する。matcher・ルート・Next.js の版を変えたときに使う |
| `/ship-issue <番号>` | `.claude/skills/` | Issue から PR 作成・CI 通過まで進め、マージは人間に委ねて終了する（「作業の進め方」参照） |
| `/propose-issues` | `.claude/skills/` | 根拠付きの Issue 候補を提示し、選んだものを作成 |
| `/share-claude:review-skill <スキル名>` | share-claude プラグイン | スキル（SKILL.md）を Claude Code 公式ドキュメントに照らしてレビューし、修正候補を提示 |
| `/share-claude:playwright-cli` | share-claude プラグイン | ブラウザ操作・Playwright テストの作成 |

## サブエージェント（`.claude/agents/`）

| エージェント | 用途 |
|-------------|------|
| `doc-curator` | セッションサマリーの生成（`/wrap-up` から利用） |
| `security-reviewer` | NextAuth・Hono API・フォームの認証/認可/XSS をレビュー |
| `code-reviewer` | 型安全性・React/Next.js 規約・CSS Modules・パフォーマンス・アクセシビリティをレビュー |

## pr-review-toolkit エージェント（プラグイン）

`/pre-push` のステップ 4（コードレビュー）が、変更内容に応じて起動する。`code-reviewer` と `security-reviewer` はプロジェクト固有のため上記を優先する。コメントの見直しは、ユーザーが `/pstack:no-comments` で行う（pstack がユーザーの実行だけを許すため。`/pre-push` の結果の表で促す）。

| エージェント | 使うタイミング |
|-------------|--------------|
| `pr-review-toolkit:silent-failure-hunter` | catch ブロック・エラーハンドリング変更後 |
| `pr-review-toolkit:type-design-analyzer` | 型定義の追加・変更後 |
| `pr-review-toolkit:pr-test-analyzer` | テスト追加・変更後、またはテストカバレッジ確認時 |

## CI（GitHub Actions）

`.github/workflows/check.yml` が PR と `main` への push（`src/`・`tests/`・依存や設定ファイルの変更時のみ）で `npm run check`・`npm run knip`・`npm run test` を実行する。カバレッジは CI では測らない。push の前に `/pre-push` が `npm run coverage` で測って参考にし、目安を下回っても push は止めない。

`.github/workflows/e2e.yml` が Playwright の e2e を流す。PR（`src/`・`tests/e2e/`・`public/`・依存や設定ファイルの変更時のみ）では `guest` と `Desktop Chrome`（その依存の `setup`）だけを、手動実行（`workflow_dispatch`）ではすべてのプロジェクトを流す。定期実行はしない（すべてのプロジェクトは push の前に `/pre-push` が手元で流すため）。ビルドで microCMS から取得するため、リポジトリの Secrets に `MICROCMS_SERVICE_DOMAIN`・`MICROCMS_API_KEY`・`MICROCMS_HISTORY_SERVICE_DOMAIN`・`MICROCMS_HISTORY_API_KEY` が要る（API キーは GET だけを許した CI 専用のものにする）。ログインの `AUTH_USERNAME`・`AUTH_PASSWORD` と NextAuth の鍵 `AUTH_SECRET`（本番と同じ名前）は、ジョブの中で実行ごとにでたらめな値を作る（e2e のサーバーはジョブの中で起動し、照合する側も入力する側も同じ環境変数を読むため。本番の値を GitHub に置かない）。Resend・GA・GTM は `playwright.config.ts` が空にする。レポート・トレース・スクリーンショットは artifact に上げず、CI ではトレースとスクリーンショットも取らない（公開リポジトリの artifact は誰でも取得でき、トレースにはログインのパスワードとセッションの Cookie が、画面にはログインが必要なページの中身が入るため）。失敗は github レポーターの注釈とログで追い、詳しくは手元で再現する。CI では `forbidOnly` で `test.only` の取り残しを失敗にする。本物の microCMS に依存し、不安定なテストを洗い出している途中のため、今は必須のチェックにしていない（`/pre-push` の e2e は引き続き必須）。

`main` はリポジトリルールセットで保護されている：PR 経由の変更のみ（直接 push・force push・削除は禁止）、CI の `check` ジョブ通過が必須、approve は不要。マージは人間が GitHub 上で行う（`/ship-issue` は PR 作成・CI 通過までで停止する）。

`.github/workflows/release.yml` が `main` への push（PR マージ）で `scripts/next-version.sh` を実行し、前回の `v*` タグ以降のコミットの型から次のバージョンを決めて GitHub Release（タグ・自動生成リリースノート）を作成する。`!:` / `BREAKING CHANGE` → major、`feat` → minor、`fix` → patch、それ以外のみならリリースしない。`package.json` の `version` は更新しない（バージョンはタグで管理）。

`release.yml` は push 時のコミットではなく、実行時点の `main` の最新コミットを checkout して判定・タグ付けする。GitHub Actions の障害で古い実行が遅れて動き出しても、手動実行と重なっても、リリース済みの範囲は何もせず、重複・バージョンの逆転は起きない（`concurrency` で直列化）。

GitHub Actions の障害で `release.yml` が長時間 `queued` のまま進まない・失敗した場合は、githubstatus.com で障害の解消を確認してから `gh workflow run release.yml`（`workflow_dispatch`、main のみ実行）で再実行する。再実行しなくても、次のマージ時の実行で取りこぼした分もまとめてリリースされる。

## MCP サーバー

| サーバー | 用途 |
|---------|------|
| `context7` | Next.js・Hono・MicroCMS SDK 等の最新ドキュメントを会話中に参照（`use context7` と指示） |
| `next-devtools` | 起動中の `next dev` からエラー・ルート・ビルドの状態を読む（`.mcp.json`。`npx -y next-devtools-mcp@latest` で毎回最新版を取得して起動する） |
