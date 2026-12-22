import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/admin/:path*",
        has: [{ type: "host", value: "flow\\.smartbrew\\.tech" }],
        destination: "https://www.smartbrew.tech/admin/:path*",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        {
          source: "/",
          has: [{ type: "host", value: "flow\\.smartbrew\\.tech" }],
          destination: "/flow",
        },
      ],
    };
  },
  serverExternalPackages: [
    "cheerio",
    "puppeteer-extra",
    "puppeteer-extra-plugin-stealth",
    "sharp",
  ],
  experimental: {
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;
