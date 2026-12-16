---
name: wrap-up
description: セッション終了時に、docs/sessions/ にセッションサマリーを書く。コミットはしない。
disable-model-invocation: true
---

# Wrap-Up

セッション終了時のドキュメント整備を行う。コミット・push はしない（Issue 起点の開発では `/ship-issue` がコミットと PR 作成を扱う）。
doc-curator サブエージェントが使える場合は、Step 2 をそちらに任せる。

## Step 1: 変更の把握

```bash
git status
git diff HEAD
git log --oneline -10
```

このセッションでの変更（未コミットの変更と、このセッションで作ったコミット）を把握する。

## Step 2: セッションサマリーの生成

`docs/sessions/YYYY-MM-DD.md`（今日の日付）に書く。既にあれば末尾に追記する。

```markdown
# Session YYYY-MM-DD

## 実施内容

- （変更の概要を箇条書き）

## コミット

| ハッシュ | メッセージ |
| -------- | ---------- |
| abc1234  | feat: ...  |

## 残課題

- （未解決・次回に持ち越す事項。`/propose-issues sessions` が拾う）

## 備考

- （判断の背景・注意点など）
```

コミットが無ければ「コミット」の節は省く。
