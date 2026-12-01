import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ambience from "../public/ambience.js";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// The visitor's sky, from the weather code the Local Weather plate already reads.
const sky = (code, extra = {}) => ambience.skyFrom({ code, ...extra });
assert.equal(sky(0).kind, "clear");
assert.equal(sky(1).kind, "clear");
assert.equal(sky(3).kind, "cloudy");
assert.equal(sky(45).kind, "fog");
assert.equal(sky(53).kind, "rain");
assert.equal(sky(81).kind, "rain");
assert.equal(sky(81).heavy, true);
assert.equal(sky(73).kind, "snow");
assert.equal(sky(95).kind, "storm");
assert.equal(sky(61, { wind: 42 }).windy, true);
assert.equal(sky(0, { tempC: -3 }).freezing, true);
assert.equal(ambience.skyFrom(null), null, "No reading yet: no sky");

// The light follows the visitor's sunrise and sunset.
const at = (h, m = 0) => new Date(2026, 11, 3, h, m);
const sun = { sunrise: "2026-12-03T07:20", sunset: "2026-12-03T16:50" };
assert.equal(ambience.phaseFor(at(2), sun), "late");
assert.equal(ambience.phaseFor(at(6), sun), "night");
assert.equal(ambience.phaseFor(at(7, 30), sun), "dawn");
assert.equal(ambience.phaseFor(at(12), sun), "day");
assert.equal(ambience.phaseFor(at(16, 10), sun), "golden");
assert.equal(ambience.phaseFor(at(21), sun), "night");
assert.equal(ambience.phaseFor(at(12)), "day", "Without sun times it still knows midday");

// The hidden preview.
assert.deepEqual(ambience.preview({ search: "?sky=storm-windy&phase=golden" }), { sky: { kind: "storm", heavy: false, windy: true, freezing: false }, phase: "golden" });
assert.equal(ambience.preview({ search: "?sky=lava" }).sky, null, "Unknown skies are ignored");

// Quiet hours speak in Memory State; the setting turns everything off.
assert.equal(ambience.passage(at(2))[0], "// the archive is quiet");
assert.equal(ambience.passage(at(12)), null);
assert.equal(ambience.passage(at(2), "off"), null);
assert.equal(ambience.normalizeMode("off"), "off");
assert.equal(ambience.normalizeMode("anything"), "live");

// Styles: behind the desk, transform-only motion, still under Reduced Motion, gentle storms.
const css = read("app/globals.css");
assert.match(css, /\.ambience \{ position: fixed; inset: 0; z-index: 0;/, "Behind the desk");
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.ambience-rain, \.ambience-snow, \.ambience-flash \{ display: none; \}/);
const keyframes = [...css.matchAll(/@keyframes ambience-[a-z-]+ \{([^\n]*)\}/g)].map((m) => m[1]).join(" ");
assert.doesNotMatch(keyframes, /background-position|box-shadow|filter|inset/, "Only transform and opacity move");
assert.match(css, /\.relic-holo \{ box-shadow: inset 0 0 0 2000px var\(--phase-tint, transparent\); \}/, "The handheld tints the projection, not the text");

// Wiring: both readers feed the same forecast with sunrise and sunset, Settings has the switch.
for (const file of ["static-app.js", "components/archive/dashboard.tsx"]) {
  assert.match(read(file), /&daily=sunrise,sunset&forecast_days=1&timezone=auto/);
  assert.match(read(file), /ambience\??\.feed\(\{ code: Number\(current\.weather_code\)/i);
}
assert.match(read("public/os-behaviour.js"), /\{ key: "living", title: "LIVING DESK", options: \[\["live", "Live"\], \["off", "Off"\]\] \}/);
assert.match(read("public/os-behaviour.js"), /keys: \["appearance", "palette", "living", "sound", "cursor", "memory"\]/);
assert.match(read("components/archive-os.tsx"), /ambience\.mount\(document, \{ date: now \?\? new Date\(\), mode: livingMode \}\)/);
// Packaged with the site.
assert.ok(read("index.html").includes('src="public/ambience.js'));
for (const file of ["scripts/prepare-pages.mjs", "lib/publish-paths.mjs"]) assert.ok(read(file).includes('"public/ambience.js"'));
assert.match(read("scripts/static-cache.mjs"), /seasonal\|ambience/);

// Every visible version label matches the release.
const version = `v${JSON.parse(read("package.json")).version}`;
for (const file of ["static-app.js", "components/archive/sidebar.tsx", "components/archive/desktop-navigation.tsx"]) {
  const labels = [...read(file).matchAll(/\bv\d+\.\d+\.\d+\b/g)].map((m) => m[0]);
  assert.ok(labels.length, `${file} shows a version`);
  assert.deepEqual([...new Set(labels)], [version], `${file} shows ${version}`);
}
console.log("Living desk passed: sky codes, light by sunrise and sunset, preview, quiet hours, cheap motion, both readers, Settings, packaging, version labels.");
