import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import motion from "../public/record-motion.js";

class Events {
  listeners = new Map();
  addEventListener(name, fn) { this.listeners.set(name, fn); }
  removeEventListener(name, fn) { if (this.listeners.get(name) === fn) this.listeners.delete(name); }
}
const doc = Object.assign(new Events(), { hidden: false });
const media = Object.assign(new Events(), { matches: false });
const animations = [];
let mediaPauses = 0;
let paper = false;
const node = {
  hidden: false, inert: false, attributes: new Set(),
  classList: { contains: (name) => paper && name === "is-field-paper-reader" },
  getBoundingClientRect: () => ({ left: 100, top: 100, width: 900, height: 700 }),
  setAttribute(name) { this.attributes.add(name); }, removeAttribute(name) { this.attributes.delete(name); },
  querySelectorAll: () => [{ pause() { mediaPauses++; } }],
  animate(frames, options) {
    let resolve, reject;
    const finished = new Promise((yes, no) => { resolve = yes; reject = no; });
    const animation = { frames, options, finished, resolve, reject, cancel() { this.cancelled = true; reject(new Error("Cancelled")); } };
    animations.push(animation);
    return animation;
  }
};
const host = { document: doc, matchMedia: () => media, innerWidth: 1920, innerHeight: 1080, getComputedStyle: () => ({ transform: "matrix(1, 0, 0, 1, 0, -20)", opacity: "1" }) };
const target = { attributes: new Set(), setAttribute(name) { this.attributes.add(name); }, removeAttribute(name) { this.attributes.delete(name); }, getBoundingClientRect: () => ({ left: 1700, top: 1000, width: 150, height: 40 }) };
const controller = motion.createController(host);
const animate = node.animate;
let completed = 0;
const start = (options = {}) => { node.hidden = false; controller.minimize({ node, target, onComplete: () => completed++, ...options }); };
start();
assert.equal(controller.busy, true);
assert.equal(node.hidden, false, "The actual window remains visible until its retraction finishes");
assert.equal(node.inert, true);
assert.ok(!node.attributes.has("data-record-content-hidden"), "Minimize retains visible note content throughout its travel");
assert.ok(target.attributes.has("data-motion-destination"), "Measure the real restore control in its final slot, not the whole tray");
assert.equal(animations[0].options.duration, 480);
assert.equal(animations[0].frames.length, 4, "The window narrows before contracting along its path");
assert.ok(animations[0].frames[1].transform.includes("scale(0.86, 0.98)"));
assert.ok(animations[0].frames.at(-1).transform.includes("translate(1225px, 570px)"));
assert.ok(animations[0].frames.at(-1).transform.includes("scale(0.14, 0.05714285714285714)"), "The end size follows the restore control rather than a fixed window fraction");
assert.ok(animations[0].frames[0].transform.includes("matrix(1, 0, 0, 1, 0, -20)"), "Existing Setup/window positioning is preserved");
let consumed = 0;
doc.listeners.get("click")({ preventDefault() { consumed++; }, stopImmediatePropagation() { consumed++; } });
assert.equal(consumed, 2, "Clicks cannot reach records behind the moving window");
start(); assert.equal(animations.length, 1, "Repeated minimizing cannot queue transitions");
animations[0].resolve(); await Promise.resolve();
assert.equal(completed, 1); assert.equal(node.hidden, true); assert.equal(node.inert, false);
assert.equal(mediaPauses, 1, "Hidden media stops playing without discarding its DOM or position");
assert.equal(controller.busy, false); assert.equal(doc.listeners.size, 0); assert.equal(media.listeners.size, 0);
assert.equal(node.attributes.size, 0, "Transient compositor hint is removed");
assert.equal(target.attributes.size, 0, "The temporary restore-slot reservation is cleared");
start(); controller.cancel(); await Promise.resolve();
assert.equal(completed, 1, "Navigation/unmount cancellation does not hide a different record later");
assert.equal(node.hidden, false); assert.equal(doc.listeners.size, 0);
start(); doc.hidden = true; doc.listeners.get("visibilitychange")(); await Promise.resolve();
assert.equal(completed, 2); assert.equal(controller.busy, false);
doc.hidden = false;
start(); media.matches = true; media.listeners.get("change")(); await Promise.resolve();
assert.equal(completed, 3); assert.equal(media.listeners.size, 0);
const before = animations.length;
start(); assert.equal(completed, 4); assert.equal(animations.length, before, "Reduced motion finishes immediately");
media.matches = false;
start({ enabled: false }); assert.equal(completed, 5); assert.equal(animations.length, before, "Off preference also bypasses exit motion");
start(); animations.at(-1).reject(new Error("Interrupted")); await Promise.resolve();
assert.equal(completed, 6); assert.equal(controller.busy, false, "Animation cancellation cannot leave the archive blocked");
node.animate = () => { throw new Error("Unavailable compositor"); };
start(); assert.equal(completed, 7); assert.equal(doc.listeners.size, 0);
node.animate = undefined;
start(); assert.equal(completed, 8, "Unsupported animation APIs retain functional minimizing");

node.animate = animate;
node.children = [{ animate }, { animate }];
const close = (options = {}) => {
  node.hidden = false;
  controller.close({ node, onComplete: () => completed++, ...options });
};
const closingStart = animations.length;
close();
const contentAnimations = animations.slice(closingStart, -1);
const closingFrame = animations.at(-1);
assert.equal(contentAnimations.length, 2, "Close folds only the actual top-level content surfaces");
assert.equal(closingFrame.options.duration, 420);
assert.equal(closingFrame.frames[1].offset, 0.3);
assert.ok(contentAnimations.every((animation) => animation.options.duration < closingFrame.options.duration * 0.3), "Contents fold away before the frame contracts");
assert.ok(contentAnimations.every((animation) => animation.frames[1].transform === "scaleY(0.02)" && animation.frames[1].opacity === animation.frames[0].opacity), "Content folds into a line at full strength instead of dissolving");
assert.ok(closingFrame.frames.slice(0, -1).every((frame) => frame.opacity === closingFrame.frames[0].opacity), "The frame keeps its strength until the final point");
assert.ok(closingFrame.frames[3].transform.endsWith(`scale(0.01, ${2 / 700})`), "The line retracts to a point");
assert.ok(closingFrame.frames[2].transform.endsWith(`scale(1, ${2 / 700})`), "The remaining frame becomes a two-pixel horizontal line before vanishing");
assert.ok(closingFrame.frames.every((frame) => frame.transform.includes("matrix(1, 0, 0, 1, 0, -20)")), "Closing preserves centered Setup transforms too");
assert.ok(!closingFrame.frames.some((frame) => frame.transform.includes("translate(")), "Close never travels to the minimize destination");
assert.equal(node.hidden, false); assert.equal(node.inert, true);
assert.ok(node.attributes.has("data-record-closing"));
let closeConsumed = 0;
for (const type of ["click", "keydown"]) doc.listeners.get(type)({ preventDefault() { closeConsumed++; }, stopImmediatePropagation() { closeConsumed++; } });
assert.equal(closeConsumed, 4, "Backdrop and keyboard remain isolated throughout closing");
close(); start();
assert.equal(animations.at(-1), closingFrame, "Close/minimize cannot enqueue competing exits");
for (const animation of contentAnimations) animation.resolve();
await Promise.resolve(); await Promise.resolve();
assert.ok(node.attributes.has("data-record-content-hidden"), "Dissolved content is taken out of painting before the empty frame contracts");
closingFrame.resolve(); await Promise.resolve();
assert.equal(completed, 9); assert.equal(node.hidden, true);
assert.ok(contentAnimations.every((animation) => animation.cancelled), "Child effects are released after hiding, never left attached");
assert.equal(doc.listeners.size, 0); assert.equal(media.listeners.size, 0); assert.equal(node.attributes.size, 0);
assert.equal(node.inert, false);

close();
const cancelledContents = animations.slice(-3, -1), cancelledClose = animations.at(-1);
for (const animation of cancelledContents) animation.resolve();
await Promise.resolve(); await Promise.resolve();
assert.ok(node.attributes.has("data-record-content-hidden"));
controller.cancel(); cancelledClose.resolve(); await Promise.resolve();
assert.equal(completed, 9); assert.equal(node.hidden, false);
assert.ok(cancelledContents.every((animation) => animation.cancelled), "Interrupting close restores child opacity rather than leaving invisible content");
assert.equal(controller.busy, false); assert.equal(doc.listeners.size, 0);
assert.equal(node.attributes.size, 0, "Cancelling a close restores the same content and its animation state");
close();
const lateContents = animations.slice(-3, -1);
for (const animation of lateContents) animation.resolve();
controller.cancel();
start();
await Promise.resolve(); await Promise.resolve();
assert.ok(!node.attributes.has("data-record-content-hidden"), "A stale close completion cannot hide a later minimize or restored record");
controller.cancel();
close(); doc.hidden = true; doc.listeners.get("visibilitychange")(); await Promise.resolve();
assert.equal(completed, 10); assert.equal(controller.busy, false);
doc.hidden = false;
close(); media.matches = true; media.listeners.get("change")(); await Promise.resolve();
assert.equal(completed, 11); assert.equal(media.listeners.size, 0);
const beforeBypass = animations.length;
close(); close({ enabled: false }); close({ node: null });
assert.equal(completed, 14); assert.equal(animations.length, beforeBypass);
media.matches = false;
node.animate = undefined;
close(); assert.equal(completed, 15, "Unsupported browsers retain immediate functional closing");
node.animate = animate;
node.children = [{ animate }, { animate() { throw new Error("Unavailable content compositor"); } }];
close(); await Promise.resolve();
assert.equal(completed, 16); assert.equal(controller.busy, false);
assert.equal(animations.at(-1).cancelled, true, "A partial content-animation failure releases the first animation");
assert.equal(doc.listeners.size, 0); assert.equal(node.attributes.size, 0);
paper = true;
const paperCloseStart = animations.length;
close();
assert.equal(animations.length, paperCloseStart + 1, "A paper slides away as one sheet");
assert.equal(animations.at(-1).options.duration, 380, "The paper folds back onto the desk on the record beat");
assert.match(animations.at(-1).frames.at(-1).transform, /translateY\(40px\) rotate\(-3deg\) scale\(\.86, \.43\)$/, "Closing is the unfold run backwards");
assert.equal(animations.at(-1).frames.at(1).opacity, animations.at(-1).frames.at(0).opacity, "The sheet folds before it fades");
animations.at(-1).resolve(); await Promise.resolve();
assert.equal(completed, 17); assert.equal(node.hidden, true);
assert.equal(doc.listeners.size, 0); assert.equal(node.attributes.size, 0);
// With a sheet on the desk, closing puts the paper back on it: it travels to the sheet, takes its size
// and lean, and only fades as it lands.
const face = { offsetWidth: 450, offsetHeight: 350, getBoundingClientRect: () => ({ left: 200, top: 300, width: 470, height: 370 }) };
doc.querySelector = (selector) => selector === ".field-paper-front" ? { querySelector: () => face } : null;
const deskHost = host.getComputedStyle;
host.getComputedStyle = (element) => element === face || element?.querySelector ? { rotate: "-2.2deg", transform: "none", opacity: "1" } : deskHost(element);
node.hidden = false;
const landStart = animations.length;
close();
const land = animations.at(-1);
assert.equal(animations.length, landStart + 1);
assert.equal(land.options.duration, 520, "The paper is set back down, not folded away");
assert.match(land.frames.at(-1).transform, /^translate\(-115px, 35px\) .*rotate\(-2\.2deg\) scale\(0\.5, 0\.5\)$/, "It lands on the front sheet's centre, at the sheet's own size and lean");
assert.equal(land.frames.at(-2).opacity, 1, "It stays solid until it lands");
land.resolve(); await Promise.resolve();
delete doc.querySelector; host.getComputedStyle = deskHost;
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const react = read("components/archive-os.tsx"), shell = read("static-app.js"), css = read("app/globals.css");
assert.ok(react.includes("(panelOpen || panelMinimized) && selectedRecord"), "React retains the same keyed record/editor while minimized");
assert.match(react, /<AnimatePresence>\s*\{panelOpen && selectedRecord \? <motion\.button[\s\S]*?<\/AnimatePresence>\s*\{\(panelOpen \|\| panelMinimized\) && selectedRecord \? \(\s*<RecordWindow/, "The backdrop may exit independently without retaining a hidden record across a quick reopen");
assert.ok(react.includes("onMinimize={minimizeRecord}") && react.includes("onClick={minimizeRecord}"));
assert.ok(react.includes("onClose={closeRecord}") && react.includes("controller.close({"), "Both normal and Setup React readers use the shared close controller");
assert.ok(shell.includes("function closeRecord()") && shell.includes("recordMotionController.close({") && /if \(windowAction === "close"\) \{\s+closeRecord\(\);/.test(shell), "Pages close routes through the same effect");
assert.ok(shell.includes("retained.insertAdjacentHTML") && shell.includes("append(retained)"), "Static restore reuses the actual note DOM across renders");
assert.ok(css.includes(".record-window[hidden] { display: none !important; }"));
for (const file of ["index.html", "scripts/prepare-pages.mjs", "scripts/static-cache.mjs", "lib/publish-paths.mjs"]) assert.ok(read(file).includes("record-motion"));
assert.ok(read("index.html").indexOf("public/record-motion.js") < read("index.html").indexOf("static-app.js"), "Motion helper loads before the reader");
assert.ok(!/setTimeout|setInterval|requestAnimationFrame|fetch\(/.test(read("public/record-motion.js")), "No polling, timers or networking in window motion");

// Tabs: the underline is placed without motion first and glides after; content enters from the side moved toward.
{
  const tabMotion = (await import("../public/record-motion.js")).default;
  const fakeNode = () => { const attrs = new Map(), style = new Map(); return { attrs, style, offsetWidth: 1, hasAttribute: (k) => attrs.has(k), setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k), style: { setProperty: (k, v) => style.set(k, v) }, _style: style }; };
  const still = { matchMedia: () => ({ matches: false }) }, reducedHost = { matchMedia: () => ({ matches: true }) };
  const tab = { offsetLeft: 40, offsetTop: 0, offsetHeight: 38, offsetWidth: 90 };
  const links = { ...fakeNode(), querySelector: () => tab };
  const linkStyle = new Map(); links.style = { setProperty: (k, v) => linkStyle.set(k, v) };
  assert.equal(tabMotion.placeTabIndicator(links, still), true);
  assert.ok(links.attrs.has("data-indicator") && !links.attrs.has("data-indicator-live"), "First placement: no glide");
  assert.equal(linkStyle.get("--tab-x"), "40px"); assert.equal(linkStyle.get("--tab-w"), "90");
  tabMotion.placeTabIndicator(links, still);
  assert.ok(links.attrs.has("data-indicator-live"), "Later placements glide");
  const hidden = { ...fakeNode(), querySelector: () => ({ ...tab, offsetWidth: 0 }) };
  hidden.attrs.set("data-indicator", "");
  assert.equal(tabMotion.placeTabIndicator(hidden, still), false);
  assert.ok(!hidden.attrs.has("data-indicator"), "A tab not laid out yet keeps its own underline");
  const panel = fakeNode();
  assert.equal(tabMotion.enterTabContent(panel, 2, still), true); assert.equal(panel.attrs.get("data-tab-enter"), "forward");
  tabMotion.enterTabContent(panel, -1, still); assert.equal(panel.attrs.get("data-tab-enter"), "back");
  const quiet = fakeNode();
  assert.equal(tabMotion.enterTabContent(quiet, 1, reducedHost), false); assert.ok(!quiet.attrs.has("data-tab-enter"), "Reduced Motion: content simply appears");
  const tabCss = read("app/globals.css");
  for (const name of ["record-tab-enter-forward", "record-tab-enter-back"]) {
    assert.equal(tabCss.split(`@keyframes ${name} `).length - 1, 1, `${name} is defined once (a reused keyframe name overrides others)`);
    assert.match(tabCss, new RegExp(`@keyframes ${name} \\{ from \\{ opacity: 0; transform: translateX\\(-?10px\\); \\} to \\{ opacity: 1; transform: none; \\} \\}`), "Transform and opacity only");
  }
  for (const file of ["static-app.js", "components/archive/record-window.tsx"]) assert.ok(read(file).includes("enterTabContent(") && read(file).includes("placeTabIndicator("), `${file} uses both tab helpers`);

  // Index and paper: named entrances, restarted on demand; nothing under Reduced Motion.
  const entering = fakeNode();
  assert.equal(tabMotion.markEntrance(entering, "note", still), true); assert.equal(entering.attrs.get("data-motion-enter"), "note");
  assert.equal(tabMotion.markEntrance(null, "index", still), false);
  const calm = fakeNode();
  assert.equal(tabMotion.markEntrance(calm, "returned", reducedHost), false); assert.ok(!calm.attrs.has("data-motion-enter"));
  for (const name of ["record-note-paper-rise", "record-note-index-settle", "record-note-row-returned"]) assert.equal(tabCss.split(`@keyframes ${name} `).length - 1, 1, `${name} is defined once`);
  assert.ok(tabCss.includes(".record-note-month::details-content { block-size: 0;") && tabCss.includes(".record-note-month[open]::details-content { block-size: auto; opacity: 1; }"), "Month groups grow open and shut");
  for (const file of ["static-app.js", "components/archive/record-window.tsx"]) {
    const source = read(file);
    for (const name of ['"note"', '"index"', '"returned"']) assert.ok(source.includes(`markEntrance(`) && source.includes(name), `${file} marks the ${name} entrance`);
    assert.ok(/month && !month\.open/.test(source), `${file} opens the month holding the note just read`);
  }

  // Images arrive with a fade: one capture listener, already-loaded images marked at once, nothing stuck.
  {
    const listeners = {}, attrs = new Set();
    const done = { complete: true, attrs: new Set(), setAttribute(k) { this.attrs.add(k); } };
    const waiting = { complete: false, attrs: new Set(), setAttribute(k) { this.attrs.add(k); }, matches: (sel) => sel === ".record-body img, .game-cover img" };
    const doc = {
      documentElement: { hasAttribute: (k) => attrs.has(k), setAttribute: (k) => attrs.add(k) },
      addEventListener: (type, fn, capture) => { listeners[type] = { fn, capture }; },
      querySelectorAll: () => [done, waiting]
    };
    assert.equal(tabMotion.watchImageArrivals(doc), true);
    assert.ok(done.attrs.has("data-arrived") && !waiting.attrs.has("data-arrived"), "Loaded images are marked at once");
    assert.ok(listeners.load?.capture && listeners.error?.capture, "Load and error are caught on the way down (they don't bubble)");
    listeners.load.fn({ target: waiting });
    assert.ok(waiting.attrs.has("data-arrived"), "An image is marked when it arrives");
    assert.equal(tabMotion.watchImageArrivals(doc), false, "Installed once");
    assert.ok(tabCss.includes(":root[data-image-arrival] .record-body img:not([data-arrived]) { opacity: 0; }"), "Only a watched page hides images until they arrive");
    assert.ok(tabCss.includes(":root[data-image-arrival] .game-cover > img:not([data-arrived]) { opacity: 0 !important; }") && tabCss.includes(".game-cover:has(> img:not(.screen-bloom):not([data-arrived]))"), "The Current Game cover warms up and fades its picture in");
    for (const file of ["static-app.js", "components/archive-os.tsx"]) assert.ok(read(file).includes("watchImageArrivals"), `${file} starts the watcher`);
  }
  assert.ok(tabCss.includes(':where(.record-window) :where(button, a, summary, [role="button"]) { transition: color 140ms ease'), "One soft hover timing inside entries, without specificity");
  assert.equal(tabCss.split("@keyframes record-copy-acknowledged ").length - 1, 1);
}
console.log("Record motion passed: distinct content-first close and retained-window minimize, original transforms, click-through guards, interruption cleanup, hidden-tab/reduced-motion/off fallbacks and both reader integrations.");
