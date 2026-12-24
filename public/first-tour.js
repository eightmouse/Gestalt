(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GestaltTour = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // The first-landing orientation: five short steps that light one real part of the desk at a time.
  // It runs once on a desktop's first visit (with local memory it never runs again; without it, once
  // per page load) and can be replayed from System Tips or the command palette.
  const doneKey = "gestalt.tour";
  const doneRevision = "seen-v1";
  const steps = Object.freeze([
    { id: "welcome", title: "Welcome to Gestalt", body: "A personal archive run like an old machine: projects, games and field notes, filed as they happen." },
    { id: "desk", target: ".workspace .dashboard-grid", title: "The desk", body: "Each plate is a live readout. Open one to step into its section." },
    { id: "terminal", target: ".desktop-nav-terminal", fallback: ".sidebar", title: "Terminal", key: "T", body: "Every section lives here. Press T anywhere to open it; arrow keys move, Enter opens.", fallbackBody: "Every section lives in this list on the left." },
    { id: "palette", target: ".workspace-header > .command-panel:not([data-closing])", title: "Palette and search", key: "~", body: "Press ~ (or Ctrl K) from anywhere to jump to any entry, note or command. Press S to search the web." },
    { id: "settings", title: "Customize your experience", body: "Look, motion and navigation can all be changed in Settings, the gear at the foot of the palette. The tour waits there too." }
  ]);
  const desktopQuery = "(min-width: 761px) and (hover: hover) and (pointer: fine)";

  function readDone(storage) {
    try {
      const local = storage || globalThis.localStorage;
      return local.getItem("gestalt.local-memory") === "granted" && local.getItem(doneKey) === doneRevision;
    } catch { return false; }
  }
  function saveDone(storage) {
    try {
      const local = storage || globalThis.localStorage;
      if (local.getItem("gestalt.local-memory") !== "granted") return false;
      local.setItem(doneKey, doneRevision);
      return true;
    } catch { return false; }
  }

  // Where the card sits beside a lit rectangle: to its right, else its left, else below or above,
  // always inside the viewport.
  function placeCard(rect, card, viewport, gap = 18) {
    const margin = 16;
    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
    if (!rect) return { left: (viewport.width - card.width) / 2, top: (viewport.height - card.height) / 2 };
    const middle = rect.top + rect.height / 2 - card.height / 2;
    if (rect.right + gap + card.width <= viewport.width - margin) return { left: rect.right + gap, top: clamp(middle, margin, viewport.height - card.height - margin) };
    if (rect.left - gap - card.width >= margin) return { left: rect.left - gap - card.width, top: clamp(middle, margin, viewport.height - card.height - margin) };
    const left = clamp(rect.left + rect.width / 2 - card.width / 2, margin, viewport.width - card.width - margin);
    if (rect.bottom + gap + card.height <= viewport.height - margin) return { left, top: rect.bottom + gap };
    if (rect.top - gap - card.height >= margin) return { left, top: rect.top - gap - card.height };
    return { left, top: viewport.height - card.height - margin };
  }

  function createTour(host = globalThis.window, options = {}) {
    const doc = host.document;
    let overlay = null, index = 0, frame = null, shownThisPage = false, returnFocus = null, passing = false, pending = null;
    const desktop = () => host.matchMedia?.(desktopQuery).matches ?? false;
    const shell = () => doc.querySelector(".archive-shell");
    const wideNav = () => shell()?.hasAttribute("data-nav-wide");
    const terminalOpen = () => shell()?.hasAttribute("data-nav-open");
    const reduced = () => host.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

    function stepTarget(step) {
      if (!step.target) return null;
      if (step.id === "terminal" && !wideNav()) return doc.querySelector(step.fallback);
      const node = doc.querySelector(step.target);
      return node && node.getBoundingClientRect().width ? node : null;
    }
    function openTerminal() {
      if (!wideNav() || terminalOpen()) return;
      passing = true;
      try { doc.dispatchEvent(new host.KeyboardEvent("keydown", { key: "t", bubbles: true, cancelable: true })); }
      finally { passing = false; }
    }
    function closeTerminal() {
      if (terminalOpen()) shell()?.querySelector(".desktop-nav-terminal [data-desktop-nav-dismiss]")?.click();
    }
    // The palette step opens the real palette, as the terminal step opens the terminal.
    const livePalette = () => doc.querySelector(".workspace-header > .command-panel:not([data-closing])");
    function openPalette() {
      if (livePalette()) return;
      passing = true;
      try { doc.dispatchEvent(new host.KeyboardEvent("keydown", { key: "~", bubbles: true, cancelable: true })); }
      finally { passing = false; }
    }
    function closePalette() {
      livePalette()?.querySelector("[data-palette-close]")?.click();
    }
    function track() {
      frame = null;
      if (!overlay) return;
      const step = steps[index];
      const target = stepTarget(step);
      const rect = target?.getBoundingClientRect();
      const hole = overlay.querySelector(".gestalt-tour-hole");
      const card = overlay.querySelector(".gestalt-tour-card");
      overlay.toggleAttribute("data-tour-target", Boolean(rect));
      if (rect) {
        const pad = 8;
        Object.assign(hole.style, { left: `${rect.left - pad}px`, top: `${rect.top - pad}px`, width: `${rect.width + pad * 2}px`, height: `${rect.height + pad * 2}px` });
      }
      // A step whose target is still arriving (the palette waits for the terminal to fold away) keeps
      // the card where it was, so it glides once to its place instead of jumping to the middle first.
      const waiting = step.target && !rect;
      if (waiting && card.style.left) { frame = host.requestAnimationFrame(track); return; }
      const place = placeCard(rect ? { left: rect.left - 8, top: rect.top - 8, right: rect.right + 8, bottom: rect.bottom + 8, width: rect.width + 16, height: rect.height + 16 } : null,
        { width: card.offsetWidth, height: card.offsetHeight }, { width: host.innerWidth, height: host.innerHeight });
      card.style.left = `${Math.round(place.left)}px`;
      card.style.top = `${Math.round(place.top)}px`;
      frame = host.requestAnimationFrame(track);
    }
    function render() {
      const step = steps[index];
      if (step.id === "terminal") { closePalette(); openTerminal(); }
      else if (step.id === "palette") {
        closeTerminal();
        // An open terminal takes every key, so wait for it to finish folding away first.
        let tries = 0;
        const attempt = () => {
          if (!overlay || steps[index].id !== "palette") return;
          if (!terminalOpen()) { openPalette(); return; }
          if (++tries < 120) host.setTimeout(attempt, 50);
        };
        attempt();
      }
      else { closeTerminal(); closePalette(); }
      const body = step.id === "terminal" && !wideNav() ? step.fallbackBody : step.body;
      const last = index === steps.length - 1;
      overlay.querySelector(".gestalt-tour-card").innerHTML = `
        <header><span>// ORIENTATION</span><span>${index + 1}/${steps.length}</span></header>
        <h2 id="gestalt-tour-title">${step.key ? `<kbd>${step.key}</kbd>` : ""}${step.title}</h2>
        <p>${body}</p>
        <footer>
          <button type="button" data-tour-skip>${last ? "Close" : "Skip"}</button>
          <span>
            ${index > 0 ? '<button type="button" data-tour-back>Back</button>' : ""}
            ${last && options.openSettings ? '<button type="button" data-tour-settings>Open Settings</button>' : ""}
            <button type="button" data-tour-next data-tour-primary>${last ? "Done" : "Next"}</button>
          </span>
        </footer>`;
      overlay.setAttribute("data-tour-step", step.id);
      overlay.querySelector("[data-tour-primary]")?.focus({ preventScroll: true });
      // Place it now, then keep following the target (windows open, scroll and resize under it).
      if (frame !== null) host.cancelAnimationFrame(frame);
      track();
    }
    function go(next) {
      if (!overlay) return;
      if (next >= steps.length) { finish(); return; }
      index = Math.max(0, next);
      render();
    }
    function finish(then) {
      if (!overlay) return;
      saveDone();
      closeTerminal();
      closePalette();
      if (frame !== null) host.cancelAnimationFrame(frame);
      frame = null;
      host.removeEventListener("keydown", keydown, true);
      const leaving = overlay;
      overlay = null;
      doc.documentElement.removeAttribute("data-tour-open");
      leaving.setAttribute("data-tour-leaving", "");
      host.setTimeout(() => leaving.remove(), reduced() ? 0 : 220);
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      returnFocus = null;
      then?.();
    }
    function click(event) {
      const button = event.target.closest?.("button");
      if (!button) return;
      if (button.hasAttribute("data-tour-next")) go(index + 1);
      else if (button.hasAttribute("data-tour-back")) go(index - 1);
      else if (button.hasAttribute("data-tour-skip")) finish();
      else if (button.hasAttribute("data-tour-settings")) finish(() => options.openSettings?.());
    }
    // The tour listens before anything else on the page (the open terminal swallows keys), so its
    // keys always work: → or Enter next, ← back, Esc skip, Tab stays inside the card.
    function keydown(event) {
      if (!overlay || passing) return;
      const key = event.key;
      if (key === "Escape") { event.preventDefault(); event.stopPropagation(); finish(); return; }
      if (key === "ArrowRight") { event.preventDefault(); event.stopPropagation(); go(index + 1); return; }
      if (key === "ArrowLeft") { event.preventDefault(); event.stopPropagation(); go(index - 1); return; }
      if (key === "Tab") {
        const buttons = [...overlay.querySelectorAll("button")];
        const at = buttons.indexOf(doc.activeElement);
        event.preventDefault(); event.stopPropagation();
        buttons[(at + (event.shiftKey ? buttons.length - 1 : 1) + buttons.length) % buttons.length]?.focus();
        return;
      }
      if (key === "Enter" || key === " ") {
        if (!overlay.contains(doc.activeElement)) { event.preventDefault(); event.stopPropagation(); go(index + 1); }
        return;
      }
      // Everything else (T, ~, S, typing) waits until the tour is over.
      event.stopPropagation();
      if (key && key.length === 1) event.preventDefault();
    }
    function start() {
      if (overlay || !doc.body || doc.querySelector(".gestalt-tour:not([data-tour-leaving])")) return false;
      cancelPending();
      shownThisPage = true;
      index = 0;
      // The tour is about the desk, so taken from a section (or over an open entry) it goes home first.
      if (!doc.querySelector(".workspace .dashboard-grid") || doc.querySelector(".record-window")) options.goHome?.();
      returnFocus = doc.activeElement;
      overlay = doc.createElement("div");
      overlay.className = "gestalt-tour";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-labelledby", "gestalt-tour-title");
      overlay.innerHTML = '<div class="gestalt-tour-veil" aria-hidden="true"></div><div class="gestalt-tour-hole" aria-hidden="true"></div><section class="gestalt-tour-card"></section>';
      // The tour's clicks stay its own: nothing on the page treats them as a click "outside" (which
      // would close the open palette under the card on mouse-down).
      for (const type of ["pointerdown", "mousedown"]) overlay.addEventListener(type, (event) => event.stopPropagation());
      overlay.addEventListener("click", (event) => { click(event); event.stopPropagation(); });
      doc.body.append(overlay);
      doc.documentElement.setAttribute("data-tour-open", "");
      host.addEventListener("keydown", keydown, true);
      render();
      return true;
    }
    // Called whenever the desk settles or gets busy: starts the tour on a first desktop visit, at most
    // once a page. An open or minimized entry (someone arriving by a shared link) is read first; the tour
    // waits until it is closed.
    const reading = () => Boolean(doc.querySelector(".record-window"));
    function cancelPending() {
      if (pending !== null) host.clearTimeout(pending);
      pending = null;
    }
    function maybeStart(ready) {
      if (!ready || reading()) { cancelPending(); return false; }
      if (pending !== null || shownThisPage || overlay || !desktop() || readDone()) return false;
      pending = host.setTimeout(() => { pending = null; if (!overlay && desktop() && !reading()) start(); }, reduced() ? 0 : 900);
      return true;
    }
    // Settings asks for the tour with a "gestalt:tour" event. The first visit (the page load the tour
    // runs on by itself) is marked on <html data-first-visit>, which is when System Tips is shown.
    const replay = () => { start(); };
    host.addEventListener?.("gestalt:tour", replay);
    if (!readDone()) doc.documentElement?.setAttribute("data-first-visit", "");
    return {
      start, maybeStart, finish: () => finish(),
      destroy() { host.removeEventListener?.("gestalt:tour", replay); cancelPending(); finish(); },
      get open() { return Boolean(overlay); },
      get step() { return overlay ? steps[index].id : null; }
    };
  }

  return Object.freeze({ steps, readDone, saveDone, placeCard, createTour });
});
