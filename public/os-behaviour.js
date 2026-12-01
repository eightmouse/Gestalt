(function (root, factory) {
  const api = root.GestaltOsBehaviour || factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.GestaltOsBehaviour = api; api.initializeBootPresentation(); api.applyCursor(api.readCursor()); api.applyPalette(api.readPalette()); }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const startupKey = "gestalt.startup";
  const bootProfiles = Object.freeze(["staged", "probe", "stream", "verify"]);
  // The full welcome reports what has actually happened, never a scripted list. A line shows the
  // state it has when the beat arrives and changes in place if the state changes before the handoff.
  function bootReadiness({ records = 0, appearance = "night", steam = "reading", lastSession = null } = {}) {
    const count = Math.max(0, Math.floor(Number(records) || 0));
    const lines = [
      { key: "records", label: "RECORDS", value: `${String(count).padStart(2, "0")} read` },
      { key: "appearance", label: "APPEARANCE", value: appearance === "day" ? "Day" : "Night" },
      { key: "steam", label: "STEAM", value: steam === "ready" ? "Snapshot read" : steam === "offline" ? "Offline, using records" : "Reading" }
    ];
    if (typeof lastSession === "string" && lastSession) lines.push({ key: "session", label: "LAST SESSION", value: lastSession });
    return lines;
  }
  // The focus mark (the accent underline) is for people moving with the keyboard. Tab or an arrow
  // key turns it on (<html data-keyboard-nav>); a click or tap turns it off. Esc and focus that a
  // window hands back when it closes don't count, so closing things never leaves a line behind.
  function trackKeyboardFocus(doc = globalThis.document) {
    const root = doc?.documentElement;
    if (!root || root.hasAttribute("data-focus-tracking")) return false;
    root.setAttribute("data-focus-tracking", "");
    doc.addEventListener("keydown", (event) => {
      if (event.key === "Tab" || event.key?.startsWith?.("Arrow")) root.setAttribute("data-keyboard-nav", "");
    }, true);
    doc.addEventListener("pointerdown", () => root.removeAttribute("data-keyboard-nav"), true);
    return true;
  }
  // The last visit is remembered only with local memory, only on this device: one timestamp.
  const lastSessionKey = "gestalt.last-session";
  function readLastSession(storage) {
    try {
      const local = storage || globalThis.localStorage;
      if (local.getItem("gestalt.local-memory") !== "granted") return undefined;
      return local.getItem(lastSessionKey) || null;
    } catch { return undefined; }
  }
  function saveLastSession(now = new Date(), storage) {
    try {
      const local = storage || globalThis.localStorage;
      if (local.getItem("gestalt.local-memory") !== "granted") return false;
      local.setItem(lastSessionKey, now.toISOString());
      return true;
    } catch { return false; }
  }
  function lastSessionLabel(previous, now = new Date()) {
    if (previous === undefined) return null;
    const then = previous ? new Date(previous) : null;
    if (!then || Number.isNaN(then.getTime()) || then > now) return "First session";
    const day = (date) => Math.floor(new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() / 86_400_000);
    const days = day(now) - day(then);
    if (days <= 0) return "Earlier today";
    if (days === 1) return "Yesterday";
    if (days < 30) return `${days} days ago`;
    return [then.getDate(), then.getMonth() + 1].map((value) => String(value).padStart(2, "0")).join(" / ") + ` / ${then.getFullYear()}`;
  }
  const bootModules = Object.freeze({
    PROJECTS: Object.freeze({ id: "projects", order: 0, label: "Mounting process table" }),
    "LOCAL WEATHER": Object.freeze({ id: "weather", order: 1, label: "Checking local sensors" }),
    "CURRENT GAME": Object.freeze({ id: "game", order: 2, label: "Reading session slot" }),
    "LATEST LOG": Object.freeze({ id: "log", order: 3, label: "Unsealing field log" }),
    "MEMORY STATE": Object.freeze({ id: "memory", order: 4, label: "Checking memory banks" }),
    "RECENT ACTIVITY": Object.freeze({ id: "activity", order: 5, label: "Indexing recent signals" })
  });
  function initializeBootPresentation(doc = globalThis.document, random = Math.random) {
    const element = doc?.documentElement;
    if (!element) return bootProfiles[0];
    const existing = element.getAttribute("data-boot-profile");
    if (bootProfiles.includes(existing)) return existing;
    const sample = random();
    const index = Number.isFinite(sample) ? Math.max(0, Math.min(bootProfiles.length - 1, Math.floor(sample * bootProfiles.length))) : 0;
    // One visit's entropy varies the loader signal without a running randomizer.
    const detail = Math.floor((Number.isFinite(sample) ? Math.max(0, Math.min(1, sample)) : 0) * 0xffffffff) >>> 0;
    element.style?.setProperty("--boot-signal-start", `${90 + (detail >>> 2) % 301}ms`);
    element.style?.setProperty("--boot-signal-span", `${760 + (detail >>> 11) % 401}ms`);
    element.setAttribute("data-boot-profile", bootProfiles[index]);
    return bootProfiles[index];
  }
  const groups = [
    { key: "appearance", title: "APPEARANCE", options: [["night", "Night"], ["day", "Day"], ["auto", "Auto"]] },
    { key: "palette", title: "PALETTE", options: [["cold", "Cold"], ["classic", "Classic"]] },
    { key: "entry", title: "ENTRY ANIMATION", options: [["first", "First entry only"], ["always", "Every entry"], ["off", "Off"]] },
    { key: "startup", title: "NEXT STARTUP", options: [["full", "Full welcome"], ["quick", "Quick start"]] },
    { key: "pocketBoot", title: "HANDHELD BOOT", options: [["once", "Play once"], ["always", "Always"]] },
    { key: "transition", title: "SECTION TRANSITION", options: [["slide", "Slide"], ["sweep", "Sweep"], ["off", "Off"]] },
    { key: "seasonal", title: "SEASONAL DETAILS", options: [["auto", "By calendar"], ["off", "Off"]] },
    { key: "living", title: "LIVING DESK", options: [["live", "Live"], ["off", "Off"]] },
    { key: "sound", title: "SOUND", options: [["off", "Off"], ["on", "On"]] },
    { key: "navigation", title: "DESKTOP NAVIGATION", options: [["fixed", "Legacy Mode"], ["terminal", "Terminal"]] },
    { key: "cursor", title: "CURSOR", options: [["gestalt", "Gestalt"], ["system", "System"]] },
    { key: "memory", title: "MEMORY STATE", defaultValue: "trace", options: [["legacy", "Legacy Visual"], ["trace", "Code Surface"]] }
  ];
  // The cursor choice lives on <html data-cursor>; Gestalt is the default and needs no attribute.
  const cursorKey = "gestalt.cursor";
  function normalizeCursor(value) { return value === "system" ? "system" : "gestalt"; }
  function readCursor(storage) {
    try {
      const local = storage || globalThis.localStorage;
      return local.getItem("gestalt.local-memory") === "granted" ? normalizeCursor(local.getItem(cursorKey)) : "gestalt";
    } catch { return "gestalt"; }
  }
  function saveCursor(value, storage) {
    try {
      const local = storage || globalThis.localStorage;
      if (local.getItem("gestalt.local-memory") !== "granted") return false;
      local.setItem(cursorKey, normalizeCursor(value));
      return true;
    } catch { return false; }
  }
  function applyCursor(value, doc = globalThis.document) {
    const mode = normalizeCursor(value);
    if (mode === "system") doc?.documentElement?.setAttribute?.("data-cursor", "system");
    else doc?.documentElement?.removeAttribute?.("data-cursor");
    return mode;
  }
  // The palette lives on <html data-palette>; Cold is the default and needs no attribute.
  const paletteKey = "gestalt.palette";
  function normalizePalette(value) { return value === "classic" ? "classic" : "cold"; }
  function readPalette(storage) {
    try {
      const local = storage || globalThis.localStorage;
      return local.getItem("gestalt.local-memory") === "granted" ? normalizePalette(local.getItem(paletteKey)) : "cold";
    } catch { return "cold"; }
  }
  function savePalette(value, storage) {
    try {
      const local = storage || globalThis.localStorage;
      if (local.getItem("gestalt.local-memory") !== "granted") return false;
      local.setItem(paletteKey, normalizePalette(value));
      return true;
    } catch { return false; }
  }
  function applyPalette(value, doc = globalThis.document) {
    const mode = normalizePalette(value);
    if (mode === "classic") doc?.documentElement?.setAttribute?.("data-palette", "classic");
    else doc?.documentElement?.removeAttribute?.("data-palette");
    return mode;
  }
  function normalizeStartupMode(value) { return value === "quick" ? "quick" : "full"; }
  function readStartupMode(storage) {
    try {
      const local = storage || globalThis.localStorage;
      return local.getItem("gestalt.local-memory") === "granted" ? normalizeStartupMode(local.getItem(startupKey)) : "full";
    } catch { return "full"; }
  }
  function saveStartupMode(value, storage) {
    try {
      const local = storage || globalThis.localStorage;
      if (local.getItem("gestalt.local-memory") !== "granted") return false;
      local.setItem(startupKey, normalizeStartupMode(value));
      return true;
    } catch { return false; }
  }
  function normalizeValues(values = {}) {
    return Object.fromEntries(groups.map((group) => [group.key, group.options.some(([value]) => value === values?.[group.key]) ? values[group.key] : group.defaultValue || group.options[0][0]]));
  }
  function needsLocalMemory(key) { return key === "startup" || key === "pocketBoot"; }
  function preferenceNote(key, remember) {
    if (key === "entry") return '<small data-os-reduced-motion>Device reduced motion is active.</small>';
    if (key === "startup") return `<small data-os-startup-note>${remember ? "" : "Local memory required."}</small>`;
    if (key === "pocketBoot") return `<small data-os-pocket-note>${remember ? "Play once per tab session." : "Local memory is required to remember this choice."}</small>`;
    return "";
  }
  // Settings is a small control panel: a rail of four tabs (Display, Motion, Navigation, Privacy),
  // and every option is a card that says what it does. The options whose difference you can see
  // carry a small drawn preview (CSS, so it never goes stale). Handheld shows every panel stacked.
  const optionDetails = {
    appearance: { night: "Dark plates, lit screens", day: "Paper light, no glow", auto: "Day from 7:00, Night from 19:00" },
    palette: { cold: "Neutral blacks at Night, cool paper by Day", classic: "The earlier cream and olive Night, sage Day" },
    entry: { first: "The open beat plays once per visit", always: "Every record opens on the beat", off: "Records open instantly" },
    startup: { full: "Power-on, readiness and login", quick: "A short boot, straight to work" },
    pocketBoot: { once: "Boots once per session", always: "Boots on every visit" },
    transition: { slide: "Sections drift in, in sidebar order", sweep: "A scan line redraws the bay", off: "Sections switch at once" },
    seasonal: { auto: "Small touches on days that matter", off: "No seasonal touches" },
    living: { live: "The desk follows your sky and the time of day", off: "A still desk, whatever the weather" },
    sound: { off: "A silent machine", on: "Small clicks, static and hums as you use it" },
    navigation: { fixed: "The archive list stays on the left", terminal: "A full-width desk; T opens the terminal" },
    memory: { legacy: "The original drifting visual", trace: "Live code from your session" },
    cursor: { gestalt: "Ink arrow, block caret, busy dots", system: "Your device's own cursor" }
  };
  const previewed = new Set(["appearance", "palette", "living", "sound", "navigation", "memory", "cursor"]);
  const settingsTabs = [
    { id: "display", title: "Display", keys: ["appearance", "palette", "living", "sound", "cursor", "memory"] },
    { id: "motion", title: "Motion", keys: ["entry", "transition", "startup", "pocketBoot", "seasonal"] },
    { id: "navigation", title: "Navigation", keys: ["navigation"] },
    { id: "privacy", title: "Privacy", keys: [] }
  ];
  function renderGroup(group, selected, remember) {
    return `<fieldset class="os-preference" data-os-group="${group.key}"><legend>${group.title}</legend><div class="os-preference-options" data-options="${group.options.length}">${group.options.map(([value, label]) => `<label><input type="radio" name="os-${group.key}" data-os-preference="${group.key}" value="${value}"${selected[group.key] === value ? " checked" : ""}${needsLocalMemory(group.key) && !remember ? " disabled" : ""}><span class="os-option">${previewed.has(group.key) ? `<i class="os-preview" data-preview="${group.key}-${value}" aria-hidden="true"></i>` : ""}<b>${label}</b><small>${optionDetails[group.key]?.[value] || ""}</small></span></label>`).join("")}</div>${preferenceNote(group.key, remember)}</fieldset>`;
  }
  function renderGuide() {
    return `<section class="os-guide" aria-label="Guide">
      <h3>Guide</h3>
      <p>A short walk around the desk, the terminal, the palette and Settings.</p>
      <button type="button" data-os-tour>Take the tour</button>
    </section>`;
  }
  function renderPrivacy() {
    return `<section class="os-privacy" aria-label="Privacy">
      <h3>Local memory</h3>
      <p>When you allow it, Gestalt remembers a few choices on this device only: your settings, the startup you picked and when you were last here. Nothing leaves your browser, and clearing site data forgets it.</p>
      <h3>Auto Weather</h3>
      <p>The weather plate asks ipapi.co for an approximate city from your connection's IP address, then reads that city's forecast from Open-Meteo. It is never your exact place, and Gestalt does not keep it.</p>
      <h3>Waymarks</h3>
      <p>Each visit to the public archive is counted once per session by GoatCounter, which sets no cookies and keeps nothing about who you are; the Waymarks wall only shows totals. With Do Not Track or Global Privacy Control on, you pass through without a mark.</p>
    </section>`;
  }
  function renderContent(values, remember) {
    const selected = normalizeValues(values);
    return `<article class="os-behaviour-frame"><header class="window-bar"><span>// SETTINGS</span><div class="window-actions"><button type="button" data-window-action="close" data-os-close aria-label="Close Settings">close</button></div></header>
      <div class="os-behaviour-layout">
        <nav class="os-tabs" role="tablist" aria-label="Settings sections">${settingsTabs.map((tab, index) => `<button type="button" role="tab" id="os-tab-${tab.id}" aria-controls="os-panel-${tab.id}" aria-selected="${index === 0}" data-os-tab="${tab.id}"><span aria-hidden="true">&gt;</span>${tab.title}</button>`).join("")}</nav>
        <div class="os-behaviour-body">${settingsTabs.map((tab, index) => `<section class="os-panel" role="tabpanel" id="os-panel-${tab.id}" aria-labelledby="os-tab-${tab.id}" data-os-panel="${tab.id}"${index === 0 ? " data-active" : ""}>${tab.keys.map((key) => renderGroup(groups.find((group) => group.key === key), selected, remember)).join("")}${tab.id === "navigation" ? renderGuide() : ""}${tab.id === "privacy" ? renderPrivacy() : ""}</section>`).join("")}
          <footer class="os-behaviour-footnote">LOCAL MEMORY <span data-os-memory>${remember ? "ENABLED" : "SESSION ONLY"}</span></footer></div>
      </div></article>`;
  }
  function createController(host = globalThis.window) {
    const doc = host.document;
    let dialog = null, trigger = null, callbacks = null;
    let currentValues = normalizeValues(), currentRemember = false;
    function update(values, remember) {
      if (!dialog) return;
      const selected = normalizeValues(values);
      currentValues = selected;
      currentRemember = remember;
      for (const input of dialog.querySelectorAll("input[data-os-preference]")) {
        input.checked = selected[input.dataset.osPreference] === input.value;
        input.disabled = needsLocalMemory(input.dataset.osPreference) && !remember;
      }
      dialog.querySelector("[data-os-memory]").textContent = remember ? "ENABLED" : "SESSION ONLY";
      dialog.querySelector("[data-os-startup-note]").textContent = remember ? "" : "Local memory required.";
      dialog.querySelector("[data-os-pocket-note]").textContent = remember ? "Play once per tab session." : "Local memory is required to remember this choice.";
    }
    function selectTab(id) {
      if (!dialog) return;
      for (const tab of dialog.querySelectorAll("[data-os-tab]")) tab.setAttribute?.("aria-selected", String(tab.dataset?.osTab === id));
      for (const panel of dialog.querySelectorAll("[data-os-panel]")) panel.toggleAttribute?.("data-active", panel.dataset?.osPanel === id);
    }
    function close() {
      if (!dialog) return;
      const node = dialog;
      dialog = null;
      if (node.open) node.close();
      node.remove();
      if (trigger && trigger !== doc.body && trigger.isConnected && trigger.getClientRects().length && !trigger.closest("[inert]")) trigger.focus({ preventScroll: true });
      else {
        for (const control of doc.querySelectorAll("[data-search-toggle], .archive-menu-toggle")) {
          if (control.getClientRects().length && !control.closest("[inert]")) { control.focus({ preventScroll: true }); break; }
        }
      }
      trigger = null;
      callbacks = null;
    }
    function open(values, handlers, remember) {
      callbacks = handlers;
      if (dialog) { update(values, remember); return; }
      trigger = doc.activeElement;
      dialog = doc.createElement("dialog");
      dialog.className = "os-behaviour-dialog";
      dialog.setAttribute("aria-label", "Settings");
      dialog.innerHTML = renderContent(values, remember);
      currentValues = normalizeValues(values);
      currentRemember = remember;
      const dismiss = () => { const onClose = callbacks?.onClose; onClose?.(); close(); };
      dialog.addEventListener("keydown", (event) => event.stopPropagation());
      dialog.addEventListener("cancel", (event) => { event.preventDefault(); event.stopPropagation(); dismiss(); });
      dialog.addEventListener("click", (event) => {
        event.stopPropagation();
        if (event.target === dialog || event.target.closest?.("[data-os-close]")) { dismiss(); return; }
        if (event.target.closest?.("[data-os-tour]")) {
          dismiss();
          if (typeof host.CustomEvent === "function") host.dispatchEvent(new host.CustomEvent("gestalt:tour"));
          return;
        }
        const tab = event.target.closest?.("[data-os-tab]");
        if (tab) selectTab(tab.dataset.osTab);
      });
      dialog.addEventListener("change", (event) => {
        event.stopPropagation();
        const input = event.target;
        const group = groups.find((item) => item.key === input.dataset?.osPreference);
        if (input.checked && !input.disabled && group?.options.some(([value]) => value === input.value)) {
          if (callbacks?.onChange(group.key, input.value) === false) {
            update(currentValues, currentRemember);
            dialog.querySelector("[data-os-memory]").textContent = "STORAGE UNAVAILABLE";
          }
        }
      });
      doc.body.append(dialog);
      dialog.showModal();
    }
    return { open, update, close, destroy: close };
  }
  return { normalizeCursor, readCursor, saveCursor, applyCursor, normalizePalette, readPalette, savePalette, applyPalette, bootProfiles, bootReadiness, trackKeyboardFocus, readLastSession, saveLastSession, lastSessionLabel, bootModules, initializeBootPresentation, normalizeStartupMode, readStartupMode, saveStartupMode, normalizeValues, renderContent, createController };
});
