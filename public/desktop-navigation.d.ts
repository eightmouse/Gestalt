import type recordMotion from "./record-motion.js";
import type memoryState from "./memory-state.js";
export type DesktopNavigationMode = "fixed" | "terminal";
export type DirectoryRow = { id: "system" | "projects" | "games" | "broadcasts" | "logs" | "setup" | "archive"; name: string; date: string; label: string; mode: string; count: number; newest: string };
export type DesktopNavigationController = {
  attach(shell: HTMLElement | null, settings: { mode: DesktopNavigationMode; ready: boolean; busy: boolean; palette?: boolean; remember?: boolean }): void;
  destroy(): void;
};
declare const navigation: {
  normalizeMode(value: unknown): DesktopNavigationMode;
  readMode(storage?: Pick<Storage, "getItem">): DesktopNavigationMode;
  saveMode(mode: DesktopNavigationMode, storage?: Pick<Storage, "setItem">): void;
  directoryRows(entries: Array<{ section: string; date: string; archived: boolean; title?: string }>): DirectoryRow[];
  listingDate(value: string): string;
  loginLine(lastSession: string | null | undefined, records: number): string;
  paletteKey(event: { key?: string; code?: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean } | null | undefined): boolean;
  createController(host?: Window, motionApi?: typeof recordMotion, traceApi?: typeof memoryState): DesktopNavigationController;
};
export default navigation;
