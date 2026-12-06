/**
 * Native binary preflight for the frontend build.
 *
 * Tailwind (lightningcss, oxide), Next.js (SWC) and sharp load platform-specific packages.
 * npm installs a Linux variant only when it can tell glibc from musl: it reads /usr/bin/ldd
 * first and falls back to the Node runtime report; when neither answers, every package
 * tagged `libc: ["glibc"]` is skipped silently and the build later fails with
 * "Cannot find module '../lightningcss.linux-x64-gnu.node'".
 *
 * This prints what the build container really looks like and fails fast with a clear hint.
 */
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const root = process.cwd();
const requireFromRoot = createRequire(join(root, "package.json"));

function lddFamily() {
  try {
    const content = readFileSync("/usr/bin/ldd", "utf8");
    if (content.includes("musl")) return "musl";
    if (content.includes("GNU C Library")) return "glibc";
    return "unrecognised (npm will skip libc-tagged packages)";
  } catch {
    return "missing";
  }
}

function runtimeFamily() {
  const report = process.report.getReport();
  if (report.header?.glibcVersionRuntime) return `glibc ${report.header.glibcVersionRuntime}`;
  const shared = Array.isArray(report.sharedObjects) ? report.sharedObjects : [];
  if (shared.some((file) => file.includes("libc.musl-") || file.includes("ld-musl-"))) return "musl";
  return "unknown";
}

function installed(name) {
  try {
    requireFromRoot.resolve(`${name}/package.json`);
    return true;
  } catch {
    return existsSync(join(root, "node_modules", name));
  }
}

export function nativePreflight() {
  if (process.platform !== "linux") return true; // Windows/macOS dev machines resolve their own binaries.

  const runtime = runtimeFamily();
  const flavour = runtime.startsWith("musl") ? "musl" : "gnu";
  const arch = process.arch;
  const expected = [
    `lightningcss-linux-${arch}-${flavour}`,
    `@tailwindcss/oxide-linux-${arch}-${flavour}`,
    `@next/swc-linux-${arch}-${flavour}`
  ];
  const sharp = flavour === "musl" ? [`@img/sharp-linuxmusl-${arch}`] : [`@img/sharp-linux-${arch}`, `@img/sharp-libvips-linux-${arch}`];

  console.log(`[native-preflight] node ${process.version} ${process.platform}/${arch} | runtime libc: ${runtime} | /usr/bin/ldd: ${lddFamily()} | npm_config_libc: ${process.env.npm_config_libc ?? "(unset)"}`);
  const missing = [];
  for (const name of [...expected, ...sharp]) {
    const ok = installed(name);
    console.log(`[native-preflight]   ${ok ? "ok     " : "MISSING"} ${name}`);
    if (!ok && !name.startsWith("@img/")) missing.push(name);
  }
  if (missing.length > 0) {
    console.error(
      `[native-preflight] Required native packages are not installed: ${missing.join(", ")}.\n` +
        "[native-preflight] npm could not detect the C library of this build image, so it skipped them.\n" +
        "[native-preflight] Fix: add `--libc=glibc` (Debian/Ubuntu images) to the Install Command, see DEPLOYMENT_GUIDE.md."
    );
    return false;
  }
  return true;
}
