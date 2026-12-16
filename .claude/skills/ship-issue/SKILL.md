---
name: ship-issue
description: GitHub Issue の実装から PR 作成・CI 通過までを扱い、マージは人間に委ねる。Issue を起点に実装を始めるとき、または Issue 対応中のブランチ・PR の続き（実装・CI 待ち）を再開するときに使う。引数に Issue 番号を取る（例: /ship-issue 12）。
argument-hint: "[issue-number]"
---

# Ship Issue

Issue 1 件を、PR が CI を通るところまで進める。進め方は poteto-mode と `.claude/reference/workflow.md` に従う。GitHub の操作は `gh` で行う。

```
Ship Issue #<N>:
- [ ] 0. Issue の特定と再開
- [ ] 1. ブランチ作成
- [ ] 2. 実装（poteto-mode のプレイブック）
- [ ] 3. /pre-push
- [ ] 4. コミット・push・PR 作成
- [ ] 5. CI が通るまで見て終了
```

## 0. Issue の特定と再開

引数が無ければ `gh issue list --state open` を出し、どれに着手するか聞く。進み具合を調べ、該当するフェーズから再開する。

```bash
git branch --list "*/<N>-*"
gh pr list --state all --search "<N> in:body" --json number,state,headRefName
```

| 状態 | 再開するフェーズ |
| --- | --- |
| ブランチも PR も無い | 1 |
| ブランチはあり、PR は無い | 2 |
| PR が open | 5 |
| PR が merged | 対応済みと報告して終わる |

## 1. ブランチ作成

main を最新にし、マージ済みのローカルブランチを片付けてから作る。`-D` は使わない（未マージの作業を消しうる）。

```bash
git switch main && git pull --ff-only
git fetch --prune
for b in $(git branch --merged main --format='%(refname:short)' | grep -v '^main$'); do git branch -d "$b"; done
git switch -c <type>/<N>-<slug>   # 例: feat/12-blog-rss, fix/15-toc-anchor
```

`<type>` はラベルで決める（`bug` → `fix`、`enhancement` → `feat`、`documentation` → `docs`、その他 → `chore`）。別の worktree で使われているブランチは `git branch -d` が拒否するので、そのまま残す。

## 2. 実装

`gh issue view <N> --json title,body,labels,comments` で要件と受け入れ条件を読む。Issue が要件なので、方針の承認は求めない。内容に合う poteto-mode のプレイブックで進める（`bug` は Bug fix、`enhancement` は Feature。ほかは内容で選び、合うものが無ければ figure-it-out）。プレイブックの最後の Opening a PR は、フェーズ 4 で行う。

## 3. /pre-push

`/pre-push` を実行する。Must の指摘が残る限り、次へ進まない。

## 4. コミット・push・PR 作成

コミットの型は `.claude/reference/workflow.md` の「コミットの型とリリース」に合わせる。PR は poteto-mode の Opening a PR の形で作り、本文の最後に `Closes #<N>` を書く。

```bash
git push -u origin <branch>
gh pr create --base main --title "<type>(<scope>): <subject>" --body-file <本文のファイル>
```

## 5. CI が通るまで見て終了

poteto-mode の Babysit を `drive` で回し、CI が通ったら止まる。失敗したら `gh run view <run-id> --log-failed` で原因を調べ、フェーズ 2 に戻って直す。マージは人間が行うので、マージの報告は待たない。

最後に次を報告する。

- PR の URL と CI の結果
- レビューで見てほしい点（設計の判断・影響範囲・目で確かめる画面）
- マージ後に作られる見込みのバージョン（前回のタグ以降のコミットの型から）
