import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ['@libsql/client'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
