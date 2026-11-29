import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const behaviour = require("../public/os-behaviour.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// The choice: Gestalt by default, System on request; remembered only with local memory.
assert.equal(behaviour.normalizeCursor("system"), "system");
assert.equal(behaviour.normalizeCursor("neon"), "gestalt");
const store = (granted) => { const data = new Map(granted ? [["gestalt.local-memory", "granted"]] : []); return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }; };
const kept = store(true);
assert.equal(behaviour.readCursor(kept), "gestalt");
assert.equal(behaviour.saveCursor("system", kept), true);
assert.equal(behaviour.readCursor(kept), "system");
assert.equal(behaviour.saveCursor("system", store(false)), false, "Nothing is stored without local memory");
const attrs = new Map();
const doc = { documentElement: { setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k) } };
behaviour.applyCursor("system", doc); assert.equal(attrs.get("data-cursor"), "system");
behaviour.applyCursor("gestalt", doc); assert.equal(attrs.has("data-cursor"), false, "Gestalt needs no attribute");

const settings = behaviour.renderContent({ cursor: "system" }, false);
assert.match(settings, /id="os-panel-display"[^]*?data-os-group="cursor"[^]*?id="os-panel-motion"/, "The choice lives in Settings > Display");
assert.match(settings, /value="system" checked/);
assert.match(settings, /data-preview="cursor-gestalt"/);
assert.equal(behaviour.normalizeValues({}).cursor, "gestalt");

// The browser draws it (no pointer-following script), every rule falls back to the device cursor,
// System and forced colours step aside, and Day has its own ink.
const css = ["app/globals.css", "app/desktop-navigation.css", "app/pocket-index.css", "app/studio/studio.css"].map(read).join("\n");
assert.doesNotMatch(css, /cursor: (pointer|default);/, "Every pointer/default rule reads the Gestalt variables");
const globals = read("app/globals.css");
for (const state of ["default", "link", "text", "busy"]) assert.match(globals, new RegExp(`--cursor-${state}: url\\("data:image/svg\\+xml,`), `${state} cursor is drawn`);
assert.match(globals, /:root\[data-appearance="day"\]:not\(\[data-cursor="system"\]\) \{/);
assert.match(globals, /@media \(forced-colors: active\) \{ :root \{ --cursor-default: default;/);
assert.match(globals, /:where\(:root:not\(\[data-cursor="system"\]\)\) :where\(a:any-link,/, "Catch-all states never outrank a component's own cursor");
for (const source of [read("static-app.js"), read("components/archive-os.tsx")]) assert.ok(source.includes("applyCursor(") && source.includes("saveCursor("), "Both readers apply and remember the choice");
assert.ok(read("public/os-behaviour.js").includes("api.applyCursor(api.readCursor())"), "The static reader applies a saved choice at load");
console.log("Cursor passed: Gestalt default, System switch in Settings > Display, local memory only, all rules fall back, forced colours, Day ink, both readers.");
