(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  // Shared modules (the handheld dial, the receiver) reach it on the page in both readers.
  if (root && typeof root === "object") root.GestaltSound = root.GestaltSound || api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Sound (2.0): a few small machine noises, made live in the browser (nothing to download). Off by
  // default; on only by choice in Settings. Silent in background tabs and under Reduced Motion, and it
  // never starts on its own: every sound answers something you did.
  const key = "gestalt.sound";
  const names = ["hum", "tick", "static", "clack", "blip"];
  let mode = "off", context = null, master = null, last = new Map();

  function normalizeMode(value) { return value === "on" ? "on" : "off"; }
  function readMode(storage) {
    try {
      const local = storage || globalThis.localStorage;
      return local.getItem("gestalt.local-memory") === "granted" ? normalizeMode(local.getItem(key)) : "off";
    } catch { return "off"; }
  }
  function saveMode(value, storage) {
    try { (storage || globalThis.localStorage).setItem(key, normalizeMode(value)); return true; }
    catch { return false; }
  }
  function setMode(value) { mode = normalizeMode(value); return mode; }
  const enabled = () => mode === "on";

  function audio(host = globalThis) {
    if (context) return context;
    const Context = host.AudioContext || host.webkitAudioContext;
    if (!Context) return null;
    context = new Context();
    master = context.createGain();
    master.gain.value = .55;
    master.connect(context.destination);
    return context;
  }
  function noise(c, seconds) {
    const buffer = c.createBuffer(1, Math.max(1, Math.round(c.sampleRate * seconds)), c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = c.createBufferSource();
    source.buffer = buffer;
    return source;
  }
  function envelope(c, node, peak, attack, release, at = c.currentTime) {
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(.0001, at + attack + release);
    node.connect(gain);
    gain.connect(master);
    return gain;
  }
  const filter = (c, type, frequency, q = 1) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = q; return f; };
  const voices = {
    // The desk powering on: a low mains hum and a whisper of tube noise.
    hum(c, t) {
      const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = 55;
      const low = filter(c, "lowpass", 220); o.connect(low); envelope(c, low, .12, .25, 1.1, t); o.start(t); o.stop(t + 1.5);
      const n = noise(c, 1.4), high = filter(c, "highpass", 6000); n.connect(high); envelope(c, high, .015, .3, 1, t); n.start(t);
    },
    // A detent on the handheld dial.
    tick(c, t) { const n = noise(c, .03), band = filter(c, "bandpass", 3200, 4); n.connect(band); envelope(c, band, .45, .001, .025, t); n.start(t); },
    // The receiver searching for a station.
    static(c, t) {
      const n = noise(c, .6), band = filter(c, "bandpass", 1800, .7); n.connect(band); envelope(c, band, .16, .02, .5, t); n.start(t);
      const o = c.createOscillator(); o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(1500, t + .45); envelope(c, o, .025, .05, .4, t); o.start(t); o.stop(t + .55);
    },
    // A relay closing as a record opens.
    clack(c, t) { [0, .07].forEach((delay, i) => { const n = noise(c, .05), band = filter(c, "bandpass", i ? 900 : 1400, 3); n.connect(band); envelope(c, band, .4, .002, .045, t + delay); n.start(t + delay); }); },
    // The launcher coming up.
    blip(c, t) {
      const o = c.createOscillator(); o.type = "square"; o.frequency.setValueAtTime(660, t); o.frequency.setValueAtTime(990, t + .06);
      const low = filter(c, "lowpass", 2400); o.connect(low); envelope(c, low, .05, .005, .14, t); o.start(t); o.stop(t + .18);
    }
  };
  // Plays one sound if sound is on. Repeats closer than a beat apart are dropped (a fast dial turn ticks,
  // it doesn't buzz).
  function play(name, { host = globalThis, force = false } = {}) {
    if ((!enabled() && !force) || !voices[name]) return false;
    try {
      if (host.document?.hidden || host.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
      const now = Date.now();
      if (now - (last.get(name) || 0) < (name === "tick" ? 45 : 120)) return false;
      last.set(name, now);
      const c = audio(host);
      if (!c) return false;
      if (c.state === "suspended") c.resume?.();
      voices[name](c, c.currentTime + .005);
      return true;
    } catch { return false; }
  }
  return Object.freeze({ names, normalizeMode, readMode, saveMode, setMode, enabled, play });
});
