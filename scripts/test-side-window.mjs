import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import archiveSearch from "../public/archive-search.js";
import noteInline from "../public/note-inline.js";
import motion from "../public/record-motion.js";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// The picker: older notes first by date, then any other entry or note by the palette's own matching.
const id = (letter) => "n-" + letter.repeat(32);
const notes = [
  { id: id("a"), title: "01 / 12 / 2026 - Oldest", body: "One." },
  { id: id("b"), title: "20 / 12 / 2026 - Newest", body: "Two." },
  { id: id("c"), title: "10 / 12 / 2026 - Middle", body: "Three." },
  { id: id("d"), title: "11 / 12 / 2026 - Empty", body: "  " },
  { title: "No date", body: "Four." }
];
assert.deepEqual(archiveSearch.listNotes(notes).map((note) => note.title), ["Newest", "Middle", "Oldest", "No date"], "Newest first, undated last, blank notes left out");
assert.deepEqual(archiveSearch.listNotes(notes, { open: 1 }).map((note) => note.title), ["Middle", "Oldest", "No date"], "The note already open is not offered again");
assert.deepEqual(archiveSearch.listNotes(notes).map((note) => note.index), [1, 2, 0, 4], "Rows keep the note's place in the entry");
assert.deepEqual(archiveSearch.listNotes([notes[0], { ...notes[1], id: id("a") }]).map((note) => note.id), [undefined, undefined], "A repeated id is never used to find a note");
assert.equal(archiveSearch.listNotes([{ title: "Current note", body: "Text" }], { title: "Entry" })[0].title, "Entry");

const records = [
  { id: "game", section: "games", title: "First game", type: "Play Log", status: "Playing", updated: "2026-12-20", summary: "", body: `:::note 20 / 12 / 2026 - Lantern road {#${id("a")}}\nText.\n:::` },
  { id: "other", section: "games", title: "Second game", type: "Play Log", status: "Playing", updated: "2026-12-01", summary: "", body: "" }
];
const notesFor = (record) => noteInline.parseNotes(record.body);
assert.deepEqual(archiveSearch.find(records, "  ", notesFor), []);
const found = archiveSearch.find(records, "lantern", notesFor);
assert.equal(found.length, 1);
assert.ok(JSON.stringify(found[0]).includes(id("a")), "A match on a note leads to that note");
assert.equal(archiveSearch.find(records, "game", notesFor, 1).length, 1);

// Under the notes: what was opened last, without the open entry, system records or anything gone.
const filed = ["game", "a", "b", "c", "d", "sys"].map((name) => ({ id: name, section: name === "sys" ? "system" : "games", title: name }));
const recentIds = (without, ids) => archiveSearch.recentEntries(filed, without, ids).map((record) => record.id);
assert.deepEqual(recentIds("game", ["game", "sys", "a", "gone", "b"]), ["a", "b"]);
assert.deepEqual(recentIds("game", ["a", "b", "game", "c", "d"]), ["a", "b", "c", "d"], "Up to four, newest first");
assert.deepEqual(recentIds("game", ["game"]), [], "Nothing to list, nothing listed");
const many = Array.from({ length: 20 }, (_, index) => ({ index }));
assert.equal(archiveSearch.foldNotes(many, { followed: true }).length, 4, "A long list of notes leaves room for the entries under it");
assert.equal(archiveSearch.foldNotes(many, { followed: true, all: true }).length, 20);
assert.equal(archiveSearch.foldNotes(many).length, 20, "With nothing under it, nothing is held back");
assert.equal(archiveSearch.foldNotes(many.slice(0, 5), { followed: true }).length, 5, "Never folded to hide one row");

// Placement, focus and Escape.
class Events {
  listeners = new Map();
  addEventListener(name, fn) { this.listeners.set(name, fn); }
  removeEventListener(name, fn) { if (this.listeners.get(name) === fn) this.listeners.delete(name); }
}
function stage({ natural = 1120, beside = 998, wide = true, reduced = false } = {}) {
  const doc = Object.assign(new Events(), { body: {} });
  const attributes = () => ({ values: new Map(), setAttribute(name, value) { this.values.set(name, value); }, removeAttribute(name) { this.values.delete(name); }, getAttribute(name) { return this.values.get(name) ?? null; }, hasAttribute(name) { return this.values.has(name); } });
  const desk = attributes();
  const windowNode = (inside) => Object.assign(new Events(), attributes(), {
    parentNode: desk, isConnected: true, hidden: false, inert: false, moves: [],
    contains(item) { return item === this || inside.includes(item); }, animate(frames, options) { this.moves.push({ frames, options }); },
    focus() { doc.activeElement = this; }, querySelectorAll: () => []
  });
  const editor = { isConnected: true, focus() { doc.activeElement = editor; } };
  const find = {};
  const main = windowNode([editor]), side = windowNode([find]);
  Object.defineProperty(main, "offsetWidth", { get: () => desk.values.get("data-side-window") === "beside" ? size.beside : size.natural });
  main.getBoundingClientRect = () => desk.values.get("data-side-window") === "beside" ? { left: 21, width: size.beside } : { left: 208, width: size.natural };
  side.getBoundingClientRect = () => ({ left: 1035, width: 480 });
  const size = { natural, beside, wide };
  const host = Object.assign(new Events(), { document: doc, getComputedStyle: () => ({ getPropertyValue: () => "1" }),
    matchMedia: (query) => ({ matches: query.includes("reduced-motion") ? reduced : size.wide }) });
  doc.activeElement = editor;
  return { doc, desk, main, side, host, size, editor, find };
}
const key = (values = {}) => ({ key: "Escape", prevented: false, stopped: false, preventDefault() { this.prevented = this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, ...values });

{
  const { doc, desk, main, side, host, size, editor, find } = stage();
  let closed = 0;
  const release = motion.bindSideWindow(side, main, { onClose: () => closed++ }, host);
  assert.equal(desk.getAttribute("data-side-window"), "beside");
  assert.equal(main.inert, false, "Both windows can be used");
  assert.deepEqual([main.getAttribute("aria-modal"), side.getAttribute("aria-modal")], ["false", "false"], "Neither of two open windows is modal");
  assert.equal(doc.activeElement, editor, "Opening does not take the caret out of the editor by itself");
  assert.equal(main.moves.length, 1); assert.equal(side.moves.length, 1);

  doc.activeElement = find;
  const pressed = key();
  side.listeners.get("keydown")(pressed);
  assert.deepEqual([closed, pressed.prevented, pressed.stopped], [1, true, true], "Escape in the side window closes it and goes no further");
  side.listeners.get("keydown")(key({ isComposing: true }));
  side.listeners.get("keydown")(key({ defaultPrevented: true }));
  assert.equal(closed, 1);
  doc.listeners.get("keydown")(key({ target: editor }));
  assert.equal(closed, 1, "Escape in the entry is the entry's own");
  doc.listeners.get("keydown")(key({ target: doc.body }));
  assert.equal(closed, 2);
  doc.listeners.get("keyup")({ type: "keyup", key: "Escape" });

  doc.activeElement = editor; size.beside = 400;
  host.listeners.get("resize")();
  assert.equal(desk.getAttribute("data-side-window"), "over", "Too narrow for two: over the entry, not squeezed");
  assert.equal(main.inert, true);
  assert.equal(side.getAttribute("aria-modal"), "true");
  assert.equal(doc.activeElement, side, "The caret does not stay behind the side window");
  size.beside = 998; host.listeners.get("resize")();
  assert.equal(main.inert, false);

  release();
  assert.equal(desk.hasAttribute("data-side-window"), false);
  assert.equal(main.getAttribute("aria-modal"), "true");
  assert.equal(doc.activeElement, editor, "Closing returns to where the writing was");
  assert.equal(side.listeners.size + doc.listeners.size + host.listeners.size, 0);
}
{
  const { desk, main, side, host } = stage({ wide: false });
  motion.bindSideWindow(side, main, { onClose() {} }, host);
  assert.equal(desk.getAttribute("data-side-window"), "over", "Handheld always opens it over the entry");
}
{
  const { desk, main, side, host } = stage({ natural: 485, beside: 485 });
  motion.bindSideWindow(side, main, { onClose() {} }, host);
  assert.equal(desk.getAttribute("data-side-window"), "beside", "A field paper is narrow by nature and keeps its own width");
}
{
  const { main, side, host } = stage({ reduced: true });
  motion.bindSideWindow(side, main, { onClose() {} }, host);
  assert.equal(main.moves.length + side.moves.length, 0, "Reduced Motion does not slide");
}
{
  const { main, side, host } = stage();
  motion.bindSideWindow(side, main, { onClose() {}, still: true }, host);
  assert.equal(main.moves.length + side.moves.length, 0, "A redraw or restore puts it back without moving");
}

{
  // On top, then minimized and restored: the entry must not come back unusable.
  const { doc, desk, main, side, host } = stage({ beside: 400 });
  const release = motion.bindSideWindow(side, main, { onClose() {} }, host);
  assert.equal(side.hasAttribute("data-over"), true);
  main.hidden = side.hidden = true; doc.activeElement = doc.body;
  release();
  assert.equal(main.inert, false, "Minimizing the pair does not leave the entry inert");
  assert.equal(main.getAttribute("aria-modal"), "true");
  assert.equal(desk.hasAttribute("data-side-window"), false);
  assert.equal(side.hasAttribute("data-over"), true, "A minimized window still says it sat on top");
  assert.equal(doc.activeElement, doc.body, "The focus is left to the tray");
}
{
  const { doc, main, side, host, size, editor } = stage();
  const release = motion.bindSideWindow(side, main, { onClose() {} }, host);
  const title = { isConnected: true, focus() { doc.activeElement = title; } };
  const inside = main.contains;
  main.contains = function (item) { return item === title || inside.call(this, item); };
  title.focus(); main.listeners.get("focusin")({ target: title });
  size.beside = 400; host.listeners.get("resize")();
  assert.equal(doc.activeElement, side);
  release();
  assert.equal(doc.activeElement, title, "The focus returns to the field last used, not the one at opening");
  assert.notEqual(doc.activeElement, editor);
  assert.equal(main.listeners.size, 0);
}
{
  // Escape held down: its repeats stop at the side window until the key is let go.
  const { doc, main, side, host, editor } = stage();
  const release = motion.bindSideWindow(side, main, { onClose() {} }, host);
  doc.listeners.get("keydown")(key({ target: editor }));
  release();
  const repeat = key({ repeat: true });
  doc.listeners.get("keydown")({ ...repeat, type: "keydown", preventDefault() { repeat.prevented = true; } });
  assert.equal(repeat.prevented, true);
  doc.listeners.get("keyup")({ type: "keyup", key: "Escape" });
  assert.equal(doc.listeners.size, 0, "The next press is a new one");
}

// The button says the same in both readers, and it never takes the caret from the editor.
function declaration(file, name, kind) {
  const ast = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, kind);
  const node = ast.statements.find((item) => ts.isFunctionDeclaration(item) && item.name?.text === name);
  assert.ok(node, `${name} exists in ${file}`);
  return node.getText(ast);
}
const pages = vm.createContext({ state: { side: null }, pocketIcon: () => "" });
vm.runInContext(declaration("static-app.js", "sideWindowButton", ts.ScriptKind.JS), pages);
const react = declaration("components/archive/record-link-control.tsx", "SideWindowButton", ts.ScriptKind.TSX);
for (const [side, label, pressed] of [[null, "Open beside", "false"], [{ view: "picker" }, "Close side window", "true"]]) {
  pages.state.side = side;
  const html = vm.runInContext("sideWindowButton()", pages);
  assert.ok(html.includes(`aria-label="${label}"`) && html.includes(`aria-pressed="${pressed}"`) && html.includes("data-side-toggle"));
  assert.ok(react.includes(`"${label}"`));
}
assert.match(react, /data-side-toggle/);
assert.match(react, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\}/);
assert.equal(read("static-app.js").match(/\bsideWindowButton\(\)/g).length, 3, "Both kinds of entry window have the button");
assert.equal(read("components/archive/record-window.tsx").match(/<SideWindowButton /g).length, 2);

// What was just opened is never left underneath: on top, the side window goes; beside, it stays.
const pagesRule = declaration("static-app.js", "openRecord", ts.ScriptKind.JS).match(/if \((state\.selectedId !== record\.id[^\n]*)\) state\.side = null;/)?.[1];
assert.ok(pagesRule);
const drops = (selected, over) => vm.runInNewContext(pagesRule, { state: { selectedId: selected }, record: { id: "game" }, sideNode: { hasAttribute: () => over } });
assert.deepEqual([drops("game", false), drops("game", true), drops("other", false)], [false, true, true]);
assert.equal(Boolean(vm.runInNewContext(pagesRule, { state: { selectedId: "game" }, record: { id: "game" }, sideNode: null })), false);
const studioRule = read("components/archive-os.tsx").match(/if \((selectedId !== record\.id[^\n]*)\) setSide\(null\);/)?.[1];
assert.ok(studioRule);
const studioDrops = (selectedId, over) => Boolean(vm.runInNewContext(studioRule, { selectedId, record: { id: "game" }, shellRef: { current: { querySelector: (selector) => { assert.match(selector, /\[data-over\]/); return over ? {} : null; } } } }));
assert.deepEqual([studioDrops("game", false), studioDrops("game", true), studioDrops("other", false)], [false, true, true]);

// Restored underneath the side window: the public reader still holds the focus trap of the entry.
assert.match(declaration("static-app.js", "syncRecordFocus", ts.ScriptKind.JS), /\.record-window:not\(\[hidden\]\):is\(:not\(\[inert\]\), :has\(~ \.side-window\[data-over\]:not\(\[hidden\]\)\)\)/);
for (const over of [true, false]) {
  let focused;
  const control = { focus: () => { focused = "entry"; } };
  const context = vm.createContext({ state: { selectedId: "game" }, window: {}, recordBackdrop: () => "", syncRecordWindowChrome() {}, render: assert.fail,
    minimizedRecordWindow: { id: "game", node: { isConnected: true, insertAdjacentHTML() {}, querySelector: () => control } },
    sideNode: { hasAttribute: () => over, focus: () => { focused = "side"; } } });
  vm.runInContext(`${declaration("static-app.js", "restoreRecord", ts.ScriptKind.JS)}\nrestoreRecord()`, context);
  assert.equal(focused, over ? "side" : "entry", "Restoring focuses the window on top");
}

// A one-note log opens on its note from the picker, and on its overview from the link under the title.
const sideWindow = { querySelector: () => ({ scrollTop: 0, focus() {} }), focus() {} };
const remembered = [];
const show = vm.createContext({ state: {}, sideNode: sideWindow, pocket: undefined, records: [{ id: "log", section: "logs", body: "One field note." }],
  window: { GestaltArchiveSearch: { ...archiveSearch, rememberRecent: (entry) => remembered.push(entry) } }, sideNotesFor: notesFor, syncSideView() {}, syncRecommendationToggle() {}, closeSideWindow() {}, syncImageLightbox() {} });
vm.runInContext(["showInSide", "handleSideClick"].map((name) => declaration("static-app.js", name, ts.ScriptKind.JS)).join("\n"), show);
const clickOn = (link) => {
  show.state.side = { view: "picker", query: "", scroll: 0 };
  show.target = { closest: (selector) => selector === "[data-side-open]" ? { dataset: { sideOpen: "entry", sideId: "log" }, matches: () => link } : null };
  vm.runInContext("handleSideClick(target)", show);
  return show.state.side.view;
};
assert.equal(clickOn(false), "note");
assert.equal(clickOn(true), "entry", "The entry link shows the overview");
assert.deepEqual(remembered, ["log", "log"], "An entry read here counts as recently opened");
show.records.push({ id: "sys", section: "system", body: "" });
vm.runInContext('showInSide({ view: "entry", id: "sys" }); showInSide({ view: "picker" })', show);
assert.equal(remembered.length, 2, "System records and the picker do not");

// The public reader's picker: notes, then recent entries; only matches once something is typed.
{
  const context = vm.createContext({ state: { side: { query: "" } }, records: [], sideNotesFor: () => notes, mainNoteIndex: () => -1, escapeHtml: String,
    selectedRecord: () => ({ id: "game", title: "Game" }), window: { GestaltArchiveSearch: { ...archiveSearch, recentEntries: () => context.recent, find: () => [] } }, recent: [] });
  vm.runInContext(["renderSidePicker", "sideNoteRows"].map((name) => declaration("static-app.js", name, ts.ScriptKind.JS)).join("\n"), context);
  const picker = () => vm.runInContext("renderSidePicker()", context);
  assert.ok(!picker().includes("RECENT ENTRIES"), "No recent entries, no heading");
  context.recent = [{ id: "other", title: "Second game", type: "Play Log", status: "Playing" }];
  assert.ok(picker().indexOf("// RECENT ENTRIES") > picker().indexOf("// NOTES IN THIS ENTRY"));
  assert.ok(picker().includes('data-side-open="entry" data-side-id="other"') && picker().includes("Play Log / Playing"));
  context.sideNotesFor = () => Array.from({ length: 9 }, (_, index) => ({ title: `0${index + 1} / 12 / 2026 - Note`, body: "Text" }));
  assert.ok(picker().includes("Show all 9 notes") && picker().match(/data-side-open="note"/g).length === 4);
  context.state.side.all = true;
  assert.ok(!picker().includes("Show all") && picker().match(/data-side-open="note"/g).length === 9);
  context.state.side.query = "second";
  assert.ok(!picker().includes("RECENT ENTRIES") && !picker().includes("NOTES IN THIS ENTRY"));
}

// Read more: opens the recommendation, replaces what is there, and closes it again.
{
  const steps = [];
  const context = vm.createContext({ state: { side: null }, selectedRecord: () => ({ id: "game" }), closeSideWindow: () => steps.push("close"), openSideWindow: (target) => steps.push(`open ${target.view} ${target.id}`), showInSide: (target) => steps.push(`replace ${target.view} ${target.id}`) });
  vm.runInContext(["recommendationShown", "toggleRecommendation"].map((name) => declaration("static-app.js", name, ts.ScriptKind.JS)).join("\n"), context);
  for (const side of [null, { view: "note", id: "game" }, { view: "recommendation", id: "game" }]) { context.state.side = side; vm.runInContext("toggleRecommendation()", context); }
  assert.deepEqual(steps, ["open recommendation game", "replace recommendation game", "close"]);
}

// Read-only, and the address stays with the entry.
const studioSide = read("components/archive/side-window.tsx");
assert.doesNotMatch(studioSide, /fetch\(|localStorage|onEdit|location\.|history\./);
const staticSide = ["openSideWindow", "closeSideWindow", "showInSide", "syncSideView", "handleSideClick"].map((name) => declaration("static-app.js", name, ts.ScriptKind.JS)).join("\n");
assert.doesNotMatch(staticSide, /location\.|history\.|openRecord\(|selectedId\s*=/);
console.log("Side window checks passed: picker order and matching, placement, focus, Escape, Reduced Motion and both readers' button.");
