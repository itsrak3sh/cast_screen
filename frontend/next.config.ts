import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  allowedDevOrigins: ['192.168.*.*', '192.168.1.*', 'localhost:3000'],
  async rewrites() {
    return [
      {
        source: '/api/token',
        destination: 'http://localhost:4000/api/token',
      },
    ];
  },
};

export default nextConfig;
