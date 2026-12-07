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
  },
})
