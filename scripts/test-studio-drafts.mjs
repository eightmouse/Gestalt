import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// A stale Studio draft must never overwrite newer work (2026-12-03: an old Gestalt draft from before
// 27 Nov was restored and saved over 25 release notes).
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const source = read("components/studio-client.tsx");
const ast = ts.createSourceFile("studio.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const code = ["studioDraftBase", "draftMatchesRecord"].map((name) => {
  const node = ast.statements.find((statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === name);
  assert.ok(node, `${name} exists`);
  return node.getText(ast).replace(/^export /, "");
}).join("\n");
const context = vm.createContext({ exports: {} });
vm.runInContext(ts.transpileModule(`${code}\nexports.studioDraftBase = studioDraftBase; exports.draftMatchesRecord = draftMatchesRecord;`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
const { studioDraftBase, draftMatchesRecord } = context.exports;

const record = { updated: "2026-12-02", body: ":::note A\nOne\n:::\n\n:::note B\nTwo\n:::" };
const base = studioDraftBase(record);
assert.equal(base, studioDraftBase({ ...record }), "Same entry, same fingerprint");
assert.notEqual(base, studioDraftBase({ ...record, body: record.body + "\n" }), "Any change to the text changes it");
assert.notEqual(base, studioDraftBase({ ...record, updated: "2026-12-03" }), "A new date changes it");

assert.equal(draftMatchesRecord({ base, form: { updated: "2026-12-02" } }, record), true, "A draft of this version comes back");
assert.equal(draftMatchesRecord({ base, form: { updated: "2026-12-02" } }, { ...record, body: record.body + "\n\n:::note C\nThree\n:::" }), false, "A draft from before a newer save is set aside");
assert.equal(draftMatchesRecord({ form: { updated: "2026-05-14" } }, record), false, "An old draft without a base, from an older date, is set aside");
assert.equal(draftMatchesRecord({ form: { updated: "2026-12-02" } }, record), true, "An old draft without a base, from the same date, still comes back");

assert.ok(source.includes("if (draft && firstRecord && !draftMatchesRecord(draft, firstRecord)) {"), "Restoring checks the draft against the entry on disk");
assert.ok(source.includes("base: current[key]?.base ?? (saved ? studioDraftBase(saved) : undefined)"), "A draft keeps the base it started from");
console.log("Studio drafts passed: drafts remember the entry they started from, and a draft of an older version is set aside instead of overwriting newer work.");
