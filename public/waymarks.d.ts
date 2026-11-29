declare const waymarks: {
  readonly siteCode: string;
  glyph(n: number): [number, number, number, number][];
  path(n: number): string;
  wall(total: number): { recent: number[]; weathered: { n: number; x: number; y: number; opacity: number }[] };
  parseCount(value: unknown): number | null;
  message(state?: { total?: number | null; week?: number; yours?: number | null; why?: string }): { lead: string; mark: string };
  publicArchive(host?: Window): boolean;
  quiet(host?: Window): boolean;
  countVisit(host?: Window): boolean;
  readCounts(host?: Window): Promise<{ total: number; week: number } | null>;
  renderContent(state: { total: number | null; week?: number; yours?: number | null; why?: string }): string;
  open(host?: Window): void;
  close(): void;
};
export default waymarks;
