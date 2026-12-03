import { access, mkdir, readdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { validImageSource, validLocalMedia } from "@/lib/media-paths";
import { NextResponse, type NextRequest } from "next/server";
import {
  escapeFrontmatter,
  frontmatterLine,
  isLocalStudioRequest,
  isStudioSection,
  slugify
} from "@/lib/studio";
import { writeStaticRecords } from "@/lib/static-export";
import { beginStudioOperation, setStaticExportRequired } from "@/lib/studio-operation";
import { parseFrontmatter } from "@/lib/content";
import { gameActivityValue, gameLogPlacement } from "@/lib/game-state";
import imageFraming from "@/public/image-framing.js";

type EntryPayload = {
  originalId?: string;
  id?: string;
  title?: string;
  section?: string;
  type?: string;
  status?: string;
  started?: string;
  updated?: string;
  summary?: string;
  banner?: string;
  bannerFit?: string;
  bannerZoom?: number | string;
  bannerX?: number | string;
  bannerY?: number | string;
  headerImage?: string;
  headerZoom?: number | string;
  headerX?: number | string;
  headerY?: number | string;
  iconImage?: string;
  externalUrl?: string;
  setupGroup?: string;
  samples?: string[] | string;
  attachments?: string[] | string;
  progress?: number | string;
  priority?: number | string;
  milestones?: string;
  hardware?: string;
  technicalStack?: string;
  recommendation?: string;
  gamePlacement?: string;
  gameActivity?: string;
  steamAppId?: number | string;
  playtime?: string;
  lastPlayed?: string;
  achievementCount?: string;
  broadcastKind?: string;
  year?: string | number;
  season?: string | number;
  episodes?: string;
  rating?: string | number;
  body?: string;
};

const recordsDirectory = path.join(process.cwd(), "content", "records");

export async function POST(request: NextRequest) {
  if (!isLocalStudioRequest(request)) {
    return NextResponse.json({ error: "Studio writes are local-development only." }, { status: 404 });
  }

  const release = beginStudioOperation("save");
  if (!release) return NextResponse.json({ error: "Studio is already writing or publishing. Try again when it finishes." }, { status: 409 });
  try {
    return await saveEntry(request);
  } catch (error) {
    console.error("Studio record write failed:", error);
    return NextResponse.json({ error: "Could not finish saving the record. Keep your draft and retry." }, { status: 500 });
  } finally {
    release();
  }
}

async function saveEntry(request: NextRequest) {
  const payload = (await request.json()) as EntryPayload;
  const title = clean(payload.title);
  const section = payload.section;
  const updated = clean(payload.updated);
  const body = cleanBody(payload.body);

  if (!title) {
    return NextResponse.json({ error: "Title is required." }, { status: 400 });
  }

  if (!isStudioSection(section)) {
    return NextResponse.json({ error: "Invalid section." }, { status: 400 });
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(updated)) {
    return NextResponse.json({ error: "Updated date must use YYYY-MM-DD." }, { status: 400 });
  }

  if (!body) {
    return NextResponse.json({ error: "Body cannot be empty." }, { status: 400 });
  }

  const originalId = slugify(clean(payload.originalId));
  const id = slugify(clean(payload.id) || originalId || title);

  if (!id) {
    return NextResponse.json({ error: "Could not derive a safe entry id." }, { status: 400 });
  }

  const started = clean(payload.started);

  if (started && !/^\d{4}-\d{2}-\d{2}$/.test(started)) {
    return NextResponse.json({ error: "Started date must use YYYY-MM-DD." }, { status: 400 });
  }

  for (const field of ["banner", "headerImage", "iconImage"] as const) {
    if (clean(payload[field]) && !validImageSource(clean(payload[field]))) {
      return NextResponse.json({ error: `${field === "banner" ? "Cover" : field === "headerImage" ? "Header" : "Icon"} image must be a file under /media/ or /images/, or a Steam image.` }, { status: 400 });
    }
  }

  const progress = clampNumber(payload.progress, 0, 100, 0);
  const priority = clampNumber(payload.priority, -999, 9999, 50);
  const samples = normalizeMediaList(payload.samples);
  const attachments = normalizeMediaList(payload.attachments);
  const steamAppId = parseOptionalInteger(payload.steamAppId);
  const externalUrl = cleanExternalUrl(payload.externalUrl);
  const filePath = path.join(recordsDirectory, `${id}.mdx`);

  // Writing chronology belongs to the saved source, never the editable payload.
  const existing = originalId ? await readOriginalRecord(originalId) : undefined;
  if (originalId && !existing) {
    return NextResponse.json({ error: "The original record no longer exists. Refresh before saving this draft." }, { status: 409 });
  }
  const bannerFrame = imageFraming.imageFrameFields({
    bannerFit: payload.bannerFit ?? existing?.bannerFit,
    bannerZoom: payload.bannerZoom ?? existing?.bannerZoom,
    bannerX: payload.bannerX ?? existing?.bannerX,
    bannerY: payload.bannerY ?? existing?.bannerY
  });
  const headerFrame = imageFraming.headerFrameFields({
    headerZoom: payload.headerZoom ?? existing?.headerZoom,
    headerX: payload.headerX ?? existing?.headerX,
    headerY: payload.headerY ?? existing?.headerY
  });
  const writtenAt = section === "logs"
    ? clean(existing?.writtenAt) || (existing ? clean(existing.started) || clean(existing.updated) : new Date().toISOString())
    : clean(existing?.writtenAt);
  const writtenOrder = typeof existing?.writtenOrder === "number" ? existing.writtenOrder : 0;
  // When the notes changed (a note added, edited or removed), stamp the time; otherwise keep the last one.
  const notesOf = (text: string) => [...text.matchAll(/^:::note[^\n]*\n[\s\S]*?^:::$/gm)].map((match) => match[0]).join("\n");
  const notedAt = !existing || notesOf(String(existing.body ?? "")) !== notesOf(body) ? new Date().toISOString() : clean(existing.notedAt);
  if (section === "games" && (
    (payload.gamePlacement !== undefined && payload.gamePlacement !== "" && payload.gamePlacement !== "session" && payload.gamePlacement !== "past") ||
    (payload.gameActivity !== undefined && payload.gameActivity !== "" && payload.gameActivity !== "active" && payload.gameActivity !== "inactive")
  )) {
    return NextResponse.json({ error: "Invalid game placement or activity." }, { status: 400 });
  }
  // Broadcast fields: band, a 4-digit origin year, episodes as "seen" or "seen / total", and a
  // signal quality from 0 to 10. Anything else is refused rather than written.
  const broadcastYear = clean(String(payload.year ?? ""));
  const broadcastSeason = clean(String(payload.season ?? ""));
  const broadcastEpisodes = clean(payload.episodes).replace(/\s+/g, " ");
  const broadcastRating = clean(String(payload.rating ?? ""));
  if (section === "broadcasts" && (
    (payload.broadcastKind !== undefined && payload.broadcastKind !== "" && payload.broadcastKind !== "feature" && payload.broadcastKind !== "serial") ||
    (broadcastYear && !/^\d{4}$/.test(broadcastYear)) ||
    (broadcastSeason && !/^[1-9]\d{0,2}$/.test(broadcastSeason) && !/^[\p{L}\p{N}][\p{L}\p{N} '&:.,!?-]{0,39}$/u.test(broadcastSeason)) ||
    (broadcastEpisodes && !/^\d{1,5}( ?\/ ?\d{1,5})?$/.test(broadcastEpisodes)) ||
    (broadcastRating && !(/^\d{1,2}(\.\d)?$/.test(broadcastRating) && Number(broadcastRating) <= 10))
  )) {
    return NextResponse.json({ error: "Invalid broadcast band, year, season, episodes or rating." }, { status: 400 });
  }
  const previousGame = { status: clean(existing?.status) || clean(payload.status) || defaultStatus(section), meta: existing };
  const gamePlacement = section === "games"
    ? payload.gamePlacement || gameLogPlacement(previousGame)
    : "";
  const gameActivity = section === "games"
    ? payload.gameActivity === undefined ? gameActivityValue(previousGame) : payload.gameActivity
    : "";

  if (id !== originalId && await recordExists(filePath)) {
    return NextResponse.json(
      { error: `A record named "${title}" already exists. Open it to edit, or choose a different title.` },
      { status: 409 }
    );
  }

  if (section === "games" && steamAppId) {
    const filenames = await readdir(recordsDirectory).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    for (const filename of filenames) {
      if (!filename.endsWith(".mdx") || filename === `${originalId}.mdx`) continue;
      const { data } = parseFrontmatter(await readFile(path.join(recordsDirectory, filename), "utf8"));
      if (data.section === "games" && Number(data.steamAppId) === steamAppId) {
        return NextResponse.json({ error: "This Steam game already has a record. Open the existing game to edit it." }, { status: 409 });
      }
    }
  }

  const lines = [
    "---",
    `title: "${frontmatterLine(title)}"`,
    `section: "${section}"`,
    `type: "${frontmatterLine(clean(payload.type) || defaultType(section))}"`,
    `status: "${frontmatterLine(clean(payload.status) || defaultStatus(section))}"`,
    ...(started ? [`started: "${started}"`] : []),
    `updated: "${updated}"`,
    ...(writtenAt ? [`writtenAt: "${frontmatterLine(writtenAt)}"`] : []),
    ...(writtenOrder ? [`writtenOrder: ${writtenOrder}`] : []),
    ...(notedAt ? [`notedAt: "${frontmatterLine(notedAt)}"`] : []),
    `summary: "${frontmatterLine(clean(payload.summary) || "No summary recorded.")}"`,
    ...(clean(payload.banner) ? [`banner: "${frontmatterLine(clean(payload.banner))}"`] : []),
    ...Object.entries(bannerFrame).map(([key, value]) => `${key}: ${typeof value === "string" ? `"${value}"` : value}`),
    ...(clean(payload.headerImage) ? [`headerImage: "${frontmatterLine(clean(payload.headerImage))}"`] : []),
    ...Object.entries(headerFrame).map(([key, value]) => `${key}: ${value}`),
    ...(clean(payload.iconImage) ? [`iconImage: "${frontmatterLine(clean(payload.iconImage))}"`] : []),
    ...(externalUrl ? [`externalUrl: "${frontmatterLine(externalUrl)}"`] : []),
    ...(section === "setup" && clean(payload.setupGroup) ? [`setupGroup: "${frontmatterLine(normalizeSetupGroup(clean(payload.setupGroup)))}"`] : []),
    ...(samples.length ? [`samples: [${samples.map((item) => `"${frontmatterLine(item)}"`).join(", ")}]`] : []),
    ...(attachments.length ? [`attachments: [${attachments.map((item) => `"${frontmatterLine(item)}"`).join(", ")}]`] : []),
    `progress: ${progress}`,
    `priority: ${priority}`,
    ...(section === "broadcasts" ? [`broadcastKind: "${payload.broadcastKind === "serial" ? "serial" : "feature"}"`] : []),
    ...(section === "broadcasts" && broadcastYear ? [`year: "${broadcastYear}"`] : []),
    ...(section === "broadcasts" && broadcastSeason && payload.broadcastKind === "serial" ? [`season: "${frontmatterLine(broadcastSeason)}"`] : []),
    ...(section === "broadcasts" && broadcastEpisodes ? [`episodes: "${broadcastEpisodes}"`] : []),
    ...(section === "broadcasts" && broadcastRating ? [`rating: ${Number(broadcastRating)}`] : []),
    ...(gamePlacement ? [`gamePlacement: "${gamePlacement}"`] : []),
    ...(gameActivity ? [`gameActivity: "${gameActivity}"`] : []),
    ...(steamAppId ? [`steamAppId: ${steamAppId}`] : []),
    ...(clean(payload.playtime) ? [`playtime: "${frontmatterLine(clean(payload.playtime))}"`] : []),
    ...(clean(payload.lastPlayed) ? [`lastPlayed: "${frontmatterLine(clean(payload.lastPlayed))}"`] : []),
    ...(clean(payload.achievementCount) ? [`achievementCount: "${frontmatterLine(clean(payload.achievementCount))}"`] : []),
    ...(clean(payload.hardware) ? [`hardware: "${encodeFrontmatterTextBlock(clean(payload.hardware))}"`] : []),
    ...(clean(payload.technicalStack) ? [`technicalStack: "${encodeFrontmatterTextBlock(clean(payload.technicalStack))}"`] : []),
    ...(clean(payload.recommendation) ? [`recommendation: "${encodeFrontmatterTextBlock(clean(payload.recommendation))}"`] : []),
    `milestones: "${frontmatterLine(clean(payload.milestones))}"`,
    "---",
    body,
    ""
  ];

  await mkdir(recordsDirectory, { recursive: true });
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporaryPath, lines.join("\n"), { encoding: "utf8", flag: "wx" });
    await rename(temporaryPath, filePath);
  } finally {
    await unlink(temporaryPath).catch(() => {});
  }
  setStaticExportRequired(true);

  if (originalId && originalId !== id) {
    await removeRecordFile(originalId);
  }

  const exportResult = await refreshSavedRecords();

  return NextResponse.json({
    id,
    path: path.relative(process.cwd(), filePath).replaceAll("\\", "/"),
    saved: true,
    writtenAt,
    writtenOrder,
    ...exportResult
  });
}

export async function DELETE(request: NextRequest) {
  if (!isLocalStudioRequest(request)) {
    return NextResponse.json({ error: "Studio writes are local-development only." }, { status: 404 });
  }

  const release = beginStudioOperation("delete");
  if (!release) return NextResponse.json({ error: "Studio is already writing or publishing. Try again when it finishes." }, { status: 409 });
  try {
    return await deleteEntry(request);
  } catch (error) {
    console.error("Studio record deletion failed:", error);
    return NextResponse.json({ error: "Could not finish deleting the record. Refresh the local change list before retrying." }, { status: 500 });
  } finally {
    release();
  }
}

async function deleteEntry(request: NextRequest) {
  const payload = (await request.json()) as Pick<EntryPayload, "id" | "originalId">;
  const id = slugify(clean(payload.id) || clean(payload.originalId));

  if (!id) {
    return NextResponse.json({ error: "Record id is required." }, { status: 400 });
  }

  await removeRecordFile(id);
  setStaticExportRequired(true);
  const exportResult = await refreshSavedRecords();

  return NextResponse.json({ id, deleted: true, ...exportResult });
}

async function readOriginalRecord(id: string) {
  try {
    const source = await readFile(path.join(recordsDirectory, `${id}.mdx`), "utf8");
    return parseFrontmatter(source).data;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function refreshSavedRecords() {
  try {
    await writeStaticRecords();
    return { staticExported: true };
  } catch {
    return { staticExported: false, warning: "The local record change is saved, but the static archive could not refresh. Use Refresh archive to retry without saving the record again." };
  }
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function cleanBody(value: unknown): string {
  return typeof value === "string"
    ? value
        .replace(/[ \t]+$/gm, "")
        .trim()
    : "";
}

function encodeFrontmatterTextBlock(value: string): string {
  return escapeFrontmatter(value).replace(/\r?\n/g, "\\n");
}

function normalizeMediaList(value: unknown): string[] {
  const list = Array.isArray(value)
    ? value.map((item) => String(item))
    : clean(value).split(/\r?\n|,/);

  return [...new Set(
    list
      .map((item) => item.trim())
      .filter((item) => validLocalMedia(item.replace(/^public\//, "/")))
  )];
}

function cleanExternalUrl(value: unknown): string {
  const url = clean(value);

  if (!url) {
    return "";
  }

  if (/^https?:\/\/[^\s]+$/i.test(url)) {
    return url;
  }

  return "";
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, Math.round(number)));
}

function parseOptionalInteger(value: unknown): number | null {
  const raw = typeof value === "number" ? String(value) : clean(value);

  if (!/^\d+$/.test(raw)) {
    return null;
  }

  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

function normalizeSetupGroup(value: string): string {
  return ["systems", "tools", "peripherals", "notes"].includes(value) ? value : "systems";
}

async function removeRecordFile(id: string): Promise<void> {
  const filePath = path.join(recordsDirectory, `${id}.mdx`);

  try {
    await unlink(filePath);
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "ENOENT") {
      return;
    }

    throw error;
  }
}

async function recordExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "ENOENT") {
      return false;
    }

    throw error;
  }
}

function defaultType(section: string): string {
  return {
    projects: "Project",
    games: "Play Log",
    logs: "Field Note",
    setup: "Setup",
    archive: "Archive"
  }[section] ?? "Record";
}

function defaultStatus(section: string): string {
  return {
    projects: "Planning",
    games: "Playing",
    broadcasts: "Receiving",
    logs: "Observed",
    setup: "Active",
    archive: "Archived"
  }[section] ?? "Observed";
}
