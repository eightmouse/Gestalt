declare const recordMotion: {
  readonly paperRevealMs: number;
  readonly accessRevealMs: number;
  focusWithin(node: HTMLElement | null, host?: Window): () => void;
  bindSideWindow(node: HTMLElement, main: HTMLElement, options: { onClose: () => void; still?: boolean }, host?: Window): () => void;
  leaveSideWindow(node: HTMLElement | null | undefined, host?: Window): void;
  placeTabIndicator(links: HTMLElement | null, host?: Window): boolean;
  enterTabContent(panel: HTMLElement | null, direction: number, host?: Window): boolean;
  watchImageArrivals(doc?: Document): boolean;
  markEntrance(node: Element | null | undefined, name: "note" | "index" | "returned", host?: Window): boolean;
  createController(host?: Window): {
    minimize(options: { node: HTMLElement | null; target?: HTMLElement | null; enabled?: boolean; onComplete: () => void }): void;
    close(options: { node: HTMLElement | null; enabled?: boolean; onComplete: () => void }): void;
    cancel(): void;
    destroy(): void;
    readonly busy: boolean;
  };
};
export default recordMotion;
