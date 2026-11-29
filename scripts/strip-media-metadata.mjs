// Lists (or, with --write, removes) photo metadata in the archive's media: EXIF, XMP, IPTC, comments
// and PNG text/time chunks. Pixels, colour profiles and JPEG orientation are kept.
//   node scripts/strip-media-metadata.mjs          report only
//   node scripts/strip-media-metadata.mjs --write  rewrite files that carry metadata
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { stripImageMetadata } from "../lib/media-metadata.mjs";

const write = process.argv.includes("--write");
const roots = ["public/media", "public/images"];
const files = [];
const walk = (dir) => { for (const name of readdirSync(dir)) { const full = path.join(dir, name); if (statSync(full).isDirectory()) walk(full); else files.push(full); } };
for (const root of roots) walk(root);

let changed = 0, saved = 0;
for (const file of files) {
  const extension = path.extname(file).slice(1).toLowerCase();
  if (!["jpg", "jpeg", "png", "webp"].includes(extension)) continue;
  const before = readFileSync(file);
  const { bytes, removed } = stripImageMetadata(before, extension);
  if (!removed.length) continue;
  changed++; saved += before.length - bytes.length;
  console.log(`${write ? "cleaned" : "has"} ${[...new Set(removed)].join(", ").padEnd(24)} ${file.split(path.sep).join("/")}`);
  if (write) writeFileSync(file, bytes);
}
console.log(`${changed} file(s) ${write ? "cleaned" : "carry metadata"}, ${(saved / 1024).toFixed(1)} KB of metadata.`);
