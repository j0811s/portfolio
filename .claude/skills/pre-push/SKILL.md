---
name: pre-push
description: git push前に品質ゲート（check → knip → test → e2e またはビルド → コードレビュー）を一括実行し、全てパスしたことを確かめる。push と PR の作成の前に必ず通す。
---

# Pre-Push Quality Gate

## 概要

git push / PR 作成の前に、品質チェックとコードレビューを一括実行する。
編集中の自動チェックは PostToolUse フック（編集ファイルのみ）に任せ、
`src/` 全体の品質確認とコードレビューは本スキルに集約されている。

## 実行手順

### 1. ステージング状態の確認

```bash
git status
git add -A
git status
```

変更ファイルを確認し、意図しないファイルが含まれていないかチェックする。

### 2. Biome チェック

```bash
npm run check
```

エラーがあれば `/biome-autofix` を実行する。
修正不可能なエラーがある場合はここで停止してユーザーに報告する。

続けて、使っていないファイル・`export`・依存が無いことを確かめる：

```bash
npm run knip
```

指摘は `.claude/reference/architecture.md` の「knip」の節に従って 0 件にする。

### 3. テストとビルド

ユニットテストは毎回、カバレッジ付きで実行する（テストの失敗は必ず直す。カバレッジは参考で、通過は必須にしない）：

```bash
npm run coverage
```

カバレッジが目安（`vitest.config.mts` の `thresholds`）を下回ると、テストがすべて通っていてもコマンドは終了コード 1 になる。出力の `Coverage for … does not meet` だけが理由なら、止まらずに次へ進み、下回った指標と値を結果の表に書く。変更したコードに確かめていない振る舞いがあればテストを足すが、数字を上げるためだけのテストや除外は足さない。

`src/` または `tests/e2e/` に変更がある場合は e2e を実行する。e2e は毎回本番ビルドしてから始まるため、ビルドの確認も兼ねる（`npm run build` は別に実行しない）：

```bash
npm run e2e
```

e2e を実行しない場合（設定ファイル・ドキュメントだけの変更など）は、ビルドだけを確かめる：

```bash
npm run build
```

失敗したら（カバレッジだけが下回った場合を除く）原因を調べて直し、このステップをやり直す。

### 4. コードレビュー

1. `git diff HEAD` で変更内容を確認する（未コミット変更が無い場合は `git diff main...HEAD`）
2. `.tsx` / `.jsx` の変更がある場合は `npm run doctor` を実行し、指摘が 0 件になるまで修正する。誤検知・意図的なものは、`.claude/reference/architecture.md` の「react-doctor」の節に従って理由付きで抑制する
3. `code-reviewer` エージェントを起動する（常時）
4. 変更内容に応じて追加エージェントを起動する：

   | 変更内容 | エージェント |
   |---------|-------------|
   | catch ブロック・エラーハンドリング | `pr-review-toolkit:silent-failure-hunter` |
   | 型定義の追加・変更 | `pr-review-toolkit:type-design-analyzer` |
   | テストの追加・変更 | `pr-review-toolkit:pr-test-analyzer` |
   | 認証・API・フォーム変更 | `security-reviewer` |

### 5. 結果サマリーの報告

全ステップの結果を表にまとめて報告する：

| ステップ | 結果 |
|---------|------|
| Biome check | ✅ / ❌ |
| knip | ✅ / ❌ |
| Unit test | ✅ / ❌ |
| カバレッジ（参考） | statements / branches / functions / lines の値。目安を下回ったものに印 |
| E2E test（ビルドを含む） | ✅ / ❌ / スキップ |
| Build（e2e をスキップしたとき） | ✅ / ❌ / — |
| レビュー | Must 指摘 n 件 / 問題なし |
| コメントの見直し | ユーザーが `/pstack:no-comments` を実行する |

エージェントへの指示の 1 行目は、SessionStart フックが出す `worker.md` の行にする。指摘は 1 件ずつ内容で判断し、Must（要修正）は直してから該当するステップをやり直す。

コメントの見直し（pstack の `no-comments`）は、pstack がユーザーの実行だけを許す設定（`disable-model-invocation`）にしているため、Claude は起動せず、スキルのファイルを読んで同じ手順を再現することも、中の `comment-sicko` を直接起動することもしない。止まらずに進め、表の行でユーザーに実行を促す。ユーザーが実行して直すものがあれば、そのブランチにコミットを足して push する。

## 注意事項

- `git commit` と `git push` はこのスキルでは実行しない。呼び出し元（`/ship-issue` や poteto-mode の Opening a PR）が行う。
- ビルドキャッシュが原因の誤検知を避けるため、`npm run build` の前に `.next/` の削除は行わない（必要ならユーザーが指示する）。
