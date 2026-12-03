import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import noteInline from "../public/note-inline.js";
import recordLinks from "../public/record-links.js";

const root = process.cwd();
const recordsDir = path.join(root, "content", "records");
const validSections = new Set(["system", "projects", "games", "broadcasts", "logs", "setup", "archive"]);
const required = ["title", "section", "type", "status", "updated", "summary", "progress", "priority"];
const seen = new Set();
const traceIds = new Map();
const errors = [];

function parseScalar(rawValue) {
  const value = rawValue.trim();

  if (value.startsWith("[") && value.endsWith("]")) {
    return value
      .slice(1, -1)
      .split(",")
      .map((item) => item.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
  }

  if (/^-?\d+(\.\d+)?$/.test(value)) {
    return Number(value);
  }

  if (value === "true") {
    return true;
  }

  if (value === "false") {
    return false;
  }

  return value.replace(/^["']|["']$/g, "");
}

function parseFrontmatter(source) {
  if (!source.startsWith("---")) {
    return null;
  }

  const endIndex = source.indexOf("\n---", 3);

  if (endIndex === -1) {
    return null;
  }

  const data = {};
  const body = source.slice(endIndex + 4).trim();

  for (const line of source.slice(3, endIndex).trim().split(/\r?\n/)) {
    const separatorIndex = line.indexOf(":");

    if (separatorIndex === -1) {
      continue;
    }

    data[line.slice(0, separatorIndex).trim()] = parseScalar(line.slice(separatorIndex + 1));
  }

  return { data, body };
}

function fail(file, message) {
  errors.push(`${file}: ${message}`);
}

function normalizeLocalMediaReference(value) {
  let normalized = value.replace(/^\/+/, "");

  if (normalized.startsWith("media/") || normalized.startsWith("images/")) {
    normalized = `public/${normalized}`;
  }

  if (!normalized.startsWith("public/media/") && !normalized.startsWith("public/images/")) {
    return null;
  }

  return normalized;
}

function collectMediaReferences(file, source) {
  const pattern = /(?:^|[\s"'(=])((?:\/|public\/)(?:media|images)\/[^\s"')\],]+)/g;

  for (const match of source.matchAll(pattern)) {
    const normalized = normalizeLocalMediaReference(match[1]);

    if (!normalized) {
      continue;
    }

    if (!existsSync(path.join(root, normalized))) {
      fail(file, `missing media file "${normalized}"`);
    }
  }
}

for (const filename of readdirSync(recordsDir).filter((file) => file.endsWith(".mdx")).sort()) {
  const id = filename.replace(/\.mdx$/, "");
  const source = readFileSync(path.join(recordsDir, filename), "utf8");
  const parsed = parseFrontmatter(source);

  collectMediaReferences(filename, source);

  if (seen.has(id)) {
    fail(filename, `duplicate id "${id}"`);
  }

  seen.add(id);

  if (!parsed) {
    fail(filename, "missing frontmatter block");
    continue;
  }

  const noteIds = noteInline.parseNotes(parsed.body).map((note) => note.id).filter(Boolean);
  if (new Set(noteIds).size !== noteIds.length) fail(filename, "note identities must be unique within the record");

  for (const key of required) {
    if (parsed.data[key] === undefined || parsed.data[key] === "") {
      fail(filename, `missing required field "${key}"`);
    }
  }

  if (!validSections.has(parsed.data.section)) {
    fail(filename, `invalid section "${parsed.data.section}"`);
  } else {
    const traceId = recordLinks.traceId(id, parsed.data.section);
    const previous = traceIds.get(traceId);
    if (previous) fail(filename, `display reference ${traceId} is also used by ${previous}`);
    traceIds.set(traceId, filename);
  }

  if (parsed.data.gamePlacement !== undefined && !["session", "past"].includes(parsed.data.gamePlacement)) {
    fail(filename, "gamePlacement must be session or past");
  }
  if (parsed.data.gameActivity !== undefined && !["active", "inactive"].includes(parsed.data.gameActivity)) {
    fail(filename, "gameActivity must be active or inactive");
  }

  if (typeof parsed.data.updated === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(parsed.data.updated)) {
    fail(filename, "updated must use YYYY-MM-DD");
  }

  if (parsed.data.started && typeof parsed.data.started === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(parsed.data.started)) {
    fail(filename, "started must use YYYY-MM-DD");
  }

  if (typeof parsed.data.progress !== "number" || parsed.data.progress < 0 || parsed.data.progress > 100) {
    fail(filename, "progress must be a number from 0 to 100");
  }

  if (parsed.data.writtenAt !== undefined) {
    const value = parsed.data.writtenAt;
    if (typeof value !== "string"
      || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}\.\d{3}Z)?$/.test(value)
      || !Number.isFinite(Date.parse(value))
      || new Date(value).toISOString().slice(0, 10) !== value.slice(0, 10)) {
      fail(filename, "writtenAt must be a valid YYYY-MM-DD date or UTC ISO timestamp");
    }
  }
  if (parsed.data.notedAt !== undefined && (typeof parsed.data.notedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(parsed.data.notedAt) || !Number.isFinite(Date.parse(parsed.data.notedAt)))) {
    fail(filename, "notedAt must be a UTC ISO timestamp");
  }
  if (parsed.data.writtenOrder !== undefined && (!Number.isSafeInteger(parsed.data.writtenOrder) || parsed.data.writtenOrder < 0)) {
    fail(filename, "writtenOrder must be a non-negative safe integer");
  }

  if (typeof parsed.data.priority !== "number") {
    fail(filename, "priority must be a number");
  }
  if (parsed.data.bannerFit !== undefined && !["contain", "cover"].includes(parsed.data.bannerFit)) {
    fail(filename, "bannerFit must be contain or cover");
  }
  for (const [key, min, max] of [["bannerZoom", 50, 200], ["bannerX", 0, 100], ["bannerY", 0, 100], ["headerZoom", 100, 200], ["headerX", 0, 100], ["headerY", 0, 100]]) {
    const value = parsed.data[key];
    if (value !== undefined && (!Number.isFinite(value) || value < min || value > max)) {
      fail(filename, `${key} must be a number from ${min} to ${max}`);
    }
  }

  if (!parsed.body) {
    fail(filename, "body cannot be empty");
  }
}

if (errors.length > 0) {
  console.error("Content validation failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log(`Content validation passed for ${seen.size} records.`);
