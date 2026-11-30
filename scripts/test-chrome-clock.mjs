import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const clock = require("../public/chrome-clock.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const date = new Date(2026, 10, 29, 7, 5, 30, 500);
assert.equal(clock.timeText(date), "07:05");
assert.equal(clock.dateLine(date), "SUN · 29 NOV 2026");
assert.equal(clock.secondsDelay(date), "-30.50s", "The sweep starts where the minute already is");

const text = "All memories are fragments. We build, thus we are.";
const letters = clock.recallLetters(text);
assert.equal(letters.map((l) => l.char).join(""), text, "Recall keeps every character in place");
assert.ok(letters.filter((l) => l.char === " ").every((l) => l.delay === null), "Spaces are never gaps");
const delays = letters.filter((l) => l.delay !== null).map((l) => l.delay);
assert.equal(new Set(delays).size, delays.length, "Every letter arrives at its own moment");
assert.equal(Math.min(...delays), 0); assert.equal(Math.max(...delays), 1400);
assert.notDeepEqual(delays, [...delays].sort((a, b) => a - b), "Out of order, not left to right");
assert.deepEqual(clock.recallLetters(text), letters, "The same order every time, in both readers");

const css = read("app/globals.css"), staticApp = read("static-app.js"), react = read("components/archive-os.tsx");
assert.match(css, /var\(--recall-delay, 0ms\) backwards;/, "Letters hold only their gap; a rounding error can never leave one hidden");
assert.match(css, /\.archive-shell:is\(\.is-booting, :has\(> \.local-memory-consent\)\) \.footer-motto-recall > span \{ animation-play-state: paused; \}/);
assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.footer-motto\.is-recalling \.footer-motto-text/);
for (const source of [staticApp, react]) {
  assert.ok(source.includes("holo-clock") && source.includes("holo-sweep") && source.includes("is-signal-lock") && source.includes("footer-motto-recall"), "Both readers draw the same chrome");
}

// Runtime files stay listed everywhere they must be: Pages packaging and the publish safety check.
const prepare = read("scripts/prepare-pages.mjs"), publish = read("lib/publish-paths.mjs");
const pagesScripts = [...new Set([...prepare.matchAll(/"(public\/[\w-]+\.js)"/g)].map((m) => m[1]))];
for (const file of pagesScripts) assert.ok(publish.includes(`"${file}"`), `${file} is guarded by the publish check`);
assert.ok(read("index.html").includes('src="public/chrome-clock.js'));
console.log("Chrome clock passed: time, date line, sweep offset, seeded out-of-order recall, safe fill, boot/prompt pause, Reduced Motion, both readers, packaging lists in step.");

// The seconds sweep is set from the clock, not by rewriting its delay (which made it jump).
{
  const sweepClock = require("../public/chrome-clock.js");
  const make = (currentTime) => { const animation = { animationName: "holo-sweep", currentTime }; return { animation, node: { querySelector: () => ({ getAnimations: () => [animation] }) } }; };
  const at = new Date(2026, 10, 30, 17, 31, 42, 500);
  const drifted = make(36500);
  assert.equal(sweepClock.syncSweep(drifted.node, at), true);
  assert.equal(drifted.animation.currentTime, 42500, "A drifted sweep snaps to the clock");
  const inStep = make(42600);
  assert.equal(sweepClock.syncSweep(inStep.node, at), false, "In step: left alone, so it never stutters");
  assert.equal(inStep.animation.currentTime, 42600);
  const wrapped = make(59950);
  assert.equal(sweepClock.syncSweep(wrapped.node, new Date(2026, 10, 30, 17, 32, 0, 100)), false, "Across the minute boundary counts as in step");
  assert.equal(sweepClock.syncSweep(null, at), false);
  assert.doesNotMatch(read("app/globals.css"), /holo-sweep 60s linear var\(--holo-second/, "No delay rewrites");
  assert.doesNotMatch(read("static-app.js"), /--holo-second/);
  assert.doesNotMatch(read("components/archive-os.tsx"), /--holo-second/);
  console.log("Seconds sweep stays on the clock passed.");
}

// The clock ticks on the minute, measured again from the real time each time.
{
  const minuteClock = require("../public/chrome-clock.js");
  const waits = [];
  let pending = null, cleared = 0;
  const host = { setTimeout: (fn, ms) => { waits.push(ms); pending = fn; return waits.length; }, clearTimeout: () => cleared++ };
  let ticks = 0;
  const realNow = Date.now;
  Date.now = () => 60_000 * 16_666_666 + 42_500; // 42.5s into a minute
  const stop = minuteClock.everyMinute(() => ticks++, host);
  assert.equal(waits[0], 60000 - 42_500 + 40, "First tick lands just after the minute turns");
  Date.now = () => 60_000 * 16_666_667 + 40;
  pending();
  assert.equal(ticks, 1);
  assert.equal(waits[1], 60000 - 40 + 40, "Then once a minute, re-measured");
  stop(); assert.equal(cleared, 1);
  Date.now = realNow;
  assert.match(read("static-app.js"), /window\.GestaltChromeClock\.everyMinute\(syncTime, window\)/);
  assert.match(read("components/archive-os.tsx"), /chromeClock\.everyMinute\(updateClock, window\)/);
  console.log("Clock on the minute passed.");
}
