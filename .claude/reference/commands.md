# コマンド

```bash
npm run dev          # 開発サーバー起動 (ポート3000)
npm run dev:safe     # 開発サーバー起動（メール・Claude API・GA のキーを空にする。Claude や MCP で画面を操作するときはこちらを使う）
npm run build        # 本番ビルド
npm run lint         # Biome lint チェック (src/)
npm run lint:fix     # Biome lint 自動修正 (src/)
npm run format       # Biome フォーマット自動修正 (src/)
npm run check        # Biome lint + format チェック (src/)
npm run doctor       # react-doctor（React の問題の検査。版は package.json で固定）
npm run knip         # 使っていないファイル・export・依存の検査（約1秒）
npm run test         # Vitest ユニットテスト（ウォッチモード）
npm run coverage     # Vitest ユニットテスト + カバレッジ（1回実行。目安を下回ると終了コードが 1 になる。詳しくは coverage/index.html）
npm run e2e          # Playwright e2e テスト（毎回本番ビルドしてポート 3100 で起動。1〜2分かかる）
npm run e2e:report   # Playwright HTML レポートを開く
npm run e2e:codegen  # e2e テストをインタラクティブに生成（起動中の開発サーバー localhost:3000 に対して記録する）
npm run lighthouse   # 主なページの Lighthouse スコアを表で出す（合格ラインを下回ると失敗する。e2e と同じく本番ビルドしてポート 3100 で起動。約1分かかる）
```

単一のユニットテストファイルを実行：

```bash
npx vitest run tests/unit/path/to/file.test.tsx
```

単一の e2e テストファイルを実行：

```bash
npx playwright test tests/e2e/path/to/file.spec.ts
```
