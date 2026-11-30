(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GestaltChromeClock = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // The Dashboard's chrome: a projected clock (time, a date line and a seconds sweep) and the
  // footer's "fragment recall", where its line fills in out of order like a memory re-forming.
  const days = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const pad = (value) => String(value).padStart(2, "0");

  function timeText(date = new Date()) { return `${pad(date.getHours())}:${pad(date.getMinutes())}`; }
  function dateLine(date = new Date()) { return `${days[date.getDay()]} · ${pad(date.getDate())} ${months[date.getMonth()]} ${date.getFullYear()}`; }
  // How far into the current minute we are, as a negative animation delay for the sweep.
  function secondsDelay(date = new Date()) { return `-${(date.getSeconds() + date.getMilliseconds() / 1000).toFixed(2)}s`; }

  // Each visible character gets a delay in a fixed but scattered order (seeded by the text), so the
  // line recalls the same way in both readers and on every visit.
  function recallLetters(text, span = 1400) {
    const chars = [...String(text)];
    const visible = chars.map((char, index) => (char.trim() ? index : -1)).filter((index) => index >= 0);
    let seed = 2166136261;
    for (const char of chars) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
    const order = visible.slice();
    for (let i = order.length - 1; i > 0; i--) {
      seed = Math.imul(seed ^ (seed >>> 15), 2246822507) >>> 0;
      const j = seed % (i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    const delays = new Map(order.map((index, rank) => [index, Math.round((rank / Math.max(1, order.length - 1)) * span)]));
    return chars.map((char, index) => ({ char, delay: delays.has(index) ? delays.get(index) : null }));
  }

  // Keep the seconds sweep on the clock. The sweep is one running 60s animation; rewriting its delay on
  // every tick shifted it each time (the bar jumped), so instead its position is set from the clock, and
  // only when it has drifted (a hidden tab, a slow frame), so it never stutters while it is in step.
  function syncSweep(clockNode, date = new Date()) {
    const sweep = clockNode?.querySelector?.(".holo-sweep");
    if (!sweep?.getAnimations) return false;
    const target = date.getSeconds() * 1000 + date.getMilliseconds();
    let synced = false;
    for (const animation of sweep.getAnimations({ subtree: true })) {
      if (animation.animationName !== "holo-sweep") continue;
      const at = Number(animation.currentTime) % 60000;
      const drift = Math.min(Math.abs(at - target), 60000 - Math.abs(at - target));
      if (!Number.isFinite(at) || drift > 250) { animation.currentTime = target; synced = true; }
    }
    return synced;
  }
  // The clock ticks on the minute: the digits change the moment the sweep reaches its end, not up to
  // half a minute later. Each wait is measured again from the real time, so it never drifts.
  function everyMinute(callback, host = globalThis) {
    let timer = 0, stopped = false;
    const schedule = () => {
      if (stopped) return;
      const now = Date.now();
      timer = host.setTimeout(() => { if (stopped) return; callback(); schedule(); }, 60000 - (now % 60000) + 40);
    };
    schedule();
    return () => { stopped = true; host.clearTimeout(timer); };
  }
  return Object.freeze({ timeText, dateLine, secondsDelay, syncSweep, everyMinute, recallLetters });
});
