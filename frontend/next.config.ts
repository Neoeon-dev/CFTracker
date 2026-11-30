import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Lets other devices on the LAN load the dev server.
  allowedDevOrigins: ['172.21.130.193'],
}

export default nextConfig
