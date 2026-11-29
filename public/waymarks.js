(function (root, factory) {
  const api = root.GestaltWaymarks || factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else { root.GestaltWaymarks = api; api.countVisit(root); }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Waymarks (2.0): whoever passes through the archive leaves a carved sign, so the next traveller
  // knows they are not alone. Every visit to the public archive is counted once per browser session
  // by GoatCounter (no cookies, nothing about who you are); the wall is drawn from the shared total,
  // so everyone sees the same marks. Each visit number always carves the same glyph.
  // siteCode is the GoatCounter site ("<code>.goatcounter.com"). Empty: nothing is counted or read.
  const siteCode = "gestait";
  const sessionKey = "gestalt.waymark";
  const recentCount = 42, columns = 14, weatheredCap = 180;

  // A glyph: a stem and two or three branches on a 3 x 3 grid of points (20 wide, 24 tall), chosen
  // from the visit number by a fixed hash, so #1,284 is the same mark for everyone, forever.
  const points = [[0, 0], [10, 0], [20, 0], [0, 12], [10, 12], [20, 12], [0, 24], [10, 24], [20, 24]];
  const stems = [[1, 7], [0, 6], [2, 8], [1, 4], [4, 7]];
  const branches = [[0, 4], [2, 4], [4, 6], [4, 8], [3, 4], [4, 5], [0, 1], [1, 2], [6, 7], [7, 8], [0, 3], [2, 5], [3, 6], [5, 8], [3, 5], [0, 2], [6, 8], [1, 3], [1, 5], [3, 7], [5, 7]];
  function hash(n) {
    let x = (Math.floor(Math.abs(Number(n) || 0)) + 0x9e3779b9) >>> 0;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
    return (x ^ (x >>> 16)) >>> 0;
  }
  function glyph(n) {
    let x = hash(n);
    const take = (size) => { const value = x % size; x = Math.floor(x / size) || hash(x + 7); return value; };
    const segments = [stems[take(stems.length)]];
    const count = 2 + take(2);
    // A branch never lies along a stroke already cut (same line, overlapping), so every stroke shows.
    const along = ([a, b], [c, d]) => {
      const [p, q, r, s] = [points[a], points[b], points[c], points[d]];
      const cross = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
      if (cross(p, q, r) || cross(p, q, s)) return false;
      const axis = p[0] === q[0] ? 1 : 0, [lo, hi] = [Math.min(p[axis], q[axis]), Math.max(p[axis], q[axis])];
      return Math.max(r[axis], s[axis]) > lo && Math.min(r[axis], s[axis]) < hi;
    };
    for (let tries = 0; segments.length < count + 1 && tries < 40; tries++) {
      const branch = branches[take(branches.length)];
      if (!segments.some((cut) => along(cut, branch))) segments.push(branch);
    }
    return segments.map(([a, b]) => [...points[a], ...points[b]]);
  }
  const path = (n) => glyph(n).map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join("");

  // The wall: the newest marks deeply cut in rows (oldest top-left, newest bottom-right), and behind
  // them older marks weathered into the stone. The weathered layer is capped, so a thousand visits
  // read as well as forty.
  function seeded(seed) { let s = hash(seed) % 2147483646 + 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; }
  function wall(total) {
    const count = Math.max(0, Math.floor(Number(total) || 0));
    const first = Math.max(1, count - recentCount + 1);
    const recent = [];
    for (let n = first; n <= count; n++) recent.push(n);
    const older = Math.min(weatheredCap, first - 1);
    const random = seeded(Math.floor(count / 25));
    const weathered = Array.from({ length: older }, () => ({ n: 1 + Math.floor(random() * (first - 1)), x: Math.round(random() * 580), y: Math.round(random() * 186), opacity: Number((0.05 + random() * 0.09).toFixed(2)) }));
    return { recent, weathered };
  }
  function parseCount(value) {
    const number = Number(String(value ?? "").replace(/[^\d]/g, ""));
    return String(value ?? "").trim() && Number.isFinite(number) ? number : null;
  }

  function endpoint(host) { return siteCode ? `https://${siteCode}.goatcounter.com` : ""; }
  function quiet(host) {
    const nav = host?.navigator;
    return Boolean(nav?.globalPrivacyControl || nav?.doNotTrack === "1" || host?.doNotTrack === "1");
  }
  function publicArchive(host) {
    const name = host?.location?.hostname || "";
    return Boolean(name) && !/^(localhost|127\.0\.0\.1|\[::1\]|::1)$/.test(name) && !name.endsWith(".localhost") && !name.endsWith(".test") && host?.location?.protocol === "https:";
  }
  function session(host) {
    try { return JSON.parse(host.sessionStorage.getItem(sessionKey) || "null"); } catch { return null; }
  }
  function remember(host, value) {
    try { host.sessionStorage.setItem(sessionKey, JSON.stringify(value)); } catch {}
  }
  // Counted once per browser session, and only on the public archive, by a pixel request.
  function countVisit(host = globalThis.window) {
    if (!host?.document || !endpoint(host) || !publicArchive(host) || quiet(host) || host.navigator?.webdriver) return false;
    if (session(host)) return false;
    remember(host, { counted: true, number: null });
    const image = new host.Image();
    image.referrerPolicy = "no-referrer";
    image.src = `${endpoint(host)}/count?p=${encodeURIComponent("/")}&t=Gestalt&rnd=${Date.now().toString(36)}`;
    return true;
  }
  let reading = null;
  function readCounts(host = globalThis.window) {
    if (!endpoint(host) || typeof host?.fetch !== "function") return Promise.resolve(null);
    reading ??= Promise.all(["", "?start=week"].map((query) => host.fetch(`${endpoint(host)}/counter/TOTAL.json${query}`, { credentials: "omit", referrerPolicy: "no-referrer" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => parseCount(data?.count))
      .catch(() => null)))
      .then(([total, week]) => total === null ? null : { total, week: week ?? 0 })
      .finally(() => { setTimeout(() => { reading = null; }, 60_000); });
    return reading;
  }

  // What the window says, in the archive's voice.
  function message({ total = null, week = 0, yours = null, why = "" } = {}) {
    const n = (value) => Number(value).toLocaleString("en-GB");
    if (total === null) return { lead: "The wall can't be read from here right now.", mark: why || "Marks are still kept." };
    if (!yours && !total) return { lead: "No one has passed through yet.", mark: why || "The wall is waiting for its first mark." };
    const before = yours ? Math.max(0, yours - 1) : total;
    const lead = before === 0 ? "No one passed through before you." : `${n(before)} ${before === 1 ? "has" : "have"} passed through${yours ? " before you" : ""}.${week ? ` ${n(week)} this week.` : ""}`;
    const mark = yours ? (before === 0 ? `Yours is the first mark: № ${n(yours)}.` : `Your mark is cut: № ${n(yours)}. You are not alone.`) : why || "You are not alone.";
    return { lead, mark };
  }

  function escape(text) { return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }
  function renderWall(total, yours) {
    const { recent, weathered } = wall(total);
    const rows = Math.ceil(recentCount / columns);
    const offset = recentCount - recent.length;
    const cut = recent.map((n, index) => {
      const slot = index + offset, column = slot % columns, row = Math.floor(slot / columns);
      const own = n === yours;
      const depth = (0.32 + 0.6 * (index + 1) / recent.length).toFixed(2);
      return `<path class="waymark${own ? " is-yours" : ""}" d="${path(n)}" transform="translate(${18 + column * 41} ${16 + row * (186 / rows)})" style="--depth: ${own ? 1 : depth}"${own ? ' pathLength="1"' : ""}/>`;
    }).join("");
    const worn = weathered.map(({ n, x, y, opacity }) => `<path d="${path(n)}" transform="translate(${x} ${y}) scale(.7)" style="opacity: ${opacity}"/>`).join("");
    return `<svg class="waymark-wall" viewBox="0 0 600 210" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g class="waymark-weathered">${worn}</g><g class="waymark-cut">${cut}</g></svg>`;
  }
  function renderContent(state) {
    const { lead, mark } = message(state);
    const label = state.total === null ? "No marks could be read." : `A wall of carved marks, one for each visit; the newest ${Math.min(state.total, recentCount)} are cut deep.`;
    return `<article class="os-behaviour-frame waymark-frame"><header class="window-bar"><span>// WAYMARKS</span><div class="window-actions"><button type="button" data-window-action="close" data-waymark-close aria-label="Close Waymarks">close</button></div></header>
      <div class="waymark-body"><figure class="waymark-stone" role="img" aria-label="${escape(label)}">${state.total === null ? renderWall(0, null) : renderWall(state.total, state.yours)}</figure>
      <p class="waymark-line">${escape(lead)}<br><b>${escape(mark)}</b></p></div></article>`;
  }

  // The window, shared by both readers.
  let dialog = null, trigger = null;
  function close() {
    if (!dialog) return;
    const node = dialog;
    dialog = null;
    if (node.open) node.close();
    node.remove();
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    trigger = null;
  }
  function open(host = globalThis.window) {
    const doc = host?.document;
    if (!doc || dialog) return;
    trigger = doc.activeElement;
    dialog = doc.createElement("dialog");
    dialog.className = "os-behaviour-dialog waymark-dialog";
    dialog.setAttribute("aria-label", "Waymarks");
    dialog.setAttribute("aria-busy", "true");
    dialog.innerHTML = `<article class="os-behaviour-frame waymark-frame"><header class="window-bar"><span>// WAYMARKS</span><div class="window-actions"><button type="button" data-window-action="close" data-waymark-close aria-label="Close Waymarks">close</button></div></header><div class="waymark-body"><p class="waymark-line">Reading the wall…</p></div></article>`;
    dialog.addEventListener("keydown", (event) => event.stopPropagation());
    dialog.addEventListener("cancel", (event) => { event.preventDefault(); close(); });
    dialog.addEventListener("click", (event) => {
      event.stopPropagation();
      if (event.target === dialog || event.target.closest?.("[data-waymark-close]")) close();
    });
    doc.body.append(dialog);
    dialog.showModal();
    const node = dialog;
    readCounts(host).then((counts) => {
      if (dialog !== node) return;
      const visit = session(host);
      let yours = null, why = "";
      if (counts && visit?.counted) {
        yours = visit.number ?? counts.total + 1;
        if (visit.number == null) remember(host, { ...visit, number: yours, carved: false });
      } else if (!endpoint(host)) why = "The wall isn't connected yet.";
      else if (quiet(host)) why = "You asked not to be tracked, so you pass through without a mark.";
      else if (!publicArchive(host)) why = "Marks are only cut on the public archive.";
      const total = counts ? Math.max(counts.total, yours ?? 0) : null;
      node.innerHTML = renderContent({ total, week: counts?.week ?? 0, yours, why });
      node.removeAttribute("aria-busy");
      const carve = yours && !session(host)?.carved && !host.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (carve) { node.querySelector(".waymark.is-yours")?.classList.add("is-carving"); remember(host, { ...session(host), carved: true }); }
    });
  }

  return Object.freeze({ siteCode, glyph, path, wall, parseCount, message, publicArchive, quiet, countVisit, readCounts, renderContent, open, close });
});
