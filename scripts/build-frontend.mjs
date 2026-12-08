#!/usr/bin/env node
/**
 * Builds the shared contracts, then the Next.js frontend (never the backend, Prisma or a database).
 *
 *   node scripts/build-frontend.mjs            -> normal mode (inherits NEXT_PUBLIC_PREVIEW_MODE from env)
 *   node scripts/build-frontend.mjs --preview  -> Client Review Mode forced ON
 *
 * Why the flag is set here: NEXT_PUBLIC_* values are inlined at build time, and the platform's
 * service env vars are not guaranteed to reach `next build` (Railpack on EasyPanel still printed
 * the telemetry notice although NEXT_TELEMETRY_DISABLED=1 was configured). Setting them in the
 * build command makes the preview build independent of how the builder injects env vars.
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { nativePreflight } from "./native-preflight.mjs";

const preview = process.argv.includes("--preview");
const env = {
  ...process.env,
  NEXT_TELEMETRY_DISABLED: "1",
  ...(preview ? { NEXT_PUBLIC_PREVIEW_MODE: "true" } : {})
};

const mode = env.NEXT_PUBLIC_PREVIEW_MODE === "true" ? "ON" : "OFF";
console.log(`[build-frontend] Client Review Mode: ${mode} | telemetry disabled | node ${process.version}`);

// Normal mode freezes the /api rewrite target into the build. On EasyPanel the service env value reached
// `next build` EMPTY (2026-12-08), so the rewrite pointed at itself and every API call returned 404.
// Railpack appears to expose service variables to the build with EMPTY values (NODE_ENV may be empty too),
// so a Linux build without a value falls back to the documented EasyPanel internal host
// (DEPLOYMENT_GUIDE: service `backend` in project `hipmi-padel`). Local Windows builds keep localhost.
const EASYPANEL_BACKEND = "http://hipmi-padel_backend:4000";
if (mode === "OFF") {
  let backend = env.BACKEND_INTERNAL_URL?.trim();
  if (!backend && (env.NODE_ENV === "production" || process.platform === "linux")) {
    backend = EASYPANEL_BACKEND;
    console.warn(`[build-frontend] BACKEND_INTERNAL_URL kosong saat build; memakai default ${EASYPANEL_BACKEND}`);
  }
  if (backend) env.BACKEND_INTERNAL_URL = backend;
  console.log(`[build-frontend] /api rewrite -> ${backend || "http://localhost:4000 (default dev)"}`);
}

if (!nativePreflight()) process.exit(1);

// Linux builds: preload a dlopen logger into every Node process of `next build` (Turbopack workers
// inherit NODE_OPTIONS), so a native addon failure shows its real cause in the deploy log.
if (process.platform === "linux") {
  const hook = fileURLToPath(new URL("./native-debug.cjs", import.meta.url));
  env.NODE_OPTIONS = `${env.NODE_OPTIONS ?? ""} --require ${hook}`.trim();
  console.log(`[build-frontend] NODE_OPTIONS=${env.NODE_OPTIONS}`);
}

// Run npm through the same npm CLI that invoked this script (works on Linux and Windows without a shell).
const npmCli = process.env.npm_execpath;
for (const workspace of ["@hipmi/contracts", "frontend"]) {
  const args = ["run", "build", "--workspace", workspace];
  const result = npmCli
    ? spawnSync(process.execPath, [npmCli, ...args], { stdio: "inherit", env })
    : spawnSync("npm", args, { stdio: "inherit", env, shell: process.platform === "win32" });
  if (result.status !== 0) {
    console.error(`[build-frontend] build failed in workspace ${workspace}`);
    process.exit(result.status ?? 1);
  }
}
console.log(`[build-frontend] done (Client Review Mode: ${mode})`);
