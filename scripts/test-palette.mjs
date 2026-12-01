import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const behaviour = require("../public/os-behaviour.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// Cold unless chosen; remembered only with local memory; lives on <html data-palette>.
const store = (entries) => ({ getItem: (key) => entries[key] ?? null, setItem: (key, value) => { entries[key] = value; } });
assert.equal(behaviour.readPalette(store({})), "cold", "Cold by default");
assert.equal(behaviour.readPalette(store({ "gestalt.palette": "classic" })), "cold", "Without local memory it stays cold");
assert.equal(behaviour.readPalette(store({ "gestalt.local-memory": "granted", "gestalt.palette": "classic" })), "classic");
assert.equal(behaviour.normalizePalette("neon"), "cold");
const attrs = {};
const doc = { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } } };
assert.equal(behaviour.applyPalette("classic", doc), "classic");
assert.equal(attrs["data-palette"], "classic");
behaviour.applyPalette("cold", doc);
assert.equal(attrs["data-palette"], undefined, "Cold needs no attribute");

// The colours: one named palette, a Classic block that restores the earlier Night and never touches Day.
const css = read("app/globals.css");
assert.match(css, /:root \{\n  --palette-ink: 214, 214, 208;/, "Cold is the default palette");
assert.match(css, /:root\[data-palette="classic"\]:not\(\[data-appearance="day"\]\) \{\n  --palette-ink: 217, 213, 193;/, "Classic restores the earlier cream ink, at Night only");
assert.ok(/--text: #d8d2bf;/.test(css.slice(css.indexOf(':root[data-palette="classic"]'))), "Classic restores the base text token");
assert.ok(!/var\(--tone-ink, 217, 213, 193\)/.test(css), "No warm ink left hard-coded outside the palette");

// Wiring: Settings > Display, both readers.
assert.match(read("public/os-behaviour.js"), /\{ key: "palette", title: "PALETTE", options: \[\["cold", "Cold"\], \["classic", "Classic"\]\] \}/);
assert.match(read("static-app.js"), /if \(key === "palette"\) \{\n\s+state\.paletteMode = api\.applyPalette\(value\);/);
assert.match(read("components/archive-os.tsx"), /behaviour\.applyPalette\(behaviour\.readPalette\(\), document\)/);
console.log("Palette passed: cold by default, remembered only with local memory, Classic restores the earlier Night without touching Day, Settings, both readers.");
