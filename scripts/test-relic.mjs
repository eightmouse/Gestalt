import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const relic = require("../public/relic.js");
const pocket = require("../public/pocket-index.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// The face reads each section in the archive's words.
const records = [
  { section: "projects", status: "Active" }, { section: "projects", status: "Paused" },
  { section: "games", gamePlacement: "session" }, { section: "games", meta: { gamePlacement: "past" } },
  { section: "broadcasts", status: "Recovered" }, { section: "broadcasts", status: "Receiving" }, { section: "broadcasts", status: "Standby" },
  { section: "logs" }, { section: "archive" }
];
const readout = relic.readouts(records);
assert.equal(readout.projects, "01 ACTIVE · 02 FILED");
assert.equal(readout.games, "01 IN SESSION · 02 LOGGED");
assert.equal(readout.broadcasts, "01 RECOVERED · 01 RECEIVING");
assert.equal(readout.archive, "02 RECORDS IN THE VAULT");

// The home: one mark per section, the core enters the section under the needle.
const home = relic.renderHome(pocket.directory, { readout, latest: { id: "n<1>", title: "A <note>" }, start: 2 });
assert.equal((home.match(/class="relic-mark"/g) || []).length, pocket.directory.length);
assert.match(home, /data-index="2" style="--turn: 2"/);
assert.match(home, /<h1 class="relic-name" data-relic-name>Broadcasts<\/h1>/);
assert.match(home, /class="relic-core" type="button" data-open-section="broadcasts"/, "The static reader enters through its own delegation");
assert.match(home, /data-relic-latest="n&lt;1&gt;"><small>LATEST FIELD NOTE<\/small><strong>A &lt;note&gt;<\/strong>/, "Escaped");
assert.match(home, /<nav class="relic-sections" aria-label="Archive sections">/, "Screen readers keep a plain list of sections");
assert.match(relic.renderHome(pocket.directory, { start: 99 }), /data-index="5"/, "Out of range starts clamp");

// Turning: swipe (snap), wheel, tap a mark, arrow keys; a light haptic tick, never with Reduced Motion.
const source = read("public/relic.js");
for (const event of ["pointerdown", "pointermove", "pointerup", "wheel", "keydown", "click"]) assert.ok(source.includes(`"${event}"`), `Turns by ${event}`);
assert.match(source, /if \(changed && buzz && !reduced\(\)\) \{ try \{ host\.navigator\?\.vibrate\?\.\(8\); \} catch \{\} \}/);
assert.match(source, /sessionStorage\?\.setItem\(dialKey/, "The dial stays where it was left this session");

// Both readers render the same dial; the file is packaged and guarded.
assert.ok(read("static-app.js").includes("relic.renderHome(pocket.directory") && read("static-app.js").includes("window.GestaltRelic?.bindDial(node)"));
assert.ok(read("components/archive/pocket-index.tsx").includes("relic.renderHome(pocket.directory") && read("components/archive/pocket-index.tsx").includes("relic.bindDial(host.current"));
assert.ok(read("index.html").includes('src="public/relic.js'));
for (const file of ["scripts/prepare-pages.mjs", "lib/publish-paths.mjs"]) assert.ok(read(file).includes('"public/relic.js"'));
const css = read("app/pocket-index.css");
assert.match(css, /@media \(max-width: 760px\) and \(prefers-reduced-motion: no-preference\) \{\n  \.archive-shell\[data-pocket-booting\] \.relic-wake-line/, "The waking boot only animates when motion is allowed");
assert.match(css, /pocket-boot-wipe 1ms 3860ms both/, "The boot still ends on the animation runBoot waits for");
console.log("Relic passed: readouts, dial home, escaped latest note, turning inputs, haptic tick, session memory, both readers, packaging, waking boot.");
assert.match(relic.renderHome(pocket.directory, { start: 0 }), /data-relic-code>01 \/ 06</, "The face counts dial positions, starting at 01");
// Pass 2: handheld Projects as a depth stack, Games as a cartridge reader, in both readers.
const groups = [{ title: "ACTIVE PROJECTS", records: [1, 2, 3, 4].map((n) => ({ id: `p${n}`, title: `P<${n}>`, status: "Active", progress: n * 20, summary: "s", milestones: [{ label: "Ship", progress: 30 }] })) }, { title: "OTHER PROJECTS", records: [] }];
const projects = relic.renderModule("projects", groups, { code: "01 / 06", label: "Projects" });
assert.equal((projects.match(/class="relic-plate"/g) || []).length, 4);
assert.match(projects, /data-relic-item="3"[^>]*data-gone="far"/, "Only the front three plates stand in the stack");
assert.match(projects, /P&lt;1&gt;/, "Escaped");
assert.match(projects, /--p: 20[\s\S]*<small>NEXT<\/small>Ship/, "Progress ring and next milestone");
assert.match(projects, /NOTHING ON THIS BENCH/);
assert.match(projects, /data-home data-relic-back/, "Back to the dial");
const games = relic.renderModule("games", [{ title: "SESSION LOGS", records: [{ id: "g1", title: "Game", status: "Playing", banner: "/c.jpg", playtime: "12h", lastPlayed: "01 / 12 / 2026" }] }], { image: (r) => r.banner });
assert.match(games, /class="relic-reader"[\s\S]*BOOT LOG/);
assert.match(games, /data-cover="\/c\.jpg" data-title="Game" data-state="PLAYING" data-facts="12h · LAST 01 \/ 12 \/ 2026"/, "Playtime and last played from the flat static record");
assert.ok(read("static-app.js").includes("window.GestaltRelic.renderModule(sectionId, splitSection") && read("components/archive/section-page.tsx").includes("relic.renderModule(kind, groups"), "Both readers draw the same modules");
console.log("Relic modules passed.");
// Pass 3: Logs as the field printer, Setup as schematic bays, Archive as vault drawers; Broadcasts gets the Relic head.
const logs = relic.renderList("logs", [{ id: "l1", title: "Note <1>", section: "logs", updated: "2026-11-28" }], { excerpt: () => "Words.", dateOf: (r) => r.updated, filedCount: 26 });
assert.match(logs, /data-relic-open="l1" data-relic-content="notes"><time>28 \/ 11 \/ 2026<\/time><strong>Note &lt;1&gt;<\/strong><p>Words\.<\/p>/);
assert.match(logs, /END OF TAPE · 26 FILED IN THE VAULT/);
const setup = relic.renderList("setup", [{ id: "s1", title: "Blender", type: "Tool Shortcut", status: "Draft", iconImage: "/i.png" }, { id: "s2", title: "Linux", status: "Draft" }], { groupOf: (r) => r.id === "s1" ? "tools" : "systems" });
assert.match(setup, /RACK 01<\/span>SYSTEMS[\s\S]*class="relic-machine"[\s\S]*RACK 02<\/span>TOOLS[\s\S]*class="relic-tool"/, "Racks in a fixed order: machines as plates, tools as a kit");
assert.match(setup, /relic-machine-screen is-monogram">L</, "A machine without an icon shows its monogram");
assert.match(setup, /class="relic-tool-icon" style="background-image: url\(&quot;\/i\.png&quot;\)"/, "A tool keeps its own icon");
const vault = relic.renderList("archive", [{ id: "a", title: "Old", section: "logs", updated: "2025-03-01" }, { id: "b", title: "New", section: "archive", type: "Archive", updated: "2026-02-01" }], { dateOf: (r) => r.updated });
assert.match(vault, /<strong>2026<\/strong>[\s\S]*aria-expanded="false"><span>DRAWER<\/span><strong>2025<\/strong>/, "Newest drawer first and open");
assert.match(vault, /data-relic-open="a" data-relic-content="notes"/, "Filed notes open on their notes");
assert.match(relic.renderHead("broadcasts", { code: "03 / 06", label: "Broadcasts" }), /data-relic-back[\s\S]*<h2>Broadcasts<\/h2>/);
const page = read("components/archive/section-page.tsx");
assert.ok(page.includes('relic.renderList(kind, records') && read("static-app.js").includes('window.GestaltRelic.renderList(kind, list'), "Both readers draw the same pass 3 modules");
console.log("Relic pass 3 passed.");
assert.match(read("public/relic.js"), /panel = panels\[k\] \|\| panels\[0\];\n      if \(!panel\) return;/, "Modules without tabbed panels (Logs, Setup, Archive) still bind their taps");
