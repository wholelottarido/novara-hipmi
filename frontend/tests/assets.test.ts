import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("visual asset pack", () => {
  it("keeps every included manifest entry available in the frontend public directory", () => {
    const assetsRoot = resolve(process.cwd(), "public/assets");
    const manifest = JSON.parse(
      readFileSync(resolve(assetsRoot, "ASSET_MANIFEST.json"), "utf8")
    ) as Array<{ path: string; status: string }>;

    const included = manifest.filter((asset) => asset.status === "included");
    expect(included).toHaveLength(69);

    for (const asset of included) {
      expect(() => readFileSync(resolve(assetsRoot, asset.path))).not.toThrow();
    }
  });
});

describe("licensed stock photos", () => {
  it("lists every shipped photo with a commercial-use license and source page", () => {
    const photosRoot = resolve(process.cwd(), "public/assets/photos");
    const manifest = JSON.parse(readFileSync(resolve(photosRoot, "PHOTO_MANIFEST.json"), "utf8")) as {
      items: Array<{ file: string; source: string; page: string; license: string; attribution_required: boolean }>;
    };
    const allowed = new Set(["Pexels License", "Unsplash License", "Pixabay Content License", "CC0", "Public domain"]);

    expect(manifest.items.length).toBeGreaterThanOrEqual(24);
    for (const item of manifest.items) {
      expect(() => readFileSync(resolve(photosRoot, item.file))).not.toThrow();
      expect(allowed.has(item.license)).toBe(true);
      expect(item.attribution_required).toBe(false);
      expect(item.page).toMatch(/^https:\/\/(www\.pexels\.com|unsplash\.com|pixabay\.com|commons\.wikimedia\.org)\//);
    }
  });
});
