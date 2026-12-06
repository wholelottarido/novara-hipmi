import type { NextConfig } from "next";

const backendUrl = process.env.BACKEND_INTERNAL_URL ?? "http://localhost:4000";
// Client Review Mode (see src/lib/preview.ts): no backend proxy, never indexed.
const previewMode = process.env.NEXT_PUBLIC_PREVIEW_MODE === "true";

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  async rewrites() {
    if (previewMode) return [];
    return [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }];
  },
  async headers() {
    if (!previewMode) return [];
    return [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }] }];
  }
};

export default nextConfig;
