# 作業の進め方

## poteto-mode とこのリポジトリの決まり

すべてのタスクは poteto-mode（pstack プラグイン）で進める。`/pstack:poteto-mode` を打たなくてよい。SessionStart フック（`.claude/hooks/poteto-mode.sh`）が、セッションの開始・再開・`/clear`・要約のたびに、poteto-mode の `SKILL.md` と Claude Code 用の対応表を読むよう指示する。pstack が入っていない環境では、この節の表と下の節だけで進める。

poteto-mode の手順のうち、次のものはこのリポジトリの手順に置き換える。表に無いものは poteto-mode のとおりに進める。

| poteto-mode | このリポジトリ |
| --- | --- |
| Prove It Works・push 前の確認 | `/pre-push`。push の前に必ず通す（カバレッジもここで測る。参考にするだけで、通過は必須にしない） |
| trunk から worktree を作って作業する | 使わない。手元の作業ツリーで main からブランチを切る（e2e が手元の `.env.local` を読むため） |
| コミット前の `/deslop`（cursor-team-kit） | 入っていないので飛ばし、返答に `Skipped in Claude Code: /deslop. cursor-team-kit が入っていない。` と書く |
| no-comments（コメントの見直し） | pstack がユーザーの実行だけを許すため、Claude は起動も再現もしない。`/pre-push` の結果の表で `/pstack:no-comments` の実行を促し、push・PR の作成は止めない。JSDoc を足す手順は持たない |
| `control-ui` で画面を動かして確かめる | Playwright の e2e、または `/share-claude:playwright-cli`。開発サーバーは `npm run dev:safe` で起動する（`npm run dev` は手元の本物のキーでメールや Claude API を呼びうる） |
| Opening a PR | poteto-mode の形のまま（タイトルは `type(scope): subject`、本文は `Why` から `Verification` まで）。Issue があれば本文の最後に `Closes #N` を書き、末尾に Claude Code の署名を付ける |
| Babysit | `drive` で CI が通るまで見て止まる。状態は `gh pr checks <PR> --watch` で見る（poteto-mode の watcher は `bun` が要り、ここでは動かない）。コンフリクトは止まらずに `git merge origin/main` で解いて push する |
| Shipping（マージ） | 使わない。マージは人間が GitHub 上で行い、Claude は `gh pr merge` を実行しない |

止まって確認を求めるのは、poteto-mode の Autonomy のとおり、取り消せない操作のときだけにする。push・PR の作成は止まらずに進め、結果を報告する。例外として、何に取り組むかは人間が決める。`/propose-issues` の候補選びと、引数の無い `/ship-issue` の Issue 選びだけは聞く。

## コミットの型とリリース

マージ後に `.github/workflows/release.yml` がコミットの型から GitHub Release を作るので、型は変更内容に正確に合わせる。subject は日本語で書く。scope は付けても付けなくてもよい（`scripts/next-version.sh` はどちらも読む）。

| 型 | 用途 | リリース |
| --- | --- | --- |
| `feat` | 新機能 | minor |
| `fix` | バグ修正 | patch |
| `docs` | ドキュメントだけの変更 | なし |
| `style` | フォーマットの修正 | なし |
| `refactor` | リファクタリング | なし |
| `test` | テストの追加・修正 | なし |
| `chore`・`ci` | ビルド・設定・ツール・CI の変更 | なし |

破壊的変更は `feat!:` のように `!` を付けるか、本文に `BREAKING CHANGE:` を書く（major）。main へ直接 push しない（ルールセットで禁止）。main に追従するときは `git merge origin/main` を使い、rebase して force push しない。

## 編集中

- `src/` のファイルを編集すると、PostToolUse フックがそのファイルだけを `npx biome check` で調べる。エラーが残れば `/biome-autofix` を実行する。
- 機能を追加・変更したら、`.claude/reference/` と `README.md` を合わせて更新する。

## Issue 起点の開発

1. `/propose-issues` で根拠付きの Issue 候補を出し、選ばれたものだけ Issue にする。
2. `/ship-issue <番号>` で、Issue を PR にして CI が通るところまで進める。
3. 人間が GitHub 上でマージする。Issue は PR 本文の `Closes #N` で閉じ、Release は `release.yml` が作る。
4. マージ後の確認はしない。マージ済みのローカルブランチは、次の `/ship-issue` でブランチを作るときに片付ける。
