declare const chromeClock: {
  timeText(date?: Date): string;
  dateLine(date?: Date): string;
  secondsDelay(date?: Date): string;
  everyMinute(callback: () => void, host?: Pick<Window, "setTimeout" | "clearTimeout">): () => void;
  syncSweep(clockNode: Element | null | undefined, date?: Date): boolean;
  recallLetters(text: string, span?: number): { char: string; delay: number | null }[];
};
export default chromeClock;
