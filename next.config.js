/** @type {import('next').NextConfig} */

const nextConfig = {
  trailingSlash: true,
  experimental: {
    // ビルドで同時に生成するページ数（ワーカーごと。既定は 8）。microCMS の GET のレート制限（サービス全体で 1 秒あたり 60 回）を
    // 超えないよう抑える（#122）。実験的な設定。ワーカー数は基本的に CPU 数 − 1 で決まるため、同じ値でもマシンによって全体の同時数は変わる
    staticGenerationMaxConcurrency: 1,
  },
  serverExternalPackages: ['just-bash', '@wterm/just-bash'],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.microcms-assets.io",
      },
    ],
  },
};

export default nextConfig;
