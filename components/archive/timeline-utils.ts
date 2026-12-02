import type { TimelineItem } from "@/components/archive/types";

export function timelineSectionLabel(id: string): string {
  return ({ projects: "Projects", games: "Games", broadcasts: "Broadcasts", logs: "Logs", setup: "Setup", archive: "Archive" } as Record<string, string>)[id] || id;
}

export function timelineSources(items: TimelineItem[]) {
  // Counted on the rows the tape actually shows, so the chips add up to All.
  const shown = groupTimelineItems(items, "all").flatMap((group) => group.items);
  return ["projects", "games", "broadcasts", "logs", "setup", "archive"]
    .map((id) => ({ id, label: timelineSectionLabel(id), count: shown.filter((item) => item.record.section === id).length }))
    .filter((source) => source.count > 0);
}

// One row per signal, newest day first. A record's "updated" row is dropped when a note from that
// record on the same day already says what happened.
export function groupTimelineItems(items: TimelineItem[], source = "all") {
  const noted = new Set(items.filter((item) => item.kind === "note").map((item) => `${item.record.id}|${item.date}`));
  const groups = new Map<string, { date: string; items: TimelineItem[] }>();
  for (const item of items) {
    if (source !== "all" && item.record.section !== source) continue;
    if (item.kind === "record" && noted.has(`${item.record.id}|${item.date}`)) continue;
    const group = groups.get(item.date) ?? { date: item.date, items: [] };
    group.items.push(item);
    groups.set(item.date, group);
  }
  return [...groups.values()];
}

export type TimelineRow = { item: TimelineItem; fold?: undefined } | { item?: undefined; fold: { section: string; items: TimelineItem[] } };

// A busy day folds: when one section filed four or more signals that day, its newest stays on the
// tape and the rest wait behind a "+N more" row, the way Recent Activity folds a day of Broadcasts.
export function foldTimelineDay(items: TimelineItem[]): TimelineRow[] {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.record.section, (counts.get(item.record.section) ?? 0) + 1);
  const rows: TimelineRow[] = [], folds = new Map<string, { section: string; items: TimelineItem[] }>();
  for (const item of items) {
    const section = item.record.section;
    if ((counts.get(section) ?? 0) < 4) { rows.push({ item }); continue; }
    const fold = folds.get(section);
    if (fold) { fold.items.push(item); continue; }
    const next = { section, items: [] as TimelineItem[] };
    folds.set(section, next);
    rows.push({ item }, { fold: next });
  }
  return rows;
}

export function timelineItemTitle(item: TimelineItem): string {
  if (item.kind !== "note") return item.title;
  return item.title.replace(/^\s*\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}\s*[-:–—|]?\s*/, "").trim() || item.title;
}
