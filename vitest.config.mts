import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// 本番（Vercel）と同じ UTC で動かす。日本時間のマシンでは、環境のタイムゾーンに依存する日付の整形に戻っても
// テストが通ってしまうため（#113）。テストのワーカーはこの環境変数を引き継ぐ
process.env.TZ = 'UTC'

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'jsdom',
    setupFiles: ['tests/unit/setup.ts'],
    coverage: {
      // テストから読まれないファイルも 0% として数える（指定しないと、読まれたファイルだけになる）
      include: ['src/**/*.{ts,tsx}'],
      reporter: ['text', 'html'],
      // 全体の目安（%）。下回ると npm run coverage の終了コードが 1 になるが、push とマージは止めない。フロントエンドでよく使われる
      // 80（branches は 70〜75）に合わせ、functions だけは実測が 80 に届かないため 75 にしている
      thresholds: { statements: 80, branches: 75, functions: 75, lines: 80 },
    },
  },
})
