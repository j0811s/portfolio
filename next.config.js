/** @type {import('next').NextConfig} */

const nextConfig = {
  trailingSlash: true,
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
