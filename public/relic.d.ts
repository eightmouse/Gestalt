type Entry = readonly [string, string, string];
declare const relic: {
  consoleNotes(records: { id: string; title: string; section?: string; status?: string; updated?: string }[], entries: readonly Entry[]): { id: string; section: string; title: string; detail: string; content: string }[];
  renderConsole(notes: { id: string; section: string; title: string; detail: string; content: string }[], options?: { escape?: (value: string) => string }): string;
  bindConsole(node: Element | null, options?: { onOpen?: ((id: string, content: string) => void) | null; onSearch?: (() => void) | null; onSettings?: (() => void) | null; weather?: () => { temp?: string; condition?: string } | null | Promise<{ temp?: string; condition?: string } | null>; waymarks?: () => Promise<number | null> | number | null; clock?: { timeText(date?: Date): string; dateLine(date?: Date): string } | null; host?: Window }): () => void;
  instruments(records?: unknown[], options?: { pictureOf?: (record: never) => string | undefined | null }): Record<string, unknown>;
  previews(records?: { id: string; title: string; section?: string; status?: string; updated?: string; banner?: string }[], pictureOf?: (record: never) => string | undefined | null): Record<string, { id: string; title: string; picture: string; detail: string }[]>;
  readonly step: number;
  readouts(records?: { section?: string; status?: string; gamePlacement?: string; meta?: Record<string, unknown> }[]): Record<string, string>;
  backdrops(records?: { section?: string; updated?: string; banner?: string; headerImage?: string; archived?: boolean; meta?: Record<string, unknown> }[], pictureOf?: (record: never) => string | undefined | null): Record<string, string>;
  savedIndex(count: number, host?: Window): number | null;
  renderHome(entries: readonly Entry[], options?: { readout?: Record<string, string>; latest?: { id: string; title: string } | null; start?: number; escape?: (value: string) => string; backdrop?: Record<string, string>; preview?: Record<string, { id: string; title: string; picture: string; detail: string }[]>; instrument?: Record<string, unknown> | null }): string;
  renderModule(kind: "projects" | "games", groups: { title: string; records: { id: string; title: string; status?: string; summary?: string; banner?: string; updated?: string; progress?: number; milestones?: unknown; meta?: Record<string, unknown> }[] }[], options?: { code?: string; label?: string; readout?: string; escape?: (value: string) => string; image?: (record: { banner?: string }) => string | undefined }): string;
  renderList(kind: "logs" | "setup" | "archive", records: { id: string; title: string; section?: string; type?: string; status?: string; summary?: string; updated?: string; meta?: Record<string, unknown> }[], options?: { code?: string; label?: string; readout?: string; escape?: (value: string) => string; excerpt?: (record: never) => string; dateOf?: (record: never) => string | undefined; groupOf?: (record: never) => string; filedCount?: number }): string;
  renderHead(kind: string, options?: { code?: string; label?: string; readout?: string }): string;
  bindModule(node: Element | null, options?: { onOpen?: (id: string, content: string) => void; onBack?: (() => void) | null; host?: Window }): () => void;
  bindDial(node: Element | null, options?: { onEnter?: ((section: string) => void) | null; onLatest?: ((id: string) => void) | null; host?: Window }): () => void;
};
export default relic;
