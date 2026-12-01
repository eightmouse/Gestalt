export type SoundMode = "off" | "on";
export type SoundName = "hum" | "tick" | "static" | "clack" | "blip";
declare const sound: {
  readonly names: readonly SoundName[];
  normalizeMode(value: unknown): SoundMode;
  readMode(storage?: Pick<Storage, "getItem">): SoundMode;
  saveMode(value: SoundMode, storage?: Pick<Storage, "setItem">): boolean;
  setMode(value: unknown): SoundMode;
  enabled(): boolean;
  play(name: SoundName, options?: { host?: Window; force?: boolean }): boolean;
};
export default sound;
