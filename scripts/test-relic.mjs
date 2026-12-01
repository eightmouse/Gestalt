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
assert.match(relic.renderHome(pocket.directory, { start: 0, preview: { projects: [{ id: "n<1>", title: "A <note>", picture: "", detail: "" }] } }), /data-open-record="n&lt;1&gt;"[^>]*>[\s\S]*<strong>A &lt;note&gt;<\/strong>/, "Escaped");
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
assert.ok(dialSource.includes("else if (mark) enter();"), "Only a still tap on the current name enters; empty ring does nothing");
assert.ok(dialSource.includes("if (dragged && !passThrough) { dragged = false;"), "A swipe that began on the core turns the dial without entering");
assert.ok(dialSource.includes("if (mark && Number(mark.dataset.relicMark) !== index) select(Number(mark.dataset.relicMark));"), "Tapping another name on the ring turns to it");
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
assert.match(returnSource, /if \(seenAway\) \{ returning = false; seenAway = false; open\(\{ instant: true \}\); \}/, "Closing Search or Settings returns to the console");
const reticleCss = read("app/pocket-index.css");
assert.match(reticleCss, /\.os-preference\[data-os-group="cursor"\], \.os-preference\[data-os-group="transition"\] \{ display: none; \}/);
assert.match(reticleCss, /content: "‹ BACK";/, "A back key on the palette and Settings");
assert.match(reticleCss, /\.relic-home\.is-turned::before \{ animation: relic-acquire/, "The corners re-acquire on each section change");
console.log("Relic return and reticle passed.");

// Previews before entry, middle tap enters, the curved pulse arc, the hologram layer, instant return, an even gear.
const pv = relic.previews([{ id: "a", title: "A", section: "games", updated: "2026-01-01" }, { id: "b", title: "B", section: "games", updated: "2026-11-01", banner: "/b.jpg" }, { id: "c", title: "C", section: "games", updated: "2026-06-01" }, { id: "d", title: "D", section: "games", updated: "2026-03-01" }]);
assert.deepEqual(pv.games.map((p) => p.id), ["b", "c", "d"], "The three newest per section");
const withPreview = relic.renderHome(pocket.directory, { start: 1, preview: pv });
assert.match(withPreview, /data-relic-preview="games"><button class="relic-tile"[^>]*data-open-record="b"/);
assert.match(withPreview, /data-relic-preview="projects" hidden>/);
assert.match(withPreview, /<i class="relic-holo" aria-hidden="true"><\/i>/);
assert.doesNotMatch(withPreview, /LATEST FIELD NOTE/, "The latest note lives in the console now");
const pvSource = read("public/relic.js");
assert.match(pvSource, /else if \(!event\.target\.closest\("button, a, input, \.relic-dial, \[data-relic-console\], \.relic-pull"\)\) enter\(\);/, "A tap in the middle enters");
assert.match(pvSource, /open\(\{ instant: true \}\)/, "Coming back from Search or Settings doesn't replay the slide");
assert.match(pvSource, /stroke-dasharray="2\.6 3\.055"/, "An evenly toothed gear");
console.log("Relic previews passed.");

// Live instruments: each section gets its own small instrument, built from the real records.
const live = relic.instruments([
  { id: "p1", title: "Gestalt", section: "projects", status: "Active", progress: 90, updated: "2026-11-30", milestones: [{ label: "Ship", progress: 40 }] },
  { id: "p2", title: "PRISM", section: "projects", status: "Active", updated: "2026-11-01" },
  { id: "g1", title: "Souls", section: "games", status: "Completed", gamePlacement: "session", updated: "2026-11-30", banner: "/s.jpg" },
  { id: "b1", title: "One Piece", section: "broadcasts", status: "Receiving", season: "Elbaph", episodes: 1156, updated: "2026-11-30" },
  { id: "l1", title: "Signal", section: "logs", updated: "2026-11-28", body: "Speeding **up** ~~week~~ [link](x)" },
  { id: "s1", title: "Blender", section: "setup", iconImage: "/b.png", updated: "2026-11-01" },
  { id: "s2", title: "Desk", section: "setup", banner: "/d.jpg", updated: "2026-11-02" },
  { id: "a1", title: "First Signal", section: "archive", updated: "2025-05-10" }
]);
assert.deepEqual(live.projects, { id: "p1", title: "Gestalt", progress: 90, next: "Ship", others: ["PRISM"] });
assert.equal(live.games.picture, "/s.jpg");
assert.equal(relic.instruments([{ id: "g", section: "games", banner: "/portrait.jpg" }], { pictureOf: () => "/wide.jpg" }).games.picture, "/portrait.jpg", "The case shows the portrait cover, not the wide banner");
assert.match(read("app/pocket-index.css"), /\.relic-dial::after \{[^}]*0 0 \/ 5px 5px/, "The dial keeps its dot texture");
assert.equal(live.games.hours, null);
assert.equal(live.games.last, "30 / 11 / 2026", "No playtime: the last session instead");
assert.equal(live.broadcasts.line, "RECEIVING · ONE PIECE · ELBAPH ARC · EP 1156");
assert.equal(live.logs.excerpt, "Speeding up week link");
assert.deepEqual(live.setup.icons.map((tool) => [tool.title, tool.picture]), [["Blender", false], ["Desk", true]], "Icons first, pictures fill the ring");
assert.deepEqual([live.archive.count, live.archive.date], [2, "05 / 2025"]);
const liveHome = relic.renderHome(pocket.directory, { start: 0, instrument: live });
assert.match(liveHome, /<div class="inst inst-proc" data-open-record="p1"[^>]*><span class="inst-ring" style="--p: 90">/);
assert.match(liveHome, /data-relic-preview="games" hidden><div class="inst inst-run"/);
assert.match(liveHome, /<span class="is-picture" style="--i: 1;/);
assert.match(liveHome, /data-count="2" data-pad="3">002</);
assert.match(liveHome, /class="inst-type" data-type="LAST SESSION › 30 \/ 11 \/ 2026"/);
const instCss = read("app/pocket-index.css");
assert.match(instCss, /\.relic-preview:not\(\[hidden\]\):has\(> \.inst\)/, "Hidden instruments stay hidden");
assert.match(instCss, /@keyframes relic-kit-turn \{ to \{ --spin: -360deg; \} \}/);
assert.match(instCss, /@keyframes relic-spin \{ to \{ rotate: 360deg; \} \}/, "The dial keeps its own spin");
assert.equal(instCss.match(/@keyframes relic-spin\b/g).length, 1, "No second relic-spin overriding the dial's");
assert.match(read("static-app.js"), /instrument: relic\.instruments\(records, \{ pictureOf: picture \}\)/);
assert.match(read("components/archive/pocket-index.tsx"), /instrument: relic\.instruments\(records,/);
console.log("Relic instruments passed.");

// The docked plate: the head is the top of the instrument.
const plateCss = read("app/pocket-index.css");
assert.match(plateCss, /\.relic-face \{ position: relative; grid-template-columns: minmax\(0, auto\) minmax\(0, 1fr\);[^}]*border-block-end: 0;/, "The head is a plate open at the bottom");
assert.match(plateCss, /\.relic-preview > \.inst \{ border-block-start: 1px dashed/, "The instrument docks along a dashed seam");
assert.match(plateCss, /\.relic-home\.is-entering \.relic-previews \{/, "The plate leaves as one piece");
console.log("Relic docked plate passed.");

// The archive spectrum: a bar per section, as tall as it's full; the lit one follows the dial.
assert.deepEqual(live.counts, { projects: 2, games: 1, broadcasts: 1, logs: 1, setup: 2, archive: 2 }, "Archive counts the vault, logs included");
const spectrumHome = relic.renderHome(pocket.directory, { start: 0, instrument: live });
assert.match(spectrumHome, /<div class="relic-spectrum" aria-hidden="true"><i style="--k: 0; --h: 1\.000" data-code="01"><b>02<\/b><u><\/u><\/i><i style="--k: 1; --h: 0\.500" data-code="02"><b>01<\/b><u><\/u><\/i>/);
assert.ok(spectrumHome.indexOf("relic-spectrum") < spectrumHome.indexOf("relic-dial"), "The spectrum sits above the dial");
assert.match(read("app/pocket-index.css"), /.relic-spectrum { align-self: end;/, "It stands on the dial, not centred in the gap, so it stays still between sections");
assert.doesNotMatch(relic.renderHome(pocket.directory, { start: 0 }), /relic-spectrum/, "No instruments, no spectrum");
const spectrumCss = read("app/pocket-index.css");
assert.match(spectrumCss, /\.relic-home\[data-index="5"\] \.relic-spectrum i:nth-child\(6\) b \{ opacity: 1; \}/, "The lit bar shows its count");
assert.match(spectrumCss, /\.relic-spectrum i::before \{ transform-origin: 50% 100%; animation: relic-level/, "Only the bars waver, not their labels");
assert.match(read("public/relic.js"), /!home\.isConnected \|\| !home\.getClientRects\(\)\.length\) return;/, "The live meter rests while the handheld isn't on screen, so the desktop's motion never hitches");
console.log("Relic spectrum passed.");

// Handheld fixes: smooth soft backdrops, never the previous picture, Setup taps stay open, a steady page.
{
  const js = read("public/relic.js"), css = read("app/pocket-index.css"), app = read("static-app.js");
  assert.match(js, /for \(let width = 48; width <= 192; width \*= 2\)/, "Soft backdrops grow back in smooth steps");
  assert.match(js, /const ready = softDone\.get\(url\);\n\s*if \(ready\) \{ setPicture\(layer, ready, true\); return; \}\n\s*setPicture\(layer, url, false\);/, "A layer shows its new picture at once, never its old one");
  assert.match(app, /!clickTarget\.closest\("\.record-window, \[data-relic-open\]"\)/, "The tap that opens a Relic record doesn't also tuck it away");
  assert.match(css, /\.relic-home \{\n    min-block-size: 0;\n    block-size: calc\(100dvh - 66px - var\(--pocket-safe-top\)\);\n    margin-block-end: -24px;/, "One screen tall, to the bottom edge");
  assert.match(css, /\.relic-previews \{ min-block-size: 158px; \}/, "One instrument height for every section");
  assert.match(css, /@media \(max-width: 760px\) and \(max-height: 709px\) \{\n  \.relic-spectrum \{ display: none; \}/);
  console.log("Relic handheld fixes passed.");
}

// Handheld polish: every room opens its entries, the bar carries its tab and lamps, a notification
// stack in the console, a calm spectrum.
{
  const js = read("public/relic.js"), css = read("app/pocket-index.css"), app = read("static-app.js"), seasonal = read("public/seasonal.js");
  assert.equal((app.match(/state\.panelOpen && !pocket\?\.isHandheld\(\)/g) || []).length, 2, "Neither tap-outside path tucks a record away on the handheld");
  assert.ok(seasonal.includes("&& !handheld) placeLamps("), "The handheld has no lamps (desktop only)");
  assert.match(css, /\.relic-pull \{ position: absolute; inset-block-start: 0; \}/, "The pull tab moves with the page and the bar");
  const consoleHtml = relic.renderConsole([{ id: "a", content: "notes", section: "logs", title: "A", detail: "x" }, { id: "b", content: "overview", section: "games", title: "B", detail: "y" }]);
  assert.ok(consoleHtml.includes('class="relic-console-cards" data-relic-stack>'), "The signals are one vertical list");
  assert.ok(js.includes("if (y < 0) { const p = Math.min(1, -y / (h * .9)); scale = 1 - .14 * p; fade = 1 - .92 * p;"), "Cards shrink and fade only as they pass the top edge");
  assert.ok(css.includes(".relic-console-sheet { display: flex; flex-direction: column; gap: 12px; }"), "The sheet can't push the cards out of their row");
  assert.match(css, /\.relic-console-cards \{ position: relative;[^}]*max-block-size: 252px; overflow-y: auto;[^}]*scroll-snap-type: y proximity;/, "About three cards show; the rest scroll through");
  assert.ok(js.includes("const meterTimer = meter.length ? host.setInterval("), "The spectrum is a live meter");
  assert.ok(js.includes("host.clearInterval(meterTimer);"), "It stops with the dial");
  assert.ok(css.includes(".relic-spectrum i::before { clip-path: inset(calc((1 - var(--live, var(--h))) * 100%) 0 0);"), "LEDs light up to the live level; without motion, to the count");
  assert.ok(relic.renderHome(pocket.directory, { start: 0, instrument: live }).includes("<b>02</b><u></u></i>"), "Each bar has a peak marker");
  console.log("Relic handheld polish passed.");
}

// Games reader: never shows the previous game's picture while (or instead of) loading the new one.
{
  const js = read("public/relic.js");
  assert.match(js, /reader\.img\.hidden = true;\n\s*reader\.img\.onload = reader\.img\.onerror = null;\n\s*reader\.img\.removeAttribute\("src"\);/, "The old picture goes at once");
  assert.match(js, /reader\.img\.onerror = \(\) => settle\(false\);/, "A failed picture leaves the screen empty");
  console.log("Relic reader pictures passed.");
}

// A quieter handheld: no seasonal or weather effects, notifications fill their room, a Relic record bar,
// a bare pull arrow, and a wake after the boot.
{
  const css = read("app/pocket-index.css");
  assert.ok(read("public/seasonal.js").includes('if (effects.includes("lamps") && shell && !handheld)'), "No lamps on the handheld");
  assert.ok(read("public/ambience.js").includes('view?.matchMedia?.("(max-width: 760px)").matches) return clear();'), "No living desk on the handheld");
  assert.ok(css.includes(".relic-console-cards { flex: 1 1 auto; max-block-size: none;"), "Notifications use the room they have before scrolling");
  assert.ok(css.includes(".relic-console-cards[data-overflow] {"), "The foot fades only when they overflow");
  assert.ok(css.includes(".record-window .pocket-record-back::before { content: \"‹\";"), "Records get the Relic bar");
  assert.ok(css.includes(".relic-pull { inline-size: 64px; block-size: 30px; border: 0; background: none;"), "The pull tab is just its arrow");
  assert.ok(read("public/pocket-index.js").includes('shell.setAttribute("data-pocket-waking", "");'), "The dial wakes after the boot");
  assert.ok(css.includes("@keyframes relic-wake-open"), "It opens from a line of light");
  console.log("Relic quieter handheld passed.");
}

// The record bar fits its row (no overlap on notes); the console comes back from Search/Settings still.
{
  const css = read("app/pocket-index.css"), js = read("public/relic.js");
  assert.ok(css.includes(".record-window .window-bar { padding-inline: 10px; align-items: center;"), "The handheld record bar keeps the window's own bar height");
  assert.ok(!/\.record-window \.window-bar \{ min-block-size: calc\(54px/.test(css), "No taller bar spilling over the content");
  assert.ok(js.includes('panel.toggleAttribute("data-returned", instant);'), "A returning console is marked");
  assert.ok(css.includes(".relic-console[data-returned] .relic-note { animation: none !important; }"), "Its cards don't replay their arrival");
  assert.ok(js.includes("if (!instant) stack.scrollTop = 0;"), "It keeps your place in the list");
  console.log("Relic record bar and console return passed.");
}
assert.ok(read("app/pocket-index.css").includes(".record-window .pocket-record-back { min-inline-size: 40px; min-block-size: 40px; padding: 0 6px; justify-content: center; border: 0; background: none;"), "The record back key is a bare arrow");
