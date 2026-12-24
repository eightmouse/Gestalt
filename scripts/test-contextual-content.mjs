import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import ts from "typescript";
import { createContext, createElement, useContext, useEffect, useRef, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const require = createRequire(import.meta.url);
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
function functions(file, names) {
  const source = read(file);
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.JS);
  return names.map((name) => {
    const node = ast.statements.find((node) => ts.isFunctionDeclaration(node) && node.name?.text === name);
    assert.ok(node, `${file}: ${name} exists`);
    return node.getText(ast);
  }).join("\n");
}
function compile(source, globals = {}) {
  const context = vm.createContext({ exports: {}, require, useState, ...globals });
  vm.runInContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText, context);
  return context;
}
const common = ["getRecordContents", "recordMediaSources", "hasRecordAttachments", "contentOrdinal"];
const react = compile(`${functions("components/archive/record-utils.ts", ["metaText", "decodeTextBlock"])}\n${functions("components/archive/record-content.tsx", [...common, "getTextList", "SampleGrid", "AttachmentGrid", "RecordContentPanel", "RecordOverviewPage", "InlineVideo", "BuiltWith", "OverviewRecommendation", "recommendationText", "recommendationParagraphs"])}\n${functions("components/archive/side-window.tsx", ["SideRecommendation"])}\nexports.samples = SampleGrid; exports.attachments = AttachmentGrid; exports.overview = RecordOverviewPage; exports.sideRecommendation = SideRecommendation; exports.recommendationText = recommendationText; exports.Opener = RecommendationOpener;`, { noteInline: require("../public/note-inline.js"), recommendationFoldLength: 300, useContext, useEffect, useRef, RecommendationOpener: createContext({ open: false, onToggle() {} }) });
const staticContext = compile(functions("static-app.js", [...common, "textList", "textBlock", "escapeHtml", "normalizeContentKey", "renderSamplePage", "renderMediaPage", "renderTechnicalPage", "renderOverviewPage", "renderBuiltWith", "renderOverviewRecommendation", "recommendationShown", "recommendationParagraphs", "renderSideRecommendation"]), { state: { activeContent: "overview" }, recommendationFoldLength: 300 });
const base = { id: "fixture", title: "Fixture", section: "projects", banner: "/media/header.png", body: "", meta: {} };
const staticRecord = (record) => ({ ...record, ...record.meta });
const keys = (items) => Array.from(items, (item) => item.key);
for (const [meta, expected] of [
  [{}, ["overview", "notes"]],
  [{ technicalStack: " \n | " , samples: [" ", ""] }, ["overview", "notes"]],
  [{ technicalStack: ["TypeScript", "Next.js"] }, ["overview", "notes"]],
  [{ samples: ["/media/sample.png"] }, ["overview", "notes", "samples"]],
  [{ technicalStack: "TypeScript | Next.js", samples: "/media/a.png, /media/b.png" }, ["overview", "notes", "samples"]]
]) {
  const record = { ...base, meta };
  react.record = record;
  staticContext.record = staticRecord(record);
  for (const context of [react, staticContext]) {
    assert.deepEqual(keys(vm.runInContext("getRecordContents(record)", context)), expected);
    assert.equal(vm.runInContext("contentOrdinal(record, 0)", context), "01");
  }
  staticContext.state.activeContent = "samples";
  assert.equal(vm.runInContext("normalizeContentKey(record)", staticContext), expected.includes("samples") ? "samples" : "overview");
}
for (const section of ["logs", "games", "archive", "setup"]) {
  for (const attachments of [undefined, [], [" "], ["/media/attachment.png"]]) {
    const record = { ...base, section, meta: { attachments } };
    react.record = record;
    staticContext.record = staticRecord(record);
    const reactContents = vm.runInContext("getRecordContents(record)", react);
    const staticContents = vm.runInContext("getRecordContents(record)", staticContext);
    assert.equal(JSON.stringify(reactContents), JSON.stringify(staticContents), "Public navigation labels and keys match");
    if (section === "logs") {
      const hasAttachments = Boolean(attachments?.[0]?.trim());
      assert.deepEqual(keys(reactContents), hasAttachments ? ["notes", "attachments"] : ["notes"]);
      staticContext.state.activeContent = "overview";
      assert.equal(vm.runInContext("normalizeContentKey(record)", staticContext), "notes");
    }
  }
}
for (const kind of ["samples", "attachments"]) {
  for (const count of [0, 1, 2, 6, 8]) {
    const record = { ...base, meta: { [kind]: Array.from({ length: count }, (_, index) => `/media/${index}.png`) } };
    react.record = record;
    staticContext.record = staticRecord(record);
    assert.equal(JSON.stringify(vm.runInContext(`recordMediaSources(record, "${kind}")`, react)), JSON.stringify(vm.runInContext(`recordMediaSources(record, "${kind}")`, staticContext)));
    const component = kind === "samples" ? react.exports.samples : react.exports.attachments;
    const htmls = [renderToStaticMarkup(createElement(component, { record, prefix: "ATTACH", title: "ATTACHMENTS" })), vm.runInContext(kind === "samples" ? "renderSamplePage(record)" : "renderMediaPage(record)", staticContext)];
    for (const html of htmls) {
      assert.equal((html.match(/class="sample-terminal"/g) || []).length, Math.min(count, 6));
      assert.ok(!html.includes("Awaiting") && !html.includes("NO MEDIA") && !html.includes("NO CAPTURE"));
      assert.ok(!html.includes("disabled"));
      assert.ok(!html.includes("header.png"), "Header artwork is not an attachment or sample");
      assert.ok(!html.includes("media-alert-field"), "Attachments use a content-sized gallery, not an empty alert field");
    }
  }
}
react.record = base;
staticContext.record = staticRecord(base);
for (const html of [renderToStaticMarkup(createElement(react.exports.RecordContentPanel, { activeContent: "technical", record: base, noteSearchQuery: "" })), vm.runInContext("renderTechnicalPage(record)", staticContext)]) {
  assert.ok(!html.includes("Next.js"), "No fabricated project stack");
}
const studio = compile(`${functions("components/studio-client.tsx", ["getStudioContents"])}\nexports.contents = getStudioContents;`);
assert.deepEqual(keys(studio.exports.contents("projects")), ["technical", "overview", "notes", "samples"], "Studio retains empty authoring targets");
const bannerClass = (record) => record.banner ? "banner-frame" : "empty-banner";
Object.assign(react, {
  imageFraming: { recordHeadingArtwork: () => null },
  RecordBanner: ({ record }) => createElement("div", { className: bannerClass(record) }),
  ProgressMeter: () => null
});
Object.assign(staticContext, {
  window: {}, recordHeaderImage: () => "", recordMilestones: () => "",
  recordBanner: (record) => `<div class="${bannerClass(record)}"></div>`
});
for (const [section, banner, marker] of [["projects", "", null], ["projects", "/media/project.png", "banner-frame"], ["games", "", "empty-banner"]]) {
  const record = { ...base, section, banner, summary: "Overview copy.", progress: 55, milestones: [] };
  staticContext.record = record;
  for (const html of [renderToStaticMarkup(createElement(react.exports.overview, { record })), vm.runInContext("renderOverviewPage(record)", staticContext)]) {
    assert.equal(html.includes('class="empty-banner"'), marker === "empty-banner");
    assert.equal(html.includes('class="banner-frame"'), marker === "banner-frame");
    assert.match(html, /Overview copy\./, "Only the empty Project artwork panel is removed");
  }
}
// Built With and Recommendation live in the Overview, in both readers.
{
  const render = (record) => { staticContext.record = record; return [renderToStaticMarkup(createElement(react.exports.overview, { record })), vm.runInContext("renderOverviewPage(record)", staticContext)]; };
  const project = { ...base, section: "projects", banner: "", summary: "S", progress: 50, milestones: [] };
  for (const html of render({ ...project, meta: { technicalStack: "TypeScript | Next.js" }, technicalStack: "TypeScript | Next.js" })) {
    assert.ok(html.includes("// BUILT WITH") && html.includes("TypeScript") && html.includes("Next.js"), "A project's stack sits in its Overview");
    assert.ok(html.indexOf("// BUILT WITH") > html.indexOf("CURRENT PROGRESS"), "Under Current Progress");
  }
  for (const html of render({ ...project, meta: {} })) assert.ok(!html.includes("BUILT WITH"), "No stack, no section");
  const game = { ...base, section: "games", banner: "", summary: "S", progress: 50, milestones: [] };
  const long = "A long recommendation. ".repeat(30);
  for (const html of render({ ...game, meta: { recommendation: "Short and sweet." }, recommendation: "Short and sweet." })) {
    assert.ok(html.includes("// RECOMMENDATION") && html.includes("Short and sweet.") && !html.includes("data-folded") && !html.includes("Read more"), "A short recommendation shows in full");
  }
  for (const html of render({ ...game, meta: { recommendation: long }, recommendation: long })) {
    assert.ok(html.includes("data-folded") && html.includes("Read more") && html.includes('aria-expanded="false"') && html.includes("data-recommendation-open"), "A long recommendation folds, with Read more");
  }
  // Read more opens the whole of it in the side window, and says whether it is showing there.
  const longGame = { ...game, meta: { recommendation: long }, recommendation: long };
  staticContext.record = longGame;
  for (const html of [renderToStaticMarkup(createElement(react.exports.sideRecommendation, { record: longGame, text: react.exports.recommendationText(longGame) })), vm.runInContext("renderSideRecommendation(record)", staticContext)]) {
    assert.ok(html.includes("<h2>Fixture</h2>") && html.includes("// RECOMMENDATION") && html.includes(long.trim()) && !html.includes("data-folded") && !html.includes("Read more"), "The side window holds the whole recommendation, under the game's name");
  }
  staticContext.state.side = { view: "recommendation", id: longGame.id };
  assert.ok(vm.runInContext("renderOverviewPage(record)", staticContext).includes('aria-expanded="true"'));
  staticContext.state.side = { view: "recommendation", id: "another-game" };
  assert.ok(vm.runInContext("renderOverviewPage(record)", staticContext).includes('aria-expanded="false"'));
  staticContext.state.side = null;
  assert.ok(renderToStaticMarkup(createElement(react.exports.Opener.Provider, { value: { open: true, onToggle() {} } }, createElement(react.exports.overview, { record: longGame }))).includes('aria-expanded="true"'));
  const besideText = [renderToStaticMarkup(createElement(react.exports.Opener.Provider, { value: null }, createElement(react.exports.overview, { record: longGame }))), vm.runInContext("renderOverviewPage(record, true)", staticContext)];
  for (const html of besideText) assert.ok(html.includes(long.trim()) && !html.includes("Read more"), "Another game read in the side window shows its recommendation in full");
  for (const html of render({ ...game, meta: {} })) assert.ok(!html.includes("RECOMMENDATION") && !html.includes("stays pending"), "No recommendation, no section (no placeholder)");
  assert.deepEqual(keys(vm.runInContext("getRecordContents(record)", react).length ? (react.record = game, vm.runInContext("getRecordContents(record)", react)) : []), ["overview", "notes"], "Games: Overview and Notes only");
  const app = read("static-app.js"), styles = read("app/globals.css");
  assert.match(app, /if \(target\.dataset\.recommendationOpen !== undefined\) \{\s+toggleRecommendation\(\);/);
  for (const source of [app, styles, read("components/archive/record-window.tsx"), read("components/archive/record-content.tsx")]) assert.doesNotMatch(source, /recommendation-window|recommendation-close|RecommendationModal/, "The old window is gone");
  for (const name of [".update-history-window {", ".update-history-backdrop {", ".record-window.has-index-modal .record-layout {"]) assert.ok(styles.includes(name), "Update history keeps its styles");
}
const windowSource = read("components/archive/record-window.tsx");
assert.match(windowSource, /contents\.some\(\(item\) => item\.key === requestedContent\) \? requestedContent : logs \? "notes" : "overview"/, "Logs open Notes; other records settle a removed tab to Overview");
assert.doesNotMatch(read("app/globals.css"), /\.record-layout:has\(\.record-heading\.has-heading-banner\)\s+\.record-aside/, "Header artwork must not change Contents alignment or impose an empty navigation height");
console.log("Contextual content tests passed: empty tabs, stable numbering, real media only, bounded galleries, reader parity and preserved Studio controls.");
