import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  devIndicators: false,
  allowedDevOrigins: process.env.NGROK_DOMAIN ? [process.env.NGROK_DOMAIN] : [],
  images: {
    qualities: [75, 85],
    localPatterns: [
      { pathname: "/assets/**", search: "" },
      { pathname: "/covers/*.jpg" },
    ],
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${process.env.NODE_API_URL ?? "http://127.0.0.1:3001"}/api/:path*`,
      },
    ];
  },
};
export default config;
