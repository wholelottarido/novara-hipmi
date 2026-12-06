import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regression guard for npm/cli#4828: a lockfile regenerated on top of an existing Windows
 * node_modules records only win32 native binaries, and `npm ci` on Linux (EasyPanel/Railpack)
 * then fails with "Cannot find module '../lightningcss.linux-x64-gnu.node'".
 */
const lock = JSON.parse(readFileSync(resolve(process.cwd(), "../package-lock.json"), "utf8")) as {
  packages: Record<string, { version?: string; optional?: boolean }>;
};

function versionOf(name: string): string | undefined {
  const key = Object.keys(lock.packages).find((path) => path === `node_modules/${name}` || path.endsWith(`/node_modules/${name}`));
  return key ? lock.packages[key]?.version : undefined;
}

const natives: Array<{ parent: string; binaries: string[] }> = [
  { parent: "lightningcss", binaries: ["lightningcss-linux-x64-gnu", "lightningcss-win32-x64-msvc"] },
  { parent: "@tailwindcss/oxide", binaries: ["@tailwindcss/oxide-linux-x64-gnu", "@tailwindcss/oxide-win32-x64-msvc"] },
  { parent: "next", binaries: ["@next/swc-linux-x64-gnu", "@next/swc-win32-x64-msvc"] },
  { parent: "sharp", binaries: ["@img/sharp-linux-x64", "@img/sharp-win32-x64"] }
];

describe("package-lock native binaries", () => {
  it.each(natives)("records Linux and Windows binaries for $parent at the parent's version", ({ parent, binaries }) => {
    const parentVersion = versionOf(parent);
    expect(parentVersion, `${parent} missing from lockfile`).toBeTruthy();
    for (const binary of binaries) {
      expect(versionOf(binary), `${binary} missing: regenerate the lockfile without node_modules`).toBe(parentVersion);
    }
  });

  it("records the libvips runtime sharp needs on Linux x64", () => {
    expect(versionOf("@img/sharp-libvips-linux-x64")).toBeTruthy();
  });
});
