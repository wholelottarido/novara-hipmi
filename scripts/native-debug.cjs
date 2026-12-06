/**
 * Build-only diagnostic preloaded into every Node process of `next build` (incl. Turbopack workers)
 * via NODE_OPTIONS=--require. It does not change behaviour: it only logs the real reason when a
 * native addon (.node) fails to load, because lightningcss replaces that error with a misleading
 * "Cannot find module '../lightningcss.linux-x64-gnu.node'".
 */
"use strict";
const fs = require("node:fs");

function read(path) {
  try {
    return fs.readFileSync(path, "utf8").trim();
  } catch {
    return "n/a";
  }
}

function memorySnapshot() {
  const meminfo = read("/proc/meminfo");
  const pick = (key) => (meminfo.match(new RegExp(`^${key}:\\s+(\\d+) kB`, "m")) || [])[1];
  const mb = (kb) => (kb ? `${Math.round(Number(kb) / 1024)}MB` : "n/a");
  return [
    `MemAvailable=${mb(pick("MemAvailable"))}`,
    `MemTotal=${mb(pick("MemTotal"))}`,
    `SwapFree=${mb(pick("SwapFree"))}`,
    `overcommit=${read("/proc/sys/vm/overcommit_memory")}`,
    `cgroup.max=${read("/sys/fs/cgroup/memory.max")}`,
    `cgroup.current=${read("/sys/fs/cgroup/memory.current")}`,
    `rss=${Math.round(process.memoryUsage().rss / 1048576)}MB`
  ].join(" ");
}

if (process.env.HIPMI_NATIVE_DEBUG_VERBOSE === "1") {
  process.stderr.write(`[native-debug] active in pid=${process.pid} ${process.argv.slice(1, 3).join(" ").slice(0, 160)}
`);
}

const originalDlopen = process.dlopen;
process.dlopen = function dlopenWithDiagnostics(module, filename, ...rest) {
  try {
    return originalDlopen.call(this, module, filename, ...rest);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(
      `[native-debug] dlopen FAILED pid=${process.pid} node=${process.execPath} ${process.version}\n` +
        `[native-debug]   file: ${filename}\n` +
        `[native-debug]   error: ${message.split("\n").join(" | ")}\n` +
        `[native-debug]   memory: ${memorySnapshot()}\n`
    );
    throw error;
  }
};
