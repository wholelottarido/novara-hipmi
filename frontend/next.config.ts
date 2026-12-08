import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// `||` (not `??`): an empty value (seen on EasyPanel/Railpack builds) must not produce a self-referencing
// "/api/:path*" rewrite that 404s every API call.
const backendUrl = process.env.BACKEND_INTERNAL_URL?.trim() || "http://localhost:4000";
// Client Review Mode (see src/lib/preview.ts): no backend proxy, never indexed.
const previewMode = process.env.NEXT_PUBLIC_PREVIEW_MODE === "true";

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
  rewrites: () =>
    Promise.resolve(previewMode ? [] : [{ source: "/api/:path*", destination: `${backendUrl}/api/:path*` }]),
  headers: () =>
    Promise.resolve(
      previewMode ? [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }] }] : []
    )
};

// Rewrites/headers and NEXT_PUBLIC_* values are frozen at build time, so only the build log is
// authoritative for the mode (`next start` re-reading this file must not print a misleading value).
export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) {
    console.log(`[next.config] Client Review Mode: ${previewMode ? "ON" : "OFF"} (baked into this build)`);
  }
  return nextConfig;
}
