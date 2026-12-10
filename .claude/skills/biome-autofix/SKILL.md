---
name: biome-autofix
description: Biome の自動修正（フォーマット・安全な lint 修正・import の並び替え）を src/ 全体に一括適用し、手動対応が必要な残存エラーのみ報告する。npm run check や編集時の Biome フックでエラーが残ったときに使う。
---

# Biome Autofix

1. 自動修正を適用する。`npm run format` と `npm run lint:fix` では import の並び替え（`biome.json` の `assist`）が直らないため、`check --write` を使う：

   ```bash
   npx biome check --write src
   ```

2. 残りを確認する：

   ```bash
   npm run check
   ```

3. 結果を報告する：
   - 自動修正したファイル（`git diff --stat`）
   - 残存エラーの一覧（ファイル・行番号・ルール名）と、それぞれの修正方針

`--unsafe`（意味が変わりうる修正）は使わない。必要なら該当箇所を手で直す。
