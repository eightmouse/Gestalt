(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GestaltSeasonal = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const key = "gestalt.seasonal-details";
  const halloween = Object.freeze([
    Object.freeze({ placement: "projects-web", image: "public/images/seasonal/halloween-web.svg" }),
    Object.freeze({ placement: "game-pumpkin", image: "public/images/seasonal/october.svg", glowImage: "public/images/seasonal/october-glow.svg" }),
    Object.freeze({ placement: "memory-hanging", image: "public/images/seasonal/halloween-hanging.svg" }),
    Object.freeze({ placement: "log-web", image: "public/images/seasonal/halloween-web.svg" })
  ]);
  const newYear = Object.freeze([
    Object.freeze({ placement: "projects-ribbon", image: "public/images/seasonal/january-ribbon.svg" }),
    Object.freeze({ placement: "game-year-seal", image: "public/images/seasonal/january-seal.svg" }),
    Object.freeze({ placement: "memory-star", image: "public/images/seasonal/january-star.svg" })
  ]);
  // December (2.0): no stickers. The salvaged desk notices the season by itself: a strand of indicator
  // lamps along the header rule, frost on the Dashboard plates, light snow behind the desk at Night, and a
  // countdown to the winter signal in Memory State and the handheld console. On the 24th and 25th every
  // lamp holds steady and the greeting changes.
  const seasons = Object.freeze({
    9: Object.freeze({ id: "october", decorations: halloween, effects: Object.freeze([]) }),
    11: Object.freeze({ id: "december", decorations: Object.freeze([]), effects: Object.freeze(["lamps", "frost", "snow", "countdown"]) }),
    0: Object.freeze({ id: "january", decorations: newYear, effects: Object.freeze([]) })
  });

  function normalizeMode(value) { return value === "off" ? "off" : "auto"; }
  function readMode(storage) {
    try { return normalizeMode((storage || globalThis.localStorage).getItem(key)); }
    catch { return "auto"; }
  }
  function saveMode(value, storage) {
    try { (storage || globalThis.localStorage).setItem(key, normalizeMode(value)); }
    catch { /* The preference still applies for this visit if storage is blocked. */ }
  }
  const valid = (date) => date instanceof Date && Number.isFinite(date.getTime());
  function seasonFor(date, mode = "auto") {
    if (normalizeMode(mode) === "off" || !valid(date)) return null;
    return seasons[date.getMonth()] || null;
  }
  const december = (date, mode) => seasonFor(date, mode)?.id === "december";
  // The 24th and 25th: the lamps hold steady.
  function isEve(date, mode = "auto") { return december(date, mode) && (date.getDate() === 24 || date.getDate() === 25); }
  // Where the year stands against the winter signal (the 25th), in the archive's words.
  function countdown(date, mode = "auto") {
    if (!december(date, mode)) return null;
    const days = 25 - date.getDate();
    if (days > 1) return { days, line: `${days} days to the winter signal` };
    if (days === 1) return { days, line: "one night to the winter signal" };
    if (days === 0) return { days, line: "winter signal received" };
    return { days, line: "the winter signal lingers" };
  }
  // The Dashboard greeting on the 24th and 25th; otherwise the reader keeps its own.
  function greeting(date, mode = "auto") {
    if (!isEve(date, mode)) return null;
    return date.getDate() === 24 ? "Merry Christmas Eve." : "Merry Christmas.";
  }
  // A December passage for Memory State's idle stream (display text only, never evaluated).
  function passage(date, mode = "auto") {
    const count = countdown(date, mode);
    if (!count) return null;
    return Object.freeze([`// ${count.line}`, `const lamps = desk.strand(${Math.max(count.days, 0)});`, "yield lamps.glow();", "await signal.next();"]);
  }

  // Applies the season to a page: marks the root, keeps the lamp strand on the header rule and the snow
  // layer behind the desk, and fills any countdown slot. Safe to call on every render or clock tick.
  function mount(doc, date = new Date(), mode = "auto") {
    const root = doc?.documentElement;
    const view = doc?.defaultView;
    if (!root || !doc.body) return null;
    if (view && !view.GestaltSeasonal) view.GestaltSeasonal = api;
    const detail = seasonFor(date, mode);
    const effects = detail?.effects || [];
    if (detail?.effects.length) root.dataset.season = detail.id; else delete root.dataset.season;
    root.toggleAttribute("data-season-eve", isEve(date, mode));
    // Snow lives on the page behind the desk; the lamps live inside the desk, so windows and dialogs
    // cover them the way they cover the header.
    const shell = doc.querySelector(".archive-shell");
    const ensure = (className, parent, build) => {
      let node = parent.querySelector(`:scope > .${className}`);
      if (!node) { doc.querySelectorAll(`.${className}`).forEach((old) => old.remove()); node = doc.createElement("div"); node.className = className; node.setAttribute("aria-hidden", "true"); build(node); parent.append(node); }
      return node;
    };
    const drop = (className) => doc.querySelectorAll(`.${className}`).forEach((node) => node.remove());
    // The handheld keeps its own look: December's lamps and snow are a desktop thing.
    const handheld = Boolean(view?.matchMedia?.("(max-width: 760px)").matches);
    if (effects.includes("snow") && !handheld) ensure("season-snow", doc.body, (node) => { node.innerHTML = "<i></i><i></i>"; }); else drop("season-snow");
    // On the handheld the strand hangs from the bar itself, so it moves, slides away and fades with it.
    if (effects.includes("lamps") && shell && !handheld) placeLamps(doc, ensure("season-lamps", shell, () => {})); else drop("season-lamps");
    const count = effects.includes("countdown") ? countdown(date, mode) : null;
    doc.querySelectorAll("[data-season-countdown]").forEach((slot) => {
      slot.hidden = !count;
      slot.textContent = count ? count.line.toUpperCase() : "";
    });
    if (view && !view.__gestaltSeasonResize) {
      view.__gestaltSeasonResize = true;
      view.addEventListener("resize", () => { const lamps = doc.querySelector(".season-lamps"); if (lamps) placeLamps(doc, lamps); });
    }
    return detail;
  }
  // The strand hangs along the visible header rule: the handheld bar, or the desktop masthead.
  function placeLamps(doc, strand) {
    const header = [...doc.querySelectorAll(".pocket-header, .workspace-header")].find((node) => node.getClientRects().length && node.getBoundingClientRect().width > 0);
    if (!header) { strand.hidden = true; return; }
    const box = header.getBoundingClientRect();
    strand.hidden = false;
    strand.style.setProperty("--strand-left", `${Math.round(box.left)}px`);
    strand.style.setProperty("--strand-top", `${Math.round(box.bottom)}px`);
    strand.style.setProperty("--strand-width", `${Math.round(box.width)}px`);
    const bulbs = Math.max(6, Math.min(48, Math.round(box.width / 34)));
    if (strand.childElementCount !== bulbs) {
      // A loose deterministic scatter of colours and beats; one bulb near the middle is failing.
      strand.innerHTML = Array.from({ length: bulbs }, (_, i) => `<i style="--i: ${i}; --hue: ${i % 3}; --beat: ${(2.6 + ((i * 37) % 23) / 10).toFixed(1)}s; --lag: -${((i * 53) % 41) / 10}s"${i === Math.floor(bulbs / 2) + 2 ? " data-failing" : ""}></i>`).join("");
    }
    // On the handheld the strand parts around the console's pull tab in the middle of the bar.
    const handheld = header.classList.contains("pocket-header");
    const spread = (box.width - 24) / Math.max(1, bulbs - 1);
    [...strand.children].forEach((bulb, i) => bulb.toggleAttribute("data-gap", handheld && Math.abs(12 + i * spread - box.width / 2) < 52));
  }
  const api = Object.freeze({ normalizeMode, readMode, saveMode, seasonFor, isEve, countdown, greeting, passage, mount });
  return api;
});
