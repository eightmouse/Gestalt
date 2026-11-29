import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const source = ts.transpileModule(read("lib/media-paths.ts"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { validImageSource, validLocalMedia } = await import("data:text/javascript," + encodeURIComponent(source));

for (const [value, expected] of [
  ["/media/records/x/a.png", true], ["/images/eightmouse-avatar.webp", true],
  ["https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1/header.jpg", true], ["https://steamcdn-a.akamaihd.net/a.jpg", true],
  ["/media/../secret", false], ["/media/records//a.png", false], ["/content/records/a.mdx", false], ["media/a.png", false],
  ["javascript:alert(1)", false], ["data:image/png;base64,AAAA", false], ["https://evil.example/a.png", false],
  ["https://steamstatic.com.evil.example/a.jpg", false], ["http://shared.fastly.steamstatic.com/a.jpg", false], ["https://user:pw@cdn.steamstatic.com/a.jpg", false]
]) assert.equal(validImageSource(value), expected, value);
assert.equal(validLocalMedia("https://shared.fastly.steamstatic.com/a.jpg"), false, "Samples and attachments stay local");

// Every image already in the archive passes, so saving an existing entry never starts failing.
for (const file of readdirSync(new URL("../content/records/", import.meta.url))) {
  const text = read(`content/records/${file}`);
  for (const match of text.matchAll(/^(banner|headerImage|iconImage): "([^"]*)"/gm)) assert.ok(validImageSource(match[2]), `${file} ${match[1]}`);
  for (const match of text.matchAll(/^(samples|attachments): \[(.*)\]/gm)) for (const item of match[2].matchAll(/"([^"]*)"/g)) assert.ok(validLocalMedia(item[1].replace(/^public\//, "/")), `${file} ${match[1]}`);
}

const route = read("app/api/studio/entry/route.ts");
assert.match(route, /for \(const field of \["banner", "headerImage", "iconImage"\] as const\)/, "Cover, header and icon are checked before writing");
assert.match(route, /validLocalMedia\(item\.replace/, "Samples and attachments use the same local rule");
console.log("Media paths passed: local media only (no traversal), Steam covers allowed, existing records valid, all image fields checked on save.");
