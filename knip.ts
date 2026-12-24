import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  // auth.setup.ts は playwright.config.ts の testMatch から、sw.js はブラウザが URL で読み込み、どちらも import されない
  entry: ['tests/e2e/auth.setup.ts', 'public/sw.js'],
  compilers: {
    // knip は CSS を読まないため、@import を import 文にして渡す（layer() などの条件は JavaScript として読めないので除く）
    css: (text: string) =>
      [...text.matchAll(/@import\s+(["'][^"']+["'])/g)]
        .map(([, path]) => `import ${path};`)
        .join('\n'),
  },
  treatConfigHintsAsErrors: true,
};

export default config;
