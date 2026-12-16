#!/usr/bin/env bash
# SKILL.md は 1 万文字を超え、フックの出力の上限（1 万文字）に入らないため、本文ではなく読む指示を出す。
set -euo pipefail

root=$(node -e '
const j = require(process.env.HOME + "/.claude/plugins/installed_plugins.json");
const key = Object.keys(j.plugins ?? {}).find((k) => k.startsWith("pstack@"));
process.stdout.write(key ? j.plugins[key][0].installPath : "");
' 2>/dev/null || true)

if [ -z "$root" ] || [ ! -f "$root/skills/poteto-mode/SKILL.md" ]; then
	echo "pstack（poteto-mode）が見つからない。.claude/reference/workflow.md の決まりだけで進め、最初の返答で pstack が入っていないことをユーザーに伝える。"
	exit 0
fi

cat <<EOF
このリポジトリのタスクは poteto-mode で進める。最初の作業の前に、次の 2 つを Read して従う。
- $root/skills/poteto-mode/SKILL.md
- $root/docs/harness/claude-code.md
このリポジトリでの置き換えと優先順位は .claude/reference/workflow.md にある（CLAUDE.md が読み込む）。
サブエージェントへの指示の 1 行目: Read $root/skills/poteto-mode/worker.md before anything else.
EOF
