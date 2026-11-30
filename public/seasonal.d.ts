export type SeasonalMode = "auto" | "off";
export type SeasonalDecoration = {
  readonly placement: "projects-web" | "game-pumpkin" | "memory-hanging" | "log-web"
    | "projects-ribbon" | "game-year-seal" | "memory-star";
  readonly image: string;
  readonly glowImage?: string;
};
export type SeasonalEffect = "lamps" | "frost" | "snow" | "countdown";
export type SeasonalDetail = {
  readonly id: "october" | "december" | "january";
  readonly decorations: readonly SeasonalDecoration[];
  readonly effects: readonly SeasonalEffect[];
};
declare const seasonal: {
  normalizeMode(value: unknown): SeasonalMode;
  readMode(storage?: Pick<Storage, "getItem">): SeasonalMode;
  saveMode(value: SeasonalMode, storage?: Pick<Storage, "setItem">): void;
  seasonFor(date: Date | null, mode?: SeasonalMode): SeasonalDetail | null;
  isEve(date: Date | null, mode?: SeasonalMode): boolean;
  countdown(date: Date | null, mode?: SeasonalMode): { days: number; line: string } | null;
  greeting(date: Date | null, mode?: SeasonalMode): string | null;
  passage(date: Date | null, mode?: SeasonalMode): readonly string[] | null;
  mount(doc: Document, date?: Date, mode?: SeasonalMode): SeasonalDetail | null;
};
export default seasonal;
