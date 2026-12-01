(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GestaltAmbience = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // The living desk (2.0): the desk reacts to the visitor's own sky and clock. The weather is the one the
  // Local Weather plate already reads (approximate, nothing stored); the light follows the visitor's
  // sunrise and sunset. Everything sits behind the plates and moves by transform or opacity only.
  const key = "gestalt.living-desk";
  const kinds = ["clear", "cloudy", "fog", "rain", "storm", "snow"];
  const phases = ["dawn", "day", "golden", "night", "late"];
  let fed = null;

  function normalizeMode(value) { return value === "off" ? "off" : "live"; }
  function readMode(storage) {
    try {
      const local = storage || globalThis.localStorage;
      return local.getItem("gestalt.local-memory") === "granted" ? normalizeMode(local.getItem(key)) : "live";
    } catch { return "live"; }
  }
  function saveMode(value, storage) {
    try { (storage || globalThis.localStorage).setItem(key, normalizeMode(value)); return true; }
    catch { return false; }
  }

  // WMO weather codes (Open-Meteo) to what the desk shows.
  function skyFrom(weather) {
    const code = Number(weather?.code);
    if (!Number.isFinite(code)) return null;
    const kind = code >= 95 ? "storm"
      : (code >= 71 && code <= 77) || code === 85 || code === 86 ? "snow"
      : (code >= 51 && code <= 67) || (code >= 80 && code <= 82) ? "rain"
      : code === 45 || code === 48 ? "fog"
      : code === 2 || code === 3 ? "cloudy"
      : "clear";
    const heavy = [55, 57, 63, 65, 67, 73, 75, 81, 82, 86, 96, 99].includes(code);
    const temp = Number(weather?.tempC), wind = Number(weather?.wind);
    return { kind, heavy, windy: Number.isFinite(wind) && wind >= 30, freezing: Number.isFinite(temp) && temp <= 0 };
  }
  // "2026-12-01T07:12" (local time at the location) to minutes after midnight.
  const minutes = (stamp) => { const m = String(stamp || "").match(/T(\d{2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  // The light: dawn around sunrise, golden hour before sunset, night after, the quiet hours after midnight.
  function phaseFor(date, sun = {}) {
    if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return "day";
    const now = date.getHours() * 60 + date.getMinutes();
    const rise = minutes(sun.sunrise) ?? 7 * 60, set = minutes(sun.sunset) ?? 18 * 60;
    if (now < 5 * 60) return "late";
    if (now < rise - 40) return "night";
    if (now < rise + 50) return "dawn";
    if (now < set - 75) return "day";
    if (now < set + 20) return "golden";
    return "night";
  }
  // Each reader hands over the weather when its plate reads it; the desk keeps the latest.
  function feed(weather) { fed = weather && Number.isFinite(Number(weather.code)) ? { ...weather } : fed; return fed; }
  // A hidden preview for trying a sky without waiting for one: ?sky=rain (or storm-windy, snow, fog,
  // cloudy, clear, freezing) and ?phase=golden.
  function preview(location) {
    try {
      const params = new URLSearchParams(location?.search || "");
      const sky = params.get("sky"), phase = params.get("phase");
      const parts = String(sky || "").split("-");
      return {
        sky: kinds.includes(parts[0]) ? { kind: parts[0], heavy: parts.includes("heavy"), windy: parts.includes("windy"), freezing: parts.includes("freezing") || parts[0] === "snow" } : parts[0] === "freezing" ? { kind: "clear", heavy: false, windy: false, freezing: true } : null,
        phase: phases.includes(phase) ? phase : null
      };
    } catch { return { sky: null, phase: null }; }
  }
  // Memory State's quiet-hours passage (display text only, never evaluated).
  function passage(date, mode = "live") {
    if (normalizeMode(mode) === "off" || phaseFor(date, fed || {}) !== "late") return null;
    return Object.freeze(["// the archive is quiet", "const desk = gestalt.surface();", "yield desk.dim();", "await signal.next();"]);
  }

  // Applies the sky and the light to the page. Safe to call on every clock tick.
  function mount(doc, { date = new Date(), mode = "live" } = {}) {
    const root = doc?.documentElement, view = doc?.defaultView;
    if (!root || !doc.body) return null;
    if (view && !view.GestaltAmbience) view.GestaltAmbience = api;
    const layer = () => {
      let node = doc.body.querySelector(":scope > .ambience");
      if (!node) {
        node = doc.createElement("div");
        node.className = "ambience";
        node.setAttribute("aria-hidden", "true");
        node.innerHTML = '<i class="ambience-light"></i><i class="ambience-clouds"></i><i class="ambience-haze"></i><i class="ambience-rain"><b></b><b></b></i><i class="ambience-snow"><b></b><b></b></i><i class="ambience-flash"></i>';
        doc.body.append(node);
      }
      return node;
    };
    const clear = () => {
      doc.body.querySelector(":scope > .ambience")?.remove();
      for (const name of ["sky", "skyHeavy", "skyWindy", "skyFreezing", "phase"]) delete root.dataset[name];
      return null;
    };
    // The living desk is a desktop thing; the handheld keeps a plain sky.
    if (normalizeMode(mode) === "off" || view?.matchMedia?.("(max-width: 760px)").matches) return clear();
    const forced = preview(view?.location);
    const sky = forced.sky || skyFrom(fed);
    const phase = forced.phase || phaseFor(date, fed || {});
    layer();
    root.dataset.phase = phase;
    if (sky) root.dataset.sky = sky.kind; else delete root.dataset.sky;
    root.toggleAttribute("data-sky-heavy", Boolean(sky?.heavy));
    root.toggleAttribute("data-sky-windy", Boolean(sky?.windy));
    root.toggleAttribute("data-sky-freezing", Boolean(sky?.freezing));
    return { sky, phase };
  }

  // Now and then a droplet runs down the bezel of a Dashboard plate while it rains (desktop only, on the
  // frame's edge, never over text).
  function startDroplets(doc, host = doc?.defaultView) {
    if (!host || host.__gestaltDroplets) return () => {};
    let timer = 0;
    const tick = () => {
      const raining = /^(rain|storm)$/.test(doc.documentElement.dataset.sky || "");
      const quiet = doc.hidden || host.matchMedia?.("(prefers-reduced-motion: reduce)").matches || host.matchMedia?.("(max-width: 760px)").matches;
      const plates = raining && !quiet ? [...doc.querySelectorAll(".dashboard-panel")].filter((node) => node.getClientRects().length) : [];
      if (plates.length) {
        const plate = plates[Math.floor(Math.random() * plates.length)];
        const box = plate.getBoundingClientRect();
        const drop = doc.createElement("i");
        drop.className = "ambience-droplet";
        drop.setAttribute("aria-hidden", "true");
        drop.style.left = `${Math.round((Math.random() < .5 ? box.left : box.right) - 1)}px`;
        drop.style.top = `${Math.round(box.top + 4)}px`;
        drop.style.setProperty("--fall", `${Math.round(box.height * (.45 + Math.random() * .45))}px`);
        (doc.querySelector(".archive-shell") || doc.body).append(drop);
        drop.addEventListener("animationend", () => drop.remove(), { once: true });
        host.setTimeout(() => drop.remove(), 9000);
      }
      timer = host.setTimeout(tick, 6000 + Math.random() * 9000);
    };
    host.__gestaltDroplets = true;
    timer = host.setTimeout(tick, 4000);
    return () => { host.clearTimeout(timer); host.__gestaltDroplets = false; };
  }

  const api = Object.freeze({ kinds, phases, normalizeMode, readMode, saveMode, skyFrom, phaseFor, feed, preview, passage, mount, startDroplets });
  return api;
});
