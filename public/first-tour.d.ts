export type TourStep = { id: string; title: string; body: string; target?: string; fallback?: string; fallbackBody?: string; key?: string };
export type TourController = {
  start(): boolean;
  maybeStart(ready: boolean): boolean;
  finish(): void;
  destroy(): void;
  readonly open: boolean;
  readonly step: string | null;
};
declare const tour: {
  steps: readonly TourStep[];
  readDone(storage?: Pick<Storage, "getItem">): boolean;
  saveDone(storage?: Pick<Storage, "getItem" | "setItem">): boolean;
  placeCard(rect: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null, card: { width: number; height: number }, viewport: { width: number; height: number }, gap?: number): { left: number; top: number };
  createTour(host?: Window, options?: { openSettings?: () => void; goHome?: () => void }): TourController;
};
export default tour;
