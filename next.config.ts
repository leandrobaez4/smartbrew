import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: "/",
        has: [{ type: "host", value: "flow\\.smartbrew\\.tech" }],
        destination: "/portal/instagram",
        permanent: false,
      },
      {
        source: "/admin/:path*",
        has: [{ type: "host", value: "flow\\.smartbrew\\.tech" }],
        destination: "https://www.smartbrew.tech/admin/:path*",
        permanent: false,
      },
    ];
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
