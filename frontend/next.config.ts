import type { NextConfig } from "next";
import path from "node:path";

// Scripts and styles stay inline-friendly because Next.js writes both into the
// page; everything else may only come from this site. Same-origin framing is
// needed for the document preview.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    agentUpgrade: "security",
    // A full batch: 10 files of 15 MB. The default cuts uploads off at 10 MB.
    proxyClientMaxBodySize: "160mb",
  },
  turbopack: {
    root: path.join(__dirname, "."),
  },
  allowedDevOrigins: ["127.0.0.1"],
  // Emits .next/standalone only for the container image; keeping the default
  // locally means `next start` keeps working.
  output: process.env.NEXT_OUTPUT_STANDALONE === "1" ? "standalone" : undefined,
  async headers() {
    return [
      {
        // The API sets its own.
        source: "/((?!api/).*)",
        headers: [
          { key: "Content-Security-Policy", value: contentSecurityPolicy },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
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
