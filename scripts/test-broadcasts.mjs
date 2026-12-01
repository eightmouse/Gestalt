import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const broadcasts = require("../public/broadcasts.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

const record = (id, kind, status, meta = {}, started = "2026-01-01", updated = "2026-01-01") => ({ id, title: id, section: "broadcasts", type: kind === "serial" ? "Serial" : "Feature", status, started, updated, summary: "", body: "", banner: "", progress: 0, priority: 50, milestones: [], meta: { broadcastKind: kind, ...meta } });

// Band, state, episodes, rating, year.
assert.equal(broadcasts.kindOf(record("a", "serial", "Receiving")), "serials");
assert.equal(broadcasts.kindOf(record("b", "feature", "Recovered")), "features");
assert.equal(broadcasts.stateOf(record("c", "feature", "Recovered")), "recovered");
assert.equal(broadcasts.stateOf(record("d", "feature", "Receiving")), "receiving");
assert.deepEqual(broadcasts.episodesOf(record("e", "serial", "Receiving", { episodes: "12 / 24" })), { seen: 12, total: 24 });
assert.deepEqual(broadcasts.episodesOf(record("f", "serial", "Receiving", { episodes: "3" })), { seen: 3, total: null });
assert.equal(broadcasts.ratingOf(record("g", "feature", "Recovered", { rating: 9 })), 9);
assert.equal(broadcasts.ratingOf(record("h", "feature", "Receiving", { rating: 9 })), 9, "Long runners are rated as they go");
assert.match(broadcasts.readout(record("h2", "serial", "Receiving", { rating: 9 }), "serials", 0), /SIGNAL QUALITY <b>9<\/b> \/ 10 · SO FAR/);
assert.match(broadcasts.readout(record("h3", "serial", "Receiving"), "serials", 0), /AWAITING FULL SIGNAL/, "No rating yet: still pending");
const logged = { ...record("lg", "feature", "Recovered"), summary: "All my thoughts on it.", body: `:::note 30 / 11 / 2026 - New {#n-2}
A note stays in the entry.
:::` };
assert.deepEqual(broadcasts.summarySnippet(logged), { label: "SUMMARY", text: "All my thoughts on it." }, "The monitor shows the summary, not the notes");
assert.ok(broadcasts.summarySnippet({ summary: "x".repeat(400) }).text.length <= 218, "A long summary is a snippet");
assert.equal(broadcasts.summarySnippet({ summary: "No summary recorded." }), null, "The placeholder summary shows nothing");
assert.match(broadcasts.renderPage([logged]), /data-receiver-scan/, "SCAN finds broadcasts by title");
assert.equal(broadcasts.ratingOf(record("i", "feature", "Recovered", { rating: 12 })), null, "Out of 10");
// Standby (caught up, waiting for more) and signal lost (dropped); seasons for serials.
assert.equal(broadcasts.stateOf(record("sb", "serial", "Standby")), "standby");
assert.equal(broadcasts.stateOf(record("sl", "serial", "Signal Lost")), "lost");
assert.equal(broadcasts.ratingOf(record("sb2", "serial", "Standby", { rating: 9 })), 9, "Standby shows the rating so far");
assert.equal(broadcasts.seasonOf(record("se", "serial", "Standby", { season: "2" })).short, "S2");
assert.equal(broadcasts.seasonOf(record("arc", "serial", "Receiving", { season: "Egghead" })).short, "EGGHEAD ARC", "Long runners name their arc");
const runner = broadcasts.readout(record("op", "serial", "Receiving", { season: "Egghead", episodes: "1100" }), "serials", 0);
assert.match(runner, /EGGHEAD ARC · EP 1100<\/span><span class="receiver-bars" data-live/, "No total: no made-up fraction, a live signal instead");
assert.doesNotMatch(runner, /\/ \?/);
assert.match(broadcasts.readout(record("sb3", "serial", "Standby", { season: "2", episodes: "12 / 12", rating: 9 }), "serials", 0), /STANDBY[\s\S]*S2 · EP 12 \/ 12[\s\S]*SIGNAL QUALITY <b>9<\/b> \/ 10 · SO FAR/);
assert.match(broadcasts.readout(record("sb4", "serial", "Standby"), "serials", 0), /AWAITING NEXT TRANSMISSION/);
assert.equal(broadcasts.coverOf({ meta: { headerImage: "/media/h.webp" } }), "/media/h.webp", "The Studio picture (header image) reaches the monitor");
assert.equal(broadcasts.coverOf({ banner: "/b.png", headerImage: "/h.webp" }), "/b.png");
assert.equal(broadcasts.yearOf(record("j", "feature", "Recovered", { year: "2004" })), "2004");

// Two bands, oldest first along the dial; at open both rest on their first station, the first band tuned.
const list = [
  record("f-old", "feature", "Recovered", {}, "2026-01-01", "2026-02-01"),
  record("f-new", "feature", "Receiving", {}, "2026-03-01", "2026-03-02"),
  record("s-one", "serial", "Receiving", { episodes: "12 / 24" }, "2026-02-01", "2026-11-28")
];
const grouped = broadcasts.bandRecords(list);
assert.deepEqual(grouped.features.map((r) => r.id), ["f-old", "f-new"]);
assert.deepEqual(grouped.serials.map((r) => r.id), ["s-one"]);
assert.deepEqual(broadcasts.initialStation(list), { band: "features", index: 0 });
assert.deepEqual(broadcasts.initialStation(list.filter((r) => r.id === "s-one")), { band: "serials", index: 0 }, "No features: the serials band is tuned");
const page = broadcasts.renderPage(list);
assert.match(page, /data-band="features"[^>]*data-position="0"/, "Both bands start lined up at the left");
assert.match(page, /data-band="serials"[^>]*data-position="0"/);
assert.match(page, /data-band="features"[^>]*data-active/, "The first band is tuned in");
assert.match(page, /<template data-readout="0"[^>]*>[\s\S]*EP 12 \/ 24[\s\S]*AWAITING FULL SIGNAL/);
assert.match(broadcasts.renderPage([]), /NO SIGNAL/);
assert.match(broadcasts.readout(record("<x>", "feature", "Recovered", { rating: 8 }), "features", 0), /&lt;x&gt;[\s\S]*SIGNAL QUALITY <b>8<\/b> \/ 10/, "Titles are escaped");
assert.deepEqual(broadcasts.overviewSpecs(record("o", "serial", "Receiving", { episodes: "3", year: "2023" })).map((s) => s.label), ["BAND", "SIGNAL", "ORIGIN", "EPISODES", "QUALITY"]);

// Tuning: drag (snap and flick), wheel, click, arrows, Enter; static respects Reduced Motion.
const source = read("public/broadcasts.js");
for (const event of ["pointerdown", "pointermove", "pointerup", "wheel", "keydown", "click"]) assert.ok(source.includes(`addEventListener("${event}"`), `Tunes by ${event}`);
assert.match(source, /prefers-reduced-motion: reduce/);

// Registered as section 04 everywhere sections are listed; both readers draw the same receiver.
for (const file of ["static-app.js", "components/archive/sidebar.tsx"]) assert.match(read(file), /\{ id: "broadcasts", code: "04_BROADCASTS", label: "Recovered Broadcasts", icon: "broadcasts" \},\n  \{ id: "logs", code: "05_LOGS"/);
assert.match(read("lib/types.ts"), /"games" \| "broadcasts" \| "logs"/);
for (const file of ["lib/content.ts", "public/memory-state.js", "public/section-motion.js", "public/desktop-navigation.js", "public/pocket-index.js", "scripts/validate-content.mjs", "lib/studio.ts", "lib/inline-editing.ts"]) assert.ok(read(file).includes('"broadcasts"'), `${file} knows the section`);
assert.ok(read("static-app.js").includes("GestaltBroadcasts.renderPage(") || read("static-app.js").includes("broadcasts.renderPage(list"));
assert.ok(read("components/archive/section-page.tsx").includes("broadcasts.renderPage(records)"));
for (const file of ["static-app.js", "components/archive/record-content.tsx"]) assert.ok(read(file).includes("overviewSpecs("), `${file} shows the signal readout in the Overview`);
for (const file of ["scripts/prepare-pages.mjs", "lib/publish-paths.mjs"]) assert.ok(read(file).includes('"public/broadcasts.js"'));
assert.ok(read("index.html").includes('src="public/broadcasts.js'));

// The Studio writes only valid broadcast fields.
const route = read("app/api/studio/entry/route.ts");
assert.match(route, /Invalid broadcast band, year, season, episodes or rating\./);
assert.match(route, /broadcastKind: "\$\{payload\.broadcastKind === "serial" \? "serial" : "feature"\}"/);
assert.match(read("components/studio/inline-record-layout.tsx"), /broadcasts: \["Receiving", "Standby", "Recovered", "Signal Lost"\]/);
console.log("Broadcasts passed: band, state, episodes, rating out of 10, two oldest-first bands, tuned to latest, escaped readout, tuning inputs, section 04 everywhere, both readers, Studio fields validated.");
// The screen lights the receiver in its picture's colour (by Night), with the Dashboard's colour picker.
assert.ok(source.includes('receiver.style.setProperty("--screen-light-rgb"') && source.includes('monitor.dataset.state !== "lost"'), "The picture's colour lights the receiver; a lost signal gives none");
// The colour is the picture's own: a saturated red picture lights red, not grey.
const reds = Array.from({ length: 64 }, (_, i) => i % 2 ? [200, 30, 40, 255] : [235, 235, 235, 255]).flat();
const [rr, rg, rb] = broadcasts.averageColour(reds).split(" ").map(Number);
assert.ok(rr > rg * 1.6 && rr > rb * 1.6, "Colourful pixels carry the light, white ones barely count");
assert.match(broadcasts.renderPage([]), /<span class="receiver-bloom" aria-hidden="true"><\/span>/, "The picture glows from within the glass");
assert.match(read("app/globals.css"), /:root:not\(\[data-appearance="day"\]\) \.broadcast-receiver\[style\*="--screen-light-rgb"\] \.receiver-screen \{/, "Night only");
console.log("Broadcast light passed.");
assert.doesNotMatch(read("public/broadcasts.js"), /currentSrc/, "The light follows the picture being shown, never the one it replaces");
// The static export carries the broadcast fields at the top level, and the receiver reads either shape.
assert.match(read("scripts/export-static-records.mjs"), /data\.section === "broadcasts" \? \{ broadcastKind:[^}]*year:[^}]*season:[^}]*episodes:[^}]*rating:/, "The public site gets band, year, season, episodes and rating");
const flat = { id: "flat", title: "Flat", section: "broadcasts", status: "Recovered", broadcastKind: "serial", year: "2012", season: "Elbaph", episodes: "1156 / 1180", rating: 9 };
assert.equal(broadcasts.yearOf(flat), "2012"); assert.equal(broadcasts.ratingOf(flat), 9); assert.equal(broadcasts.kindOf(flat), "serials");
assert.equal(broadcasts.seasonOf(flat).short, "ELBAPH ARC"); assert.deepEqual(broadcasts.episodesOf(flat), { seen: 1156, total: 1180 });
console.log("Broadcast export passed.");
// No picture: a test card with the station's frequency and title, never a screen stuck on TUNING.
const cardPage = broadcasts.renderPage([record("nc", "feature", "Recovered")]);
assert.match(cardPage, /<span class="receiver-card" aria-hidden="true">[\s\S]*NO PICTURE ON FILE/);
assert.match(cardPage, /data-card-frequency="88\.0 FM" data-card-title="nc"/);
assert.ok(read("public/broadcasts.js").includes('screen.toggleAttribute("data-card", !src)'));
console.log("Broadcast test card passed.");

// A run of Broadcasts folds into one Recent Activity row (like a busy record), across days,
// named by their titles; the go-live filter is gone.
{
  const pocketIndex = createRequire(import.meta.url)("../public/pocket-index.js");
  const watched = (id, date) => ({ id: id + ":record", date, title: id.toUpperCase(), detail: "Serial", record: { id, section: "broadcasts" } });
  const feed = [watched("a", "2026-12-01"), watched("b", "2026-12-01"), watched("c", "2026-12-01"), watched("d", "2026-12-01"),
    { id: "log:record", date: "2026-11-30", title: "Log", record: { id: "log", section: "logs" } }, watched("e", "2026-11-29")];
  const rows = pocketIndex.condenseActivity(feed, 6);
  assert.deepEqual(rows.map((row) => row.id), ["a:record", "log:record"], "Broadcasts from different days are still one row");
  assert.equal(rows[0].more, 4);
  assert.deepEqual(rows[0].moreTitles, ["B", "C", "D", "E"], "The chip lists the stations, not their kind");
  const source = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.doesNotMatch(source("static-app.js") + source("components/archive/record-utils.ts") + source("public/broadcasts.js"), /onAir|liveFrom/, "No go-live filter left");
  console.log("Broadcasts fold in Recent Activity passed.");
}

// Broadcasts entries use the same note index and paper reader as Projects and Games, with two tabs.
{
  const source = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.match(source("static-app.js"), /record\?\.section === "games" \|\| record\?\.section === "projects" \|\| record\?\.section === "broadcasts";/);
  assert.match(source("components/archive/record-window.tsx"), /const noteDirectory = record\.section === "games" \|\| record\.section === "projects" \|\| record\.section === "broadcasts";/);
  for (const file of ["static-app.js", "components/archive/record-content.tsx"]) assert.match(source(file), /if \(record\.section === "broadcasts"\) \{\s*return \[\s*\{ key: "overview", label: "Overview" \},\s*\{ key: "notes", label: "Notes" \}\s*\];/, "Overview and Notes, no Change Log");
  console.log("Broadcasts note pages passed.");
}
