import { defineConfig } from '@playwright/test';
import baseConfig from './playwright.config';

// defineConfig(baseConfig, …) では projects が足し合わされて e2e も流れるため、展開して置き換える
export default defineConfig({
  ...baseConfig,
  // Playwright が実行のたびに空にする。e2e の結果（test-results）を消さないよう分ける
  outputDir: 'lighthouse-report',
  reporter: 'list',
  // 同時に計測すると CPU を取り合い、スコアが下がる
  workers: 1,
  // トレースとスクリーンショットの記録は計測に影響する
  use: { ...baseConfig.use, trace: 'off', screenshot: 'off' },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'lighthouse',
      testDir: 'tests/lighthouse',
      dependencies: ['setup'],
      timeout: 3 * 60 * 1000,
    },
  ],
});
