import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const waymarks = require("../public/waymarks.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// Every visit number carves the same glyph for everyone, with three or more visible strokes.
assert.equal(waymarks.path(1284), waymarks.path(1284));
assert.notEqual(waymarks.path(1284), waymarks.path(1285));
const distinct = new Set();
for (let n = 1; n <= 2000; n++) {
  const strokes = waymarks.glyph(n);
  assert.ok(strokes.length >= 3, `#${n} has at least three strokes`);
  distinct.add(waymarks.path(n));
}
assert.ok(distinct.size > 1600, "Marks are varied");

// The wall reads the same at forty or four thousand: newest 42 cut deep, a capped weathered layer.
assert.deepEqual(waymarks.wall(5).recent, [1, 2, 3, 4, 5]);
assert.equal(waymarks.wall(5).weathered.length, 0);
const big = waymarks.wall(4000);
assert.equal(big.recent.length, 42); assert.equal(big.recent.at(-1), 4000);
assert.equal(big.weathered.length, 180);
assert.ok(big.weathered.every(({ n }) => n >= 1 && n < big.recent[0]), "Weathered marks are older visits");
assert.deepEqual(waymarks.wall(4000), waymarks.wall(4000), "Everyone sees the same wall");

assert.equal(waymarks.parseCount("1,284"), 1284);
assert.equal(waymarks.parseCount(""), null);
assert.deepEqual(waymarks.message({ total: 1285, week: 9, yours: 1285 }), { lead: "1,284 have passed through before you. 9 this week.", mark: "Your mark is cut: № 1,285. You are not alone." });
assert.match(waymarks.message({ total: 1, yours: 1 }).mark, /first mark/);
assert.match(waymarks.message({ total: null }).lead, /can't be read/);
assert.deepEqual(waymarks.message({ total: 0 }), { lead: "No one has passed through yet.", mark: "The wall is waiting for its first mark." });

// Counted only on the public archive, once per session, never with Do Not Track / GPC or automation.
const host = (hostname, nav = {}) => ({ location: { hostname, protocol: "https:" }, navigator: nav });
assert.equal(waymarks.publicArchive(host("eightmouse.github.io")), true);
for (const name of ["localhost", "127.0.0.1", "studio.localhost", "gestalt.test"]) assert.equal(waymarks.publicArchive(host(name)), false, `${name} is not counted`);
assert.equal(waymarks.quiet(host("x", { globalPrivacyControl: true })), true);
assert.equal(waymarks.quiet(host("x", { doNotTrack: "1" })), true);
const source = read("public/waymarks.js");
assert.match(source, /if \(session\(host\)\) return false;/, "Once per browser session");
assert.match(source, /host\.navigator\?\.webdriver/, "Automation never leaves a mark");
assert.match(source, /referrerPolicy = "no-referrer"/);
assert.doesNotMatch(source, /localStorage|document\.cookie/, "Nothing is stored beyond the session");

// Both readers open the same window from the footer; registered everywhere a runtime file must be.
assert.ok(read("static-app.js").includes("data-open-waymarks") && read("static-app.js").includes("GestaltWaymarks?.open(window)"));
assert.ok(read("components/archive-os.tsx").includes("waymarks.open(window)"));
assert.ok(read("index.html").includes('src="public/waymarks.js'));
for (const file of ["scripts/prepare-pages.mjs", "lib/publish-paths.mjs"]) assert.ok(read(file).includes('"public/waymarks.js"'), `${file} lists waymarks.js`);
assert.ok(read("scripts/static-cache.mjs").includes("|waymarks|"));
assert.match(read("public/os-behaviour.js"), /<h3>Waymarks<\/h3>/, "Settings > Privacy explains the count");
const css = read("app/globals.css");
assert.match(css, /@media \(prefers-reduced-motion: no-preference\) \{\n  \.waymark-cut \.waymark\.is-yours\.is-carving/, "Carving respects Reduced Motion");
console.log("Waymarks passed: stable varied glyphs, wall scales, archive voice, public-only once-per-session count, privacy guards, both readers, packaging.");
