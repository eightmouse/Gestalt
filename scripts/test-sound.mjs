import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const sound = require("../public/sound.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// Off unless chosen; only remembered with local memory.
const store = (entries) => ({ getItem: (key) => entries[key] ?? null, setItem: (key, value) => { entries[key] = value; } });
assert.equal(sound.readMode(store({})), "off", "Off by default");
assert.equal(sound.readMode(store({ "gestalt.sound": "on" })), "off", "Without local memory it stays off");
assert.equal(sound.readMode(store({ "gestalt.local-memory": "granted", "gestalt.sound": "on" })), "on");
assert.equal(sound.normalizeMode("loud"), "off");

// It never plays while off, in a background tab, or under Reduced Motion; and fast repeats are dropped.
let made = 0;
class FakeContext {
  constructor() { this.currentTime = 0; this.sampleRate = 8000; this.destination = {}; this.state = "running"; }
  createGain() { return { gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
  createBiquadFilter() { return { frequency: { value: 0 }, Q: { value: 0 }, connect() {} }; }
  createOscillator() { made++; return { frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, start() {}, stop() {} }; }
  createBuffer(_c, length) { return { getChannelData: () => new Float32Array(length) }; }
  createBufferSource() { made++; return { connect() {}, start() {} }; }
}
const host = (extra = {}) => ({ AudioContext: FakeContext, document: { hidden: false }, matchMedia: () => ({ matches: false }), ...extra });
sound.setMode("off");
assert.equal(sound.play("blip", { host: host() }), false, "Silent while off");
sound.setMode("on");
assert.equal(sound.play("blip", { host: host({ document: { hidden: true } }) }), false, "Silent in a background tab");
assert.equal(sound.play("blip", { host: host({ matchMedia: () => ({ matches: true }) }) }), false, "Silent under Reduced Motion");
assert.equal(sound.play("clack", { host: host() }), true);
assert.ok(made >= 2, "The clack is two relay hits");
assert.equal(sound.play("clack", { host: host() }), false, "A repeat a moment later is dropped");
assert.equal(sound.play("nope", { host: host() }), false);
sound.setMode("off");

// Wiring: Settings > Display, both readers, the dial and the receiver, packaged with the site.
assert.match(read("public/os-behaviour.js"), /\{ key: "sound", title: "SOUND", options: \[\["off", "Off"\], \["on", "On"\]\] \}/);
const app = read("static-app.js"), os = read("components/archive-os.tsx");
assert.match(app, /window\.GestaltSound\?\.play\("clack"\)/);
assert.match(app, /globalThis\.GestaltSound\?\.play\("blip"\)/);
assert.match(os, /sound\.play\("clack"\)/);
assert.match(os, /sound\.play\("blip"\)/);
assert.match(read("public/relic.js"), /host\.GestaltSound\?\.play\?\.\("tick", \{ host \}\)/);
assert.match(read("public/broadcasts.js"), /if \(live\) host\.GestaltSound\?\.play\?\.\("static", \{ host \}\);/);
assert.ok(read("index.html").includes('src="public/sound.js'));
for (const file of ["scripts/prepare-pages.mjs", "lib/publish-paths.mjs"]) assert.ok(read(file).includes('"public/sound.js"'));
console.log("Sound passed: off by default, remembered only with local memory, silent in the background and under Reduced Motion, no fast repeats, both readers, dial, receiver, packaging.");
