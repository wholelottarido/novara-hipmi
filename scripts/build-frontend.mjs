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
