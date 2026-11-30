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
// Queue: blurred section backdrop, entering by name or dial centre with an animation, cartridge art turned 90 degrees.
const pics = relic.backdrops([{ section: "games", updated: "2026-01-01", banner: "/old.jpg" }, { section: "games", updated: "2026-11-01", banner: "/new.jpg" }, { section: "logs", updated: "2026-11-02" }]);
assert.deepEqual(pics, { games: "/new.jpg" }, "Each section's newest picture; no picture, no backdrop");
const lit = relic.renderHome(pocket.directory, { start: 1, backdrop: { games: "/new.jpg" } });
assert.match(lit, /class="relic-backdrop" aria-hidden="true" style="background-image: url\(&quot;\/new\.jpg&quot;\)" data-on>/);
assert.match(lit, /data-section="games"[^>]*data-backdrop="\/new\.jpg"/);
const dialSource = read("public/relic.js");
assert.match(dialSource, /else enter\(\); return; \}/, "A tap on the dial that isn't another mark enters");
assert.match(dialSource, /if \(mark && Number\(mark\.dataset\.relicMark\) !== index\) select\(Number\(mark\.dataset\.relicMark\)\); else enter\(\);/, "Tapping the current name on the ring enters; another name turns to it");
assert.match(dialSource, /if \(reduced\(\)\) \{ passThrough = true; core\.click\(\); return; \}/, "Reduced Motion enters at once");
assert.match(read("app/pocket-index.css"), /\.relic-cart-label\.has-art::before \{[^}]*background-image: inherit;[^}]*rotate\(90deg\)/, "Cartridge art runs along the label");
console.log("Relic queue passed.");
// Details pass: the art turns the other way at its true 16:9; entering presses the core instead of exploding it.
const relicCss = read("app/pocket-index.css");
assert.match(relicCss, /\.relic-cart-label\.has-art::before \{ inline-size: 104px; block-size: 59px; transform: translate\(-50%, -50%\) rotate\(-90deg\)/);
assert.match(relicCss, /\.relic-home\.is-entering \.relic-core \{[^}]*transform: scale\(\.92\)/, "The core presses in, it does not explode");
assert.match(relicCss, /@media \(max-width: 369px\) \{ \.pocket-header::before \{ display: none; \} \}/, "The LINK cluster steps aside on narrow phones");
console.log("Relic details passed.");

// The dial is projected light: one arc per section, lit at the needle and fading with distance.
const projected = relic.renderHome(pocket.directory, { start: 2 });
assert.equal((projected.match(/class="relic-arc"/g) || []).length, pocket.directory.length);
assert.match(projected, /class="relic-arc" style="--k: 2" data-dist="0"/);
assert.match(projected, /class="relic-arc" style="--k: 0" data-dist="2"/);
assert.match(read("app/pocket-index.css"), /\.relic-ring \{ background: none; -webkit-mask: none; mask: none; border: 0; \}/, "No metal bezel");
console.log("Relic projected ring passed.");
// Alive: moving rings, an orbiting mote, a tap ripple, holographic header shapes; all still with Reduced Motion.
const aliveCss = read("app/pocket-index.css"), aliveJs = read("public/relic.js");
assert.match(aliveJs, /ripple\.className = "relic-ripple";[\s\S]*home\.classList\.add\("is-entering"\);/, "The ripple comes first, then the dive");
assert.match(relic.renderHome(pocket.directory), /<i class="relic-orbit" aria-hidden="true"><\/i>/);
assert.match(aliveCss, /@media \(max-width: 760px\) and \(prefers-reduced-motion: no-preference\) \{\n  \.relic-ring::after \{ animation: relic-spin/, "The rings only move when motion is allowed");
assert.match(aliveCss, /\.relic-back, \.relic-switch, \.relic-code, \.relic-readout, \.relic-latest \{ clip-path: polygon/, "Header shapes are notched holograms");
console.log("Relic alive passed.");
// Polish: bent labels, the whole face enters, SD cards with header-image fallback, no reload on the same card, group switch effects.
const bent = relic.renderHome(pocket.directory, { start: 0 });
assert.match(bent, /<span class="relic-glyphs" style="--n: 8"><i style="--i: 0">P<\/i>/, "Labels are set letter by letter along the ring");
const polishJs = read("public/relic.js");
assert.ok(polishJs.includes('event.target.closest(".relic-core")') && !polishJs.includes('.relic-face")'), "The header and face don't enter");
assert.match(polishJs, /core\.click\(\);\n        entering = false;/, "Entering is ready again as soon as the section opens");
const sd = relic.renderModule("games", [{ title: "SESSION LOGS", records: [{ id: "h", title: "Header only", status: "Draft", headerImage: "/h.jpg" }] }]);
assert.match(sd, /class="relic-cart relic-sd"[^>]*data-cover="\/h\.jpg"/, "A game with only a header image still gets its picture");
assert.match(sd, /GESTALT · SD[\s\S]*class="relic-card-cap">DRAFT</);
assert.match(polishJs, /if \(cart\.hasAttribute\("data-inserted"\) && reader\.boot\.dataset\.relicOpen === cart\.dataset\.record\) return;/, "Tapping the inserted card doesn't reload it");
const plate = relic.renderModule("projects", [{ title: "A", records: [{ id: "s", title: "S", samples: ["/sample.png"] }] }]);
assert.match(plate, /background-image: url\(&quot;\/sample\.png&quot;\)/, "No cover: the first sample shows behind the net");
assert.match(read("app/pocket-index.css"), /\.relic-stack\.is-switching \.relic-plate:not\(\[data-gone\]\) \{ animation: relic-deal/);
console.log("Relic polish passed.");
// The console: pulled down, swiped up; latest card per section; Search and Settings move in; the bar shows the time.
const notes = relic.consoleNotes([{ id: "a", title: "Old", section: "logs", updated: "2026-01-01" }, { id: "b", title: "New <1>", section: "logs", status: "Draft", updated: "2026-11-28" }, { id: "c", title: "G", section: "games", updated: "2026-11-01" }], pocket.directory);
assert.deepEqual(notes.map((n) => n.id), ["c", "b"], "One latest card per section, in dial order");
assert.equal(notes[1].content, "notes", "A field note opens on its notes");
const consoleMarkup = relic.renderConsole(notes);
assert.match(consoleMarkup, /class="relic-pull"[\s\S]*data-relic-console hidden/);
assert.match(consoleMarkup, /New &lt;1&gt;/);
assert.match(consoleMarkup, /data-search-toggle data-relic-search aria-label="Search">[\s\S]*data-open-os-behaviour data-relic-settings aria-label="Settings">[\s\S]*SWIPE UP/);
const consoleSource = read("public/relic.js");
assert.match(consoleSource, /if \(dy < -60\) close\(\); else sheet\.style\.removeProperty\("--pull"\);/, "Swipe up to close; no tap-outside or Esc on a phone");
assert.ok(read("static-app.js").includes('class="relic-bar-clock"') && read("components/archive/pocket-index.tsx").includes('className="relic-bar-clock"'), "Both bars show the time");
assert.match(consoleSource, /decode\(\[home\.querySelector\("\[data-relic-name\]"\)\], 3\);/, "Each dial step clicks visibly too (vibration doesn't reach iPhones)");
console.log("Relic console passed.");
// Icon keys, network hiccups, the decoding click, and weather fetched for the console.
const keys = relic.renderConsole([]);
assert.match(keys, /data-relic-search aria-label="Search"><svg[\s\S]*data-relic-settings aria-label="Settings"><svg/, "Search and Settings are icon keys");
const clickSource = read("public/relic.js");
assert.match(clickSource, /decode\(\[\.\.\.mark\.querySelectorAll\("\.relic-glyphs i"\)\], 4\);/, "The ring name decodes out of cipher glyphs");
assert.match(clickSource, /ping\.className = "relic-ping";/);
assert.match(read("app/pocket-index.css"), /\.pocket-header::before \{ animation: relic-hiccup/, "The network bars hiccup now and then");
assert.match(read("static-app.js"), /weather: \(\) => \(weatherState\.temp && weatherState\.temp !== "--" \? weatherState : Promise\.resolve\(requestWeather\(\)\)/, "The handheld fetches the weather when the console needs it");
assert.match(read("components/archive/dashboard.tsx"), /export async function loadWeather\(\): Promise<WeatherState>/, "The Studio shares one weather loader");
console.log("Relic console details passed.");

// Search and Settings from the console come back to it; the reticle replaces the needle; Settings hides desktop-only options.
const returnSource = read("public/relic.js");
assert.match(returnSource, /if \(seenAway\) \{ returning = false; seenAway = false; open\(\); \}/, "Closing Search or Settings returns to the console");
const reticleCss = read("app/pocket-index.css");
assert.match(reticleCss, /\.os-preference\[data-os-group="cursor"\], \.os-preference\[data-os-group="transition"\] \{ display: none; \}/);
assert.match(reticleCss, /content: "‹ BACK";/, "A back key on the palette and Settings");
assert.match(reticleCss, /\.relic-home\.is-turned::before \{ animation: relic-acquire/, "The corners re-acquire on each section change");
console.log("Relic return and reticle passed.");
