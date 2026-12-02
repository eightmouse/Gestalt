import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { createElement, useEffect, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const postcss = createRequire(require.resolve("next/package.json"))("postcss");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
function functions(file, names) {
  const kind = file.endsWith("tsx") ? ts.ScriptKind.TSX : file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const ast = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, kind);
  return names.map((name) => {
    const node = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
    assert.ok(node, `${file}: ${name} exists`);
    return node.getText(ast);
  }).join("\n");
}
function compile(source, globals = {}) {
  const context = vm.createContext({ exports: {}, require, ...globals });
  vm.runInContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText, context);
  return context;
}
const names = ["timelineSectionLabel", "timelineSources", "groupTimelineItems", "foldTimelineDay", "timelineItemTitle"];
const policy = compile(functions("components/archive/timeline-utils.ts", names)).exports;
const staticContext = compile(functions("static-app.js", [...names, "renderTimelineRow", "renderTimelineResults", "timelineWindow", "changeTimelineSource", "readableDate", "recordStateKey", "escapeHtml"]));
const plain = (value) => JSON.parse(JSON.stringify(value));
const record = { id: "fixture", section: "logs", title: "Fixture", status: "Filed" };
const items = [
  { id: "a", kind: "note", content: "notes", date: "2026-10-22", title: "22 / 10 / 2026 - Fresh note", detail: "Fixture / Note 1", record },
  { id: "b", kind: "record", content: "overview", date: "2026-10-22", title: "Game updated", detail: "Play Log / Playing", record: { ...record, id: "game", section: "games", status: "Playing" } },
  { id: "c", kind: "record", content: "overview", date: "2026-10-20", title: "Older record updated", detail: "Field Note / Filed", record }
];
const before = JSON.stringify(items);
for (const source of ["all", "logs", "games", "projects", "invalid"]) {
  assert.deepEqual(plain(staticContext.groupTimelineItems(items, source)), plain(policy.groupTimelineItems(items, source)));
}
assert.deepEqual(plain(policy.groupTimelineItems(items)).map((group) => [group.date, group.items.map((item) => item.id)]), [["2026-10-22", ["a", "b"]], ["2026-10-20", ["c"]]]);
assert.deepEqual(plain(policy.timelineSources(items)), [{ id: "games", label: "Games", count: 1 }, { id: "logs", label: "Logs", count: 2 }]);
assert.deepEqual(plain(staticContext.timelineSources(items)), plain(policy.timelineSources(items)));
for (const title of ["22/10/2026 - A note", "22 / 10 / 2026: A note", "22/10/2026", "An undated title", "22/10/2026 | A note"]) {
  assert.equal(staticContext.timelineItemTitle({ ...items[0], title }), policy.timelineItemTitle({ ...items[0], title }));
}
assert.equal(policy.timelineItemTitle(items[0]), "Fresh note");
assert.equal(policy.timelineItemTitle(items[1]), "Game updated");
assert.equal(JSON.stringify(items), before, "Presentation does not reorder or edit archive content");

// A record's "updated" row steps aside when a same-day note from that record says what happened.
const noted = [items[0], { ...items[2], id: "dup", date: "2026-10-22", title: "Fixture updated" }];
for (const ctx of [policy, staticContext]) assert.deepEqual(plain(ctx.groupTimelineItems(noted)).map((g) => g.items.map((i) => i.id)), [["a"]]);
// Busy days fold: four or more from one section keep the newest and fold the rest.
const busy = Array.from({ length: 5 }, (_, n) => ({ ...items[0], id: `b${n}`, record: { ...record, id: `r${n}`, section: "broadcasts" } })).concat([{ ...items[1], id: "g" }]);
for (const ctx of [policy, staticContext]) {
  const rows = plain(ctx.foldTimelineDay(busy));
  assert.deepEqual(rows.map((row) => row.item ? row.item.id : `fold:${row.fold.section}:${row.fold.items.length}`), ["b0", "fold:broadcasts:4", "g"]);
}
assert.ok(plain(policy.foldTimelineDay(items.slice(0, 2))).every((row) => row.item), "Quiet days never fold");
assert.ok(policy.timelineSources(busy).some((source) => source.id === "broadcasts"), "Broadcasts is a source");
for (const ctx of [policy, staticContext]) {
  const shown = ctx.groupTimelineItems(noted).reduce((sum, group) => sum + group.items.length, 0);
  assert.equal(ctx.timelineSources(noted).reduce((sum, source) => sum + source.count, 0), shown, "The source chips add up to All");
}

const dates = compile(functions("components/archive/record-utils.ts", ["formatReadableDate"])).exports;
const react = compile(`${functions("components/archive/timeline-window.tsx", ["TimelineWindow", "timelineStateKey"])}\nexports.Window = TimelineWindow;`, {
  ...policy, ...dates, useEffect, useRef, useState
});
const keyboard = compile(`${functions("components/archive/timeline-window.tsx", ["TimelineWindow", "timelineStateKey"])}\nexports.Window = TimelineWindow;`, {
  ...policy, ...dates, useEffect() {}, useRef: () => ({ current: null }), useState: (value) => [value, () => {}]
});
let closed = 0;
const windowElement = keyboard.exports.Window({ items, onClose() { closed++; }, onOpenRecord() {} });
for (const change of [{ key: "Enter" }, { defaultPrevented: true }, { repeat: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true }, { nativeEvent: { isComposing: true } }]) {
  windowElement.props.onKeyDown({ key: "Escape", nativeEvent: {}, preventDefault() { assert.fail("Unrelated or consumed keys stay native"); }, stopPropagation() {}, ...change });
}
assert.equal(closed, 0);
let prevented = false, stopped = false;
windowElement.props.onKeyDown({ key: "Escape", nativeEvent: {}, preventDefault() { prevented = true; }, stopPropagation() { stopped = true; } });
assert.equal(closed, 1, "Escape closes the React timeline just as it does on Pages");
assert.ok(prevented && stopped, "Closing cannot also trigger a background shortcut");
assert.match(functions("static-app.js", ["syncRecordFocus"]), /\.timeline-window/, "Pages reuses the same bounded focus helper");
for (const values of [[], items, [{ ...items[0], title: '<img src=x onerror="bad()">', detail: "Private-looking <script> text", record: { ...record, id: 'quote" onclick="bad()' } }]]) {
  staticContext.getTimelineItems = () => values;
  staticContext.state = { timelineOpen: true, timelineSource: "all" };
  const htmls = [
    renderToStaticMarkup(createElement(react.exports.Window, { items: values, onClose() {}, onOpenRecord() {} })),
    staticContext.timelineWindow()
  ];
  for (const html of htmls) {
    assert.equal((html.match(/class="timeline-registration" aria-hidden="true"/g) || []).length, 1, "Both readers have one decorative time register");
    assert.match(html, /role="dialog" aria-modal="true" tabindex="-1"/, "Both timelines announce and focus the active window");
    assert.equal((html.match(/class="timeline-day"/g) || []).length, new Set(values.map((item) => item.date)).size);
    assert.ok(html.includes(`Showing ${values.length} of ${values.length} recent signals`));
    assert.ok(html.includes('aria-controls="timeline-results"'));
    assert.ok(html.includes('class="timeline-filters" role="group" aria-label="Source"') && html.includes('aria-pressed="true"'), "Sources are chips, the current one pressed");
    assert.ok(!html.includes("<select"), "No dropdown");
    assert.ok(!html.includes('<img src=x') && !html.includes('<script>'));
    assert.ok(!html.includes('id="quote" onclick="bad()"'));
    if (!values.length) assert.ok(html.includes("No signals in this view."));
    if (values === items) {
      assert.ok(html.indexOf("Fresh note") < html.indexOf("Game updated"));
      assert.ok(html.indexOf("Game updated") < html.indexOf("Older record updated"));
      assert.ok(!html.includes("22 / 10 / 2026 - Fresh note"), "Group date is not repeated in a note title");
    }
  }
}
staticContext.getTimelineItems = () => items;
staticContext.state = { timelineOpen: true, timelineSource: "all" };
class Node {
  innerHTML = "unchanged";
  scrollTop = 120;
  closest() { return this; }
}
const results = new Node();
staticContext.HTMLElement = Node;
staticContext.root = { querySelector: () => results };
staticContext.changeTimelineSource("games");
assert.equal(staticContext.state.timelineSource, "games");
assert.equal(results.scrollTop, 0);
assert.ok(results.innerHTML.includes("Game updated") && !results.innerHTML.includes("Fresh note"));
assert.ok(results.innerHTML.includes("Showing 1 of 3 recent signals"));
const filtered = results.innerHTML;
staticContext.changeTimelineSource("invalid");
assert.equal(results.innerHTML, filtered, "Invalid values cannot change the view");
staticContext.state.timelineOpen = false;
staticContext.changeTimelineSource("all");
assert.equal(results.innerHTML, filtered, "Closed windows do no filter work");
assert.ok(!functions("static-app.js", ["changeTimelineSource"]).includes("render();"), "Filtering does not rebuild or reopen the public shell");
assert.match(functions("static-app.js", ["openTimeline"]), /state\.timelineSource = "all"/);
const timelineRecords = Array.from({ length: 40 }, (_, index) => ({
  ...record, id: `fixture-${index}`, title: `Fixture ${index}`, updated: "2026-10-22", priority: index,
  body: "body", type: "Field Note"
}));
let reads = 0, datesRead = 0;
const timelineFixture = {
  records: timelineRecords,
  activityDate(value) { datesRead++; return value.updated; },
  noteEntries() { reads++; return []; },
};
const pagesCache = compile(`let cachedTimeline;\n${functions("static-app.js", ["getTimelineItems"])}`, timelineFixture);
const localCache = compile(`const timelineByRecords = new WeakMap();\n${functions("components/archive/search-utils.ts", ["getTimelineItems"])}`, timelineFixture).exports;
assert.equal(reads, 0, "Closed timelines don't build a cache on startup");
const pagesItems = pagesCache.getTimelineItems();
const localItems = localCache.getTimelineItems(timelineRecords);
assert.equal(reads, 80);
assert.equal(datesRead, 80, "Each record's activity date is read once per build");
assert.equal(pagesItems.length, 40, "Forty signals fit under the cap");
for (const file of ["static-app.js", "components/archive/search-utils.ts"]) assert.match(read(file), /\.slice\(0, 96\);/, "The tape holds the 96 most recent signals (busy days fold, so it stays short)");
assert.deepEqual(plain(pagesItems), plain(localItems));
assert.equal(pagesCache.getTimelineItems(), pagesItems, "Pages filters and reopens reuse the bounded slice");
assert.equal(localCache.getTimelineItems(timelineRecords), localItems);
assert.equal(reads, 80, "Repeated reads avoid reparsing the archive");
const saved = [{ ...timelineRecords[0], title: "Saved title" }, ...timelineRecords.slice(1)];
assert.equal(localCache.getTimelineItems(saved)[0].title, "Saved title updated", "Replacing saved records invalidates the local cache");
assert.equal(reads, 120);
assert.ok(!read("app/globals.css").includes(".timeline-metrics"), "Retired counter-card styles are removed");
assert.ok(!read("components/archive/timeline-window.tsx").includes("motion.article"), "CSS owns the same single entrance in both readers");
const sheet = postcss.parse(read("app/globals.css"));
for (const name of ["timeline-arrive", "timeline-register-line", "timeline-register-spine", "timeline-register-ticks", "timeline-ink-arrive"]) {
  const frames = sheet.nodes.find((node) => node.name === "keyframes" && node.params === name);
  assert.ok(frames, `${name} exists`);
  frames.walkDecls((decl) => assert.ok(["opacity", "transform"].includes(decl.prop), `${name} does not animate masks, filters or layout`));
}
const animated = [];
sheet.walkDecls("animation", (decl) => { if (decl.value.startsWith("timeline-")) animated.push(decl); });
assert.equal(animated.length, 7);
for (const decl of animated) {
  assert.ok(!decl.value.includes("infinite"), "The opening stops by itself");
  assert.ok(!/timeline-(day|list)|timeline-results/.test(decl.parent.selector), "Filtered contents do not own entrance animations");
  assert.ok(decl.value.endsWith("backwards"), "Finished entrances retain no forward animation layer");
}
const registration = sheet.nodes.find((node) => node.selector === ".timeline-registration");
assert.ok(registration.nodes.some((node) => node.prop === "pointer-events" && node.value === "none"));
const reduced = sheet.nodes.find((node) => node.name === "media" && node.params === "(prefers-reduced-motion: reduce)" && node.nodes.some((child) => child.selector === ".timeline-registration"));
assert.ok(reduced, "Reduced motion removes the register and all staged entrance animations");
assert.ok(reduced.nodes.some((node) => node.selector?.includes(".timeline-window > .timeline-body") && node.nodes.some((decl) => decl.prop === "animation" && decl.value === "none")));
// An entry opened from the Timeline hides it at once and brings it back, as it was, when the entry closes.
{
  const pages = read("static-app.js");
  assert.ok(pages.includes("? { source: state.timelineSource, scroll: ") && pages.includes("folds: [...timelineNode.querySelectorAll(\".timeline-fold details\")]"), "Pages remembers the filter, scroll and open folds");
  assert.ok(pages.includes("if (priorTimeline && !priorSearch) restoreTimeline(priorTimeline);"), "Closing the entry restores the Timeline");
  for (const fn of ["openSection", "openHome", "openRoadmap"]) assert.ok(functions("static-app.js", [fn]).includes("state.timelineReturn = null;"), `${fn} forgets the Timeline`);
  const studio = read("components/archive-os.tsx");
  assert.ok(studio.includes("inert={timelineBehind && panelOpen}") && studio.includes("behind={timelineBehind && panelOpen}"), "The Studio keeps the Timeline open behind the entry, inert");
  assert.ok(/setTimelineBehind\(true\);\s+openRecord\(record, content\);/.test(studio), "Opening from the Timeline hides it instead of fading it out over the entry");
  assert.ok(studio.includes("const timelineItems = timelineOpen || timelineBehind ? getTimelineItems(archiveRecords) : [];"), "The Studio keeps the signals while the Timeline waits behind an entry (no empty tape on return)");
  {
    const presence = studio.slice(studio.indexOf('key="timeline-backdrop"') - 400, studio.indexOf('key="timeline-backdrop"'));
    const afterPresence = studio.slice(studio.indexOf('key="timeline-backdrop"'));
    assert.ok(presence.includes("<AnimatePresence>") && afterPresence.indexOf("</AnimatePresence>") < afterPresence.indexOf("<TimelineWindow"), "Only the backdrop fades out: the window closes at once, before the blur lifts");
  }
  assert.ok(read("app/globals.css").includes(".timeline-window[data-behind] { z-index: 44; pointer-events: none; }"), "Behind sits under the entry backdrop (45), untouchable");
  assert.ok(functions("static-app.js", ["removeReadingWindows"]).includes("state.timelineReturn && node.hasAttribute(\"data-behind\")"), "Pages keeps the waiting Timeline when the entry window is drawn");
  assert.ok(functions("static-app.js", ["restoreTimeline"]).includes("node.removeAttribute(\"data-behind\"); node.inert = false;"), "Closing the entry uncovers it instead of rebuilding it");
  // Coming back is a resume, not a second opening: both readers mark it, and the mark stops every entrance.
  assert.ok(functions("static-app.js", ["restoreTimeline"]).includes('node.setAttribute("data-resumed", "");'));
  const resumedRule = sheet.nodes.find((node) => node.selector?.startsWith(".timeline-window[data-resumed]"));
  assert.ok(resumedRule && resumedRule.nodes.some((decl) => decl.prop === "animation" && decl.value === "none"));
  for (const part of ["> .window-bar > span", "> .timeline-toolbar", "> .timeline-body", ".timeline-registration i"]) assert.ok(resumedRule.selector.includes(part), `Resumed skips ${part}`);
}
console.log("Timeline checks passed: shared finite entrance, motion fallback, grouping/filter parity, stable chronology, escaping, empty states and non-replaying static updates.");
