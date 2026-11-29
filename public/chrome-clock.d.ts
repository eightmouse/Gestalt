declare const chromeClock: {
  timeText(date?: Date): string;
  dateLine(date?: Date): string;
  secondsDelay(date?: Date): string;
  recallLetters(text: string, span?: number): { char: string; delay: number | null }[];
};
export default chromeClock;
