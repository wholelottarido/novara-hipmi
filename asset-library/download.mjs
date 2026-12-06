// Re-download the verified photo library from its original sources (local use only).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const root = new URL("./", import.meta.url);
const library = JSON.parse(await readFile(new URL("PHOTO_LIBRARY.json", root), "utf8"));
const outDir = new URL("photos-original/", root);
await mkdir(outDir, { recursive: true });

function sourceUrl(item) {
  if (item.source === "Pexels") return `https://images.pexels.com/photos/${item.id}/pexels-photo-${item.id}.jpeg?auto=compress&cs=tinysrgb&w=2000`;
  if (item.source === "Unsplash") return `https://unsplash.com/photos/${item.id}/download?force=true&w=2000`;
  if (item.source === "Wikimedia Commons") return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(item.page.split("File:")[1] ? decodeURIComponent(item.page.split("File:")[1]) : item.id)}?width=2000`;
  return null; // Pixabay: open item.page and download manually (CDN path is not derivable from the id).
}

// SAMPLE=1 downloads only the first item of each source (smoke test).
const items = process.env.SAMPLE === "1"
  ? [...new Map(library.items.map((item) => [item.source, item])).values()].map((last) => library.items.find((item) => item.source === last.source))
  : library.items;

let ok = 0, skipped = 0, manual = 0, failed = 0;
for (const item of items) {
  const name = item.file.replace(/^photos\//, "").replace(/\.webp$/, ".jpg");
  const target = new URL(name, outDir);
  if (existsSync(target)) { skipped++; continue; }
  const url = sourceUrl(item);
  if (!url) { manual++; console.log(`manual: ${item.page}`); continue; }
  try {
    const response = await fetch(url, { redirect: "follow", headers: { "User-Agent": "curl/8 hipmi-padel-asset-library" } });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.startsWith("image/")) throw new Error(`${response.status} ${type}`);
    await writeFile(target, Buffer.from(await response.arrayBuffer()));
    ok++;
  } catch (error) {
    failed++;
    console.log(`failed: ${name} (${error.message})`);
  }
}
console.log(`downloaded ${ok}, skipped ${skipped}, manual ${manual}, failed ${failed}`);
