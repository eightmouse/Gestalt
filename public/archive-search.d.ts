import type { SearchResult } from "@/components/archive/types";
import type { RecordEntry } from "@/lib/types";
import type { ArchiveNote } from "@/public/note-inline.js";

export type ListedNote = { index: number; id?: string; title: string; date: string };
export type PaletteGroup = { id: string; label: string; items: SearchResult[] };

declare const archiveSearch: {
  search(records: RecordEntry[], query: string, notesFor: (record: RecordEntry) => ArchiveNote[], currentGame?: RecordEntry, latestLog?: RecordEntry): SearchResult[];
  find(records: RecordEntry[], query: string, notesFor: (record: RecordEntry) => ArchiveNote[], limit?: number): Exclude<SearchResult, { kind: "command" }>[];
  listNotes(notes: readonly ArchiveNote[], options?: { title?: string; open?: number }): ListedNote[];
  recentEntries(records: RecordEntry[], without?: string, recentIds?: string[]): RecordEntry[];
  foldNotes(notes: ListedNote[], options?: { all?: boolean; followed?: boolean }): ListedNote[];
  resultKey(result: SearchResult): string;
  parseQuery(query: string): { mode: "all" | "commands" | "notes"; term: string };
  home(records: RecordEntry[], recentIds?: string[]): PaletteGroup[];
  group(results: SearchResult[]): PaletteGroup[];
  highlight(text: string, query: string): { text: string; hit: boolean }[];
  readRecent(storage?: Pick<Storage, "getItem">): string[];
  rememberRecent(id: string, storage?: Pick<Storage, "getItem" | "setItem">): void;
  moveCursor(list: Element, delta: number): Element | null;
  cursorRow(list: Element): HTMLButtonElement | null;
  leavePalette(panel: Element | null, host?: Window): Element | null;
  clearPaletteGhosts(doc?: Document): void;
};

export default archiveSearch;
