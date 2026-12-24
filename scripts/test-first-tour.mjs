import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const tour = require("../public/first-tour.js");
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

// Five steps, in order, ending on customizing (not "make it yours": the archive is the owner's).
assert.deepEqual(tour.steps.map((step) => step.id), ["welcome", "desk", "terminal", "palette", "settings"]);
assert.equal(tour.steps.at(-1).title, "Customize your experience");
assert.equal(tour.steps.find((step) => step.id === "terminal").key, "T");
assert.equal(tour.steps.find((step) => step.id === "palette").key, "~");
assert.match(tour.steps.find((step) => step.id === "palette").body, /S to search the web/);
assert.match(tour.steps.find((step) => step.id === "palette").target, /command-panel/, "The palette step lights the real palette");

// Done is remembered only with local memory.
const store = (values) => ({ values, getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) });
const session = store(new Map());
assert.equal(tour.saveDone(session), false, "Without local memory nothing is written");
assert.equal(session.values.size, 0);
assert.equal(tour.readDone(session), false);
const granted = store(new Map([["gestalt.local-memory", "granted"]]));
assert.equal(tour.readDone(granted), false, "A first visit has not seen the tour");
assert.equal(tour.saveDone(granted), true);
assert.equal(tour.readDone(granted), true, "With local memory it never runs again by itself");
const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
assert.equal(tour.readDone(blocked), false);
assert.equal(tour.saveDone(blocked), false);

// The card sits beside what is lit and never leaves the screen.
const viewport = { width: 1600, height: 1000 }, card = { width: 360, height: 180 };
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
assert.deepEqual(tour.placeCard(null, card, viewport), { left: 620, top: 410 }, "No target: centred");
assert.equal(tour.placeCard(rect(100, 300, 400, 200), card, viewport).left, 518, "Room on the right: to the right");
assert.equal(tour.placeCard(rect(1100, 300, 400, 200), card, viewport).left, 722, "No room on the right: to the left");
const below = tour.placeCard(rect(300, 200, 1000, 400), card, viewport);
assert.equal(below.top, 618, "Wide target: below it");
assert.ok(below.left >= 16 && below.left + card.width <= viewport.width - 16);
const corner = tour.placeCard(rect(1464, 68, 48, 48), card, viewport);
assert.ok(corner.top >= 16 && corner.left + card.width <= viewport.width - 16, "A corner button keeps the card on screen");

// Someone arriving by a shared link reads the entry first: the tour waits until it is closed, and
// starts once. (`starts` counts start() reaching its already-open check, where this host stops it.)
{
  let entry = null, starts = 0, nextTimer = 0;
  const timers = new Map();
  const host = {
    matchMedia: (query) => ({ matches: !query.includes("reduced-motion") }),
    setTimeout: (run) => { timers.set(++nextTimer, run); return nextTimer; },
    clearTimeout: (id) => timers.delete(id),
    addEventListener() {}, removeEventListener() {},
    localStorage: store(new Map()),
    document: {
      body: {}, documentElement: { setAttribute() {} },
      querySelector: (selector) => selector === ".record-window" ? entry : selector.startsWith(".gestalt-tour") ? (starts++, {}) : null
    }
  };
  const settle = () => { const due = [...timers.values()]; timers.clear(); due.forEach((run) => run()); };
  const linked = tour.createTour(host);
  assert.equal(linked.maybeStart(true), true, "The desk settles first");
  entry = {};
  linked.maybeStart(false);
  assert.equal(timers.size, 0, "The linked entry opening calls the tour off");
  assert.equal(linked.maybeStart(true), false, "A minimized entry still counts as open");
  entry = null;
  linked.maybeStart(true);
  linked.maybeStart(true);
  assert.equal(timers.size, 1, "Closing it lets the tour come, once");
  entry = {};
  settle();
  assert.equal(starts, 0, "An entry opened without a word is still never closed by the tour");
  entry = null;
  linked.maybeStart(true);
  settle();
  assert.equal(starts, 1);
  linked.maybeStart(true);
  linked.destroy();
  assert.equal(timers.size, 0, "Nothing is left waiting after the shell unmounts");
}

// Both readers start it when the desk settles; Settings replays it; System Tips is for the first
// visit only; the old landing pop-up and tray Settings button are gone.
const staticApp = read("static-app.js"), react = read("components/archive-os.tsx"), chrome = read("components/archive/desktop-navigation.tsx");
assert.match(staticApp, /firstTour\?\.maybeStart\(ready && !busy && !state\.searchOpen\)/);
assert.match(react, /firstTour\.current\?\.maybeStart\(deskReady && !deskBusy && !searchOpen\)/);
assert.match(react, /firstTour\.current\?\.destroy\(\)/, "React removes the replay listener when the shell unmounts");
for (const source of [staticApp, react, chrome, read("public/archive-search.js")]) assert.ok(!source.includes("data-tour-start") && !source.includes("cmd-tour"), "The tour lives in Settings, not System Tips or the palette");
const behaviourSource = read("public/os-behaviour.js");
assert.match(behaviourSource, /<button type="button" data-os-tour>Take the tour<\/button>/);
assert.match(behaviourSource, /new host\.CustomEvent\("gestalt:tour"\)/);
assert.match(read("public/first-tour.js"), /host\.addEventListener\?\.\("gestalt:tour", replay\)/);
assert.match(read("public/first-tour.js"), /setAttribute\("data-first-visit", ""\)/);
assert.match(read("app/globals.css"), /:root:not\(\[data-first-visit\]\) :is\(\.system-notices-toggle, \.system-notices-panel\) \{ display: none !important; \}/);
for (const source of [staticApp, react, chrome]) assert.ok(!source.includes("settings-tray-button"), "The tray Settings button is retired");
assert.ok(!read("app/desktop-navigation.css").includes("desktop-terminal-hint"), "The landing hint's styles are gone with it");
assert.match(read("index.html"), /<script src="public\/first-tour\.js\?v=[^"]+"><\/script>/);
assert.match(read("scripts/prepare-pages.mjs"), /"public\/first-tour\.js"/);
console.log("First tour passed: five steps, memory-gated once, card placement, both readers, replay paths and the retired hint.");
