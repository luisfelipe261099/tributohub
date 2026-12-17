import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  experimental: { serverActions: { bodySizeLimit: '3mb' } },
  images: { unoptimized: true },
};
export default nextConfig;
