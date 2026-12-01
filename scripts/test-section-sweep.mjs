import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const motion = require("../public/section-motion.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

assert.equal(typeof motion.prepareSectionSweep, "function", "The sweep is shared by both readers");
assert.equal(typeof motion.prepareSectionSlide, "function", "So is the slide");

// The choice: Slide by default, Sweep as the alternative, or Off; remembered only with local memory.
assert.equal(motion.normalizeTransition("sweep"), "sweep");
assert.equal(motion.normalizeTransition("spin"), "slide");
const store = (granted) => { const data = new Map(granted ? [["gestalt.local-memory", "granted"]] : []); return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }; };
const kept = store(true);
assert.equal(motion.readTransition(kept), "slide");
assert.equal(motion.saveTransition("sweep", kept), true);
assert.equal(motion.readTransition(kept), "sweep");
assert.equal(motion.saveTransition("sweep", store(false)), false, "Nothing is stored without local memory");
// Further down the sidebar comes in from the right; back up comes in from the left.
assert.equal(motion.transitionDirection("system", "games"), 1);
assert.equal(motion.transitionDirection("archive", "projects"), -1);

// Nothing to sweep, Reduced Motion or a narrow window: a harmless no-op.
const host = (reduce, wide) => ({ document: { hidden: false }, matchMedia: (q) => ({ matches: q.includes("reduce") ? reduce : wide }) });
assert.equal(typeof motion.prepareSectionSweep(null, host(false, true)), "function");
const workspace = { querySelector: () => ({ getBoundingClientRect: () => ({ width: 800, height: 600 }) }) };
assert.equal(motion.prepareSectionSweep(workspace, host(true, true))(), undefined, "Reduced Motion skips the sweep");
assert.equal(motion.prepareSectionSweep(workspace, host(false, false))(), undefined, "Narrow windows skip the sweep");
assert.equal(motion.prepareSectionSlide(workspace, 1, host(true, true))(), undefined, "Reduced Motion skips the slide");
assert.equal(motion.prepareSectionTransition(workspace, { mode: "off", from: "system", to: "games" }, host(false, true))(), undefined, "Off switches at once");

const behaviour = require("../public/os-behaviour.js");
const settings = behaviour.renderContent({ transition: "sweep" }, false);
assert.match(settings, /id="os-panel-motion"[^]*?data-os-group="transition"/, "The choice lives in Settings > Motion");
assert.match(settings, /value="sweep" checked/);
assert.equal(behaviour.normalizeValues({}).transition, "slide");

const source = read("public/section-motion.js");
assert.ok(source.includes('ghost.setAttribute("aria-hidden", "true")') && source.includes("ghost.inert = true") && source.includes('querySelectorAll("[id]")'), "The old copy is hidden, inert and without ids");

const staticApp = read("static-app.js"), react = read("components/archive-os.tsx"), css = read("app/globals.css");
assert.match(staticApp, /prepareSectionTransition\?\.\(workspace, \{ mode: state\.sectionTransition[\s\S]{0,300}content\.outerHTML = workspaceContent\(\);\n\s*playSweep\?\.\(\);/, "Static: prepared before the swap, played after");
assert.ok(react.includes("pendingSweep.current = sectionMotion.prepareSectionTransition(") && /useLayoutEffect\(\(\) => \{ const play = pendingSweep\.current;/.test(react), "React: prepared on open, played once the section renders");
for (const source of [staticApp, react]) assert.ok(source.includes("saveTransition(") && source.includes("readTransition()"), "Both readers read and remember the choice");
assert.match(css, /\.section-sweep-line \{[^}]*pointer-events: none;/);
assert.match(css, /:root\[data-appearance="day"\] \.section-sweep-line \{/);
console.log("Section transitions passed: Slide default, Sweep and Off in Settings > Motion, direction by sidebar order, shared helper, no-op without motion or room, inert copy, both readers, Night and Day line.");

// The outgoing copy never steers the layout: per-section rules ignore it, so the new section doesn't
// settle a few pixels once the slide ends (Archive to Setup used to tick up 2px).
{
  const globals = read("app/globals.css"), nav = read("app/desktop-navigation.css");
  for (const source of [globals, nav]) assert.doesNotMatch(source, /:has\((?:> \.workspace > )?\.(?:archive-folder-page|section-page--logs|section-page--archive\.has-folder-window)\)/, "Section layout rules skip the outgoing copy");
  assert.match(globals, /\.workspace:has\(\.archive-folder-page:not\(\[data-section-sweep\]\)\) \{/);
  assert.match(nav, /:has\(> \.workspace > \.section-page--logs:not\(\[data-section-sweep\]\)\)/);
  console.log("Outgoing copy ignored by layout rules passed.");
}

// Desktop notes read as pages: lamps step out of open windows, notes are justified, "← Notes" is a text link.
{
  const globals = read("app/globals.css");
  assert.ok(globals.includes(".archive-shell:is(.has-record, [data-search-open]) > .season-lamps { opacity: 0; }"), "The lamps never hang across an open window");
  assert.ok(globals.includes(".record-window .record-body :is(p, li) { text-align: justify; hyphens: auto;"), "Desktop notes are set flush left and right, hyphenated");
  assert.ok(globals.includes(".focused-note-full { min-block-size: 0; padding: 4px 2px; border: 0; background: none;"), "The way back to the notes is a quiet link");
  console.log("Desktop note pages passed.");
}
