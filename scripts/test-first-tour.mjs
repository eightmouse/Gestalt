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

// Both readers start it when the desk settles, replay it from System Tips and the palette, and the
// old landing pop-up and tray Settings button are gone.
const staticApp = read("static-app.js"), react = read("components/archive-os.tsx"), chrome = read("components/archive/desktop-navigation.tsx");
assert.match(staticApp, /firstTour\?\.maybeStart\(ready && !busy && !state\.searchOpen\)/);
assert.match(staticApp, /closest\("\[data-tour-start\]"\)\) \{ startFirstTour\(\); return; \}/);
assert.match(staticApp, /class="system-notices-tour" data-tour-start/);
assert.match(staticApp, /result\.action === "tour"/);
assert.match(react, /firstTour\.current\?\.maybeStart\(deskReady && !deskBusy && !searchOpen\)/);
assert.match(react, /result\.action === "tour"/);
assert.match(chrome, /className="system-notices-tour" data-tour-start/);
assert.match(read("public/archive-search.js"), /id: "cmd-tour", title: "Take the tour"/);
for (const source of [staticApp, react, chrome]) assert.ok(!source.includes("settings-tray-button"), "The tray Settings button is retired");
assert.match(read("app/desktop-navigation.css"), /\.archive-shell \.desktop-terminal-hint \{ display: none !important; \}/);
assert.match(read("index.html"), /<script src="public\/first-tour\.js\?v=[^"]+"><\/script>/);
assert.match(read("scripts/prepare-pages.mjs"), /"public\/first-tour\.js"/);
console.log("First tour passed: five steps, memory-gated once, card placement, both readers, replay paths and the retired hint.");
