import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
  },
  turbopack: {
    root: path.join(__dirname, "."),
  },
  allowedDevOrigins: ["127.0.0.1"],
  // Emits .next/standalone only for the container image; keeping the default
  // locally means `next start` keeps working.
  output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined,
  async rewrites() {
    // On Vercel the backend lives on another host, e.g. https://api.example.com.
    // Proxying keeps the session cookies on the site's own domain.
    const configured = process.env.DOCUNEXA_API_PROXY_URL || process.env.DOCUNEXA_API_URL;
    if (!configured && process.env.VERCEL === "1") return [];

    const target = (configured || "http://127.0.0.1:8080").replace(/\/+$/, "");
    return [
      {
        source: "/api/:path*",
        destination: `${target}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
