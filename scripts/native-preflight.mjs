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
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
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

const LIBGCC_PATHS = ["/lib/x86_64-linux-gnu/libgcc_s.so.1", "/usr/lib/x86_64-linux-gnu/libgcc_s.so.1", "/lib64/libgcc_s.so.1", "/usr/lib64/libgcc_s.so.1"];

/** Loads a native package in this process and returns the real loader error (lightningcss hides it behind a fallback). */
function loadError(name) {
  try {
    requireFromRoot(name);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message.split("\n").slice(0, 3).join(" | ") : String(error);
  }
}

/** Same check through the `node` found on PATH, which is how `next build` and its Turbopack workers start. */
function pathNodeReport(names) {
  const code = `
    const r = require("node:module").createRequire(process.cwd() + "/package.json");
    const out = { execPath: process.execPath, version: process.version, glibc: process.report.getReport().header.glibcVersionRuntime || null, load: {} };
    for (const n of ${JSON.stringify(names)}) { try { r(n); out.load[n] = "ok"; } catch (e) { out.load[n] = String(e.message).split(String.fromCharCode(10)).slice(0, 3).join(" | "); } }
    console.log(JSON.stringify(out));`;
  const result = spawnSync("node", ["-e", code], { cwd: root, encoding: "utf8", env: process.env });
  if (result.status !== 0) return { error: (result.stderr || result.error?.message || "spawn failed").trim().slice(0, 400) };
  try {
    return JSON.parse(result.stdout.trim().split("\n").pop() ?? "{}");
  } catch {
    return { error: result.stdout.slice(0, 400) };
  }
}

function fileInfo(name) {
  try {
    const dir = join(root, "node_modules", name);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const main = join(dir, pkg.main ?? "");
    return `${pkg.main} ${existsSync(main) ? `${statSync(main).size} bytes` : "FILE MISSING"}`;
  } catch {
    return "unreadable";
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
  console.log(`[native-preflight] this process: ${process.execPath} | libgcc_s.so.1: ${LIBGCC_PATHS.filter((p) => existsSync(p)).join(", ") || "NOT FOUND"}`);
  const meminfo = (() => { try { return readFileSync("/proc/meminfo", "utf8"); } catch { return ""; } })();
  const kb = (key) => Number((meminfo.match(new RegExp(`^${key}:\\s+(\\d+) kB`, "m")) || [])[1] ?? 0);
  const readTrim = (path) => { try { return readFileSync(path, "utf8").trim(); } catch { return "n/a"; } };
  console.log(`[native-preflight] memory: MemTotal=${Math.round(kb("MemTotal") / 1024)}MB MemAvailable=${Math.round(kb("MemAvailable") / 1024)}MB SwapTotal=${Math.round(kb("SwapTotal") / 1024)}MB overcommit=${readTrim("/proc/sys/vm/overcommit_memory")} cgroup.max=${readTrim("/sys/fs/cgroup/memory.max")} NODE_OPTIONS=${process.env.NODE_OPTIONS ?? "(unset)"}`);
  const missing = [];
  const broken = [];
  for (const name of [...expected, ...sharp]) {
    const ok = installed(name);
    const required = !name.startsWith("@img/");
    // sharp platform packages have no requireable entry point; presence is enough for them.
    const loadable = ok && required ? loadError(name) : null;
    const status = !ok ? "MISSING" : loadable ? "BROKEN " : "ok     ";
    console.log(`[native-preflight]   ${status} ${name}${ok ? ` (${fileInfo(name)})` : ""}${loadable ? ` -> ${loadable}` : ""}`);
    if (!ok && required) missing.push(name);
    if (ok && loadable && required) broken.push(name);
  }
  const viaPath = pathNodeReport(expected);
  console.log(`[native-preflight] PATH node: ${JSON.stringify(viaPath)}`);
  if (viaPath.load) for (const [name, result] of Object.entries(viaPath.load)) if (result !== "ok" && !broken.includes(name)) broken.push(name);
  if (broken.length > 0) {
    console.error(
      `[native-preflight] Native packages are installed but cannot be loaded: ${broken.join(", ")}.\n` +
        "[native-preflight] The messages above are the real dlopen errors (lightningcss reports them as 'Cannot find module').\n" +
        "[native-preflight] Common causes: missing libgcc_s.so.1 in the build image (add Build APT package `libgcc-s1`), or a different `node` on PATH (musl vs glibc)."
    );
    return false;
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
