(function (root, factory) {
  const api = root.GestaltRelic || factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GestaltRelic = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // The handheld as a relic (2.0): a salvaged field device. Its home is the core dial, a ring of the
  // archive's sections under the thumb. Turn it (swipe, wheel, tap a mark, arrow keys) and the face
  // above reads the section that sits under the needle; press the core to enter. Both readers render
  // the same markup; the static reader enters through its data-open-section delegation, the Studio
  // passes onEnter.
  const step = 40;
  const dialKey = "gestalt.relic-dial";
  const escapeDefault = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const pad = (n) => String(n).padStart(2, "0");

  // What the face reads for each section: a live count in the archive's words.
  function readouts(records = []) {
    const of = (section) => records.filter((record) => record?.section === section);
    const active = /^(active|in progress|playing|working)$/i;
    const broadcastState = (record) => /^(recovered|watched|completed|finished|done)$/i.test(record.status || "") ? "recovered" : /^(standby|on hold|on break)$/i.test(record.status || "") ? "standby" : /^(signal lost|dropped|lost|abandoned)$/i.test(record.status || "") ? "lost" : "receiving";
    const broadcasts = of("broadcasts");
    const gameSession = (record) => record.gamePlacement === "session" || record.meta?.gamePlacement === "session";
    return {
      projects: `${pad(of("projects").filter((record) => active.test(record.status || "")).length)} ACTIVE · ${pad(of("projects").length)} FILED`,
      games: `${pad(of("games").filter(gameSession).length)} IN SESSION · ${pad(of("games").length)} LOGGED`,
      broadcasts: `${pad(broadcasts.filter((r) => broadcastState(r) === "recovered").length)} RECOVERED · ${pad(broadcasts.filter((r) => broadcastState(r) === "receiving").length)} RECEIVING`,
      logs: `${pad(of("logs").length)} FIELD NOTES`,
      setup: `${pad(of("setup").length)} ENTRIES ON THE BENCH`,
      archive: `${pad(of("archive").length + of("logs").length)} RECORDS IN THE VAULT`
    };
  }

  function savedIndex(count, host = globalThis.window) {
    try { const value = Number(host?.sessionStorage?.getItem(dialKey)); return Number.isInteger(value) && value >= 0 && value < count ? value : null; } catch { return null; }
  }

  // entries: [[id, code, label], ...] (pocket.directory); latest: { id, title } or null.
  function renderHome(entries, { readout = {}, latest = null, start = 0, escape = escapeDefault } = {}) {
    const index = Math.max(0, Math.min(entries.length - 1, start));
    const [id, , label] = entries[index] || ["projects", "02", "Projects"];
    const marks = entries.map(([section, number, name], k) => `<button class="relic-mark" type="button" tabindex="-1" data-relic-mark="${k}" data-section="${escape(section)}" data-code="${escape(number)}" data-label="${escape(name)}" data-readout="${escape(readout[section] || "")}" style="--k: ${k}" aria-label="${escape(name)}"${k === index ? " data-current" : ""}><span>${escape(name.toUpperCase())}</span></button>`).join("");
    return `<div class="relic-home" data-relic-home data-index="${index}" style="--turn: ${index}">
      <div class="relic-face" aria-live="polite">
        <small class="relic-code" data-relic-code>${pad(index + 1)} / ${pad(entries.length)}</small>
        <h1 class="relic-name" data-relic-name>${escape(label)}</h1>
        <p class="relic-readout" data-relic-readout>${escape(readout[id] || "")}</p>
      </div>
      ${latest ? `<button class="relic-latest" type="button" data-open-record="${escape(latest.id)}" data-relic-latest="${escape(latest.id)}"><small>LATEST FIELD NOTE</small><strong>${escape(latest.title)}</strong></button>` : ""}
      <div class="relic-dial" tabindex="0" aria-label="Section dial. Left and right turn it, Enter opens the section." aria-roledescription="dial">
        <div class="relic-ring" aria-hidden="true"><i class="relic-ticks"></i>${marks}</div>
        <i class="relic-needle" aria-hidden="true"></i>
        <button class="relic-core" type="button" data-open-section="${escape(id)}" data-relic-enter aria-label="Open ${escape(label)}"><span class="nav-mark" data-icon="${escape(id)}" aria-hidden="true"></span><small>ENTER</small></button>
      </div>
      <nav class="relic-sections" aria-label="Archive sections">${entries.map(([section, , name]) => `<button type="button" data-open-section="${escape(section)}">${escape(name)}</button>`).join("")}</nav>
    </div>`;
  }

  function bindDial(node, { onEnter = null, onLatest = null, host = globalThis.window } = {}) {
    const home = node?.matches?.("[data-relic-home]") ? node : node?.querySelector?.("[data-relic-home]");
    if (!home) return () => {};
    const dial = home.querySelector(".relic-dial");
    const ring = home.querySelector(".relic-ring");
    const marks = [...home.querySelectorAll(".relic-mark")];
    const core = home.querySelector(".relic-core");
    const reduced = () => host.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let index = Number(home.dataset.index) || 0, drag = null;
    function select(next, { buzz = true } = {}) {
      const target = Math.max(0, Math.min(marks.length - 1, next));
      ring.style.removeProperty("--drag");
      if (target === index) return;
      const changed = true;
      index = target;
      const mark = marks[index];
      home.dataset.index = String(index);
      home.style.setProperty("--turn", String(index));
      marks.forEach((entry, k) => entry.toggleAttribute("data-current", k === index));
      // The position on the dial (the Dashboard is not on the handheld dial).
      home.querySelector("[data-relic-code]").textContent = `${pad(index + 1)} / ${pad(marks.length)}`;
      home.querySelector("[data-relic-name]").textContent = mark.dataset.label;
      home.querySelector("[data-relic-readout]").textContent = mark.dataset.readout;
      core.dataset.openSection = mark.dataset.section;
      core.setAttribute("aria-label", `Open ${mark.dataset.label}`);
      core.querySelector(".nav-mark")?.setAttribute("data-icon", mark.dataset.section);
      try { host.sessionStorage?.setItem(dialKey, String(index)); } catch {}
      if (changed && buzz && !reduced()) { try { host.navigator?.vibrate?.(8); } catch {} }
      if (changed) { home.classList.remove("is-turned"); void home.offsetWidth; home.classList.add("is-turned"); }
    }
    const onDown = (event) => {
      if (event.button !== 0 || event.target.closest(".relic-core")) return;
      drag = { x: event.clientX, id: event.pointerId, moved: false, mark: event.target.closest(".relic-mark") };
    };
    const onMove = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 6) return;
      if (!drag.moved) { drag.moved = true; dial.setPointerCapture?.(event.pointerId); home.classList.add("is-dragging"); }
      ring.style.setProperty("--drag", `${(dx / 64) * step}deg`);
    };
    const onUp = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const { moved, x, mark } = drag;
      drag = null;
      home.classList.remove("is-dragging");
      if (!moved) { if (mark) select(Number(mark.dataset.relicMark)); return; }
      select(index - Math.round((event.clientX - x) / 64));
    };
    const onWheel = (event) => {
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      event.preventDefault();
      select(index + Math.sign(delta));
    };
    const onKey = (event) => {
      if (event.key === "ArrowRight" || event.key === "ArrowDown") { event.preventDefault(); select(index + 1); }
      else if (event.key === "ArrowLeft" || event.key === "ArrowUp") { event.preventDefault(); select(index - 1); }
      else if (event.key === "Home" || event.key === "End") { event.preventDefault(); select(event.key === "Home" ? 0 : marks.length - 1); }
      else if (event.key === "Enter" && event.target === dial) { event.preventDefault(); core.click(); }
    };
    const onClick = (event) => {
      if (event.target.closest(".relic-core") && onEnter) { event.preventDefault(); event.stopPropagation(); onEnter(core.dataset.openSection); }
      else if (event.target.closest(".relic-sections [data-open-section]") && onEnter) { event.preventDefault(); event.stopPropagation(); onEnter(event.target.closest("[data-open-section]").dataset.openSection); }
      else if (event.target.closest("[data-relic-latest]") && onLatest) { event.preventDefault(); event.stopPropagation(); onLatest(event.target.closest("[data-relic-latest]").dataset.relicLatest); }
    };
    dial.addEventListener("pointerdown", onDown);
    dial.addEventListener("pointermove", onMove);
    dial.addEventListener("pointerup", onUp);
    dial.addEventListener("pointercancel", onUp);
    dial.addEventListener("wheel", onWheel, { passive: false });
    dial.addEventListener("keydown", onKey);
    home.addEventListener("click", onClick);
    return () => {
      dial.removeEventListener("pointerdown", onDown);
      dial.removeEventListener("pointermove", onMove);
      dial.removeEventListener("pointerup", onUp);
      dial.removeEventListener("pointercancel", onUp);
      dial.removeEventListener("wheel", onWheel);
      dial.removeEventListener("keydown", onKey);
      home.removeEventListener("click", onClick);
    };
  }

  // ---------- Section modules (pass 2): Projects as a depth stack, Games as a cartridge reader ----------
  // Studio records keep extra fields under meta; the static export keeps them at the top level.
  const field = (record, key) => record?.meta?.[key] ?? record?.[key];
  const shortDay = (value) => { const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + " / " + m[2] : ""; };
  function nextStop(record) {
    const stops = Array.isArray(record?.milestones) ? record.milestones : [];
    return stops.find((stop) => Number(stop?.progress) < 100)?.label || "";
  }
  function moduleHead(kind, { code = "", label = "", readout = "", escape }) {
    return '<header class="relic-module-head"><button class="relic-back" type="button" data-home data-relic-back aria-label="Back to the dial">&lsaquo; DIAL</button><div><small>' + escape(code) + '</small><h2>' + escape(label) + '</h2></div><p>' + escape(readout) + '</p></header>';
  }
  function groupSwitch(groups, escape) {
    if (groups.length < 2) return "";
    return '<div class="relic-switch" role="tablist" aria-label="Groups">' + groups.map((group, k) => '<button type="button" role="tab" data-relic-tab="' + k + '" aria-selected="' + (k === 0) + '">' + escape(group.title) + ' <span>' + String(group.records.length).padStart(2, "0") + '</span></button>').join("") + '</div>';
  }
  function projectPlate(record, index, { escape, image }) {
    const progress = Math.max(0, Math.min(100, Math.round(Number(record.progress) || 0)));
    const art = record.banner ? image(record) : "";
    const stop = nextStop(record);
    return '<article class="relic-plate" data-relic-item="' + index + '" data-record="' + escape(record.id) + '" style="--d: ' + index + '"' + (index > 2 ? ' data-gone="far"' : '') + (index ? ' aria-hidden="true"' : '') + '>' +
      (art ? '<div class="relic-plate-art" style="background-image: url(&quot;' + escape(art) + '&quot;)"></div>' : '<div class="relic-plate-art relic-plate-art--blank"></div>') +
      '<div class="relic-plate-body"><small>' + escape(String(record.status || "").toUpperCase()) + (record.updated ? ' · ' + escape(shortDay(record.updated)) : '') + '</small>' +
      '<h3>' + escape(record.title) + '</h3>' +
      (record.summary && !/^no summary recorded\.?$/i.test(record.summary) ? '<p>' + escape(record.summary) + '</p>' : '') +
      '<div class="relic-plate-foot"><span class="relic-progress" style="--p: ' + progress + '"><b>' + progress + '%</b></span>' + (stop ? '<span><small>NEXT</small>' + escape(stop) + '</span>' : '<span><small>STATE</small>' + escape(record.status || "") + '</span>') + '</div>' +
      '<button class="relic-plate-open" type="button" data-relic-open="' + escape(record.id) + '" tabindex="-1">Open ' + escape(record.title) + '</button></div></article>';
  }
  function cartridge(record, index, { escape, image }) {
    const art = record.banner ? image(record) : "";
    const facts = [field(record, "playtime"), field(record, "lastPlayed") ? "LAST " + field(record, "lastPlayed") : ""].filter(Boolean).join(" · ");
    return '<button class="relic-cart" type="button" data-relic-item="' + index + '" data-record="' + escape(record.id) + '" data-cover="' + escape(art) + '" data-title="' + escape(record.title) + '" data-state="' + escape(String(record.status || "").toUpperCase()) + '" data-facts="' + escape(facts) + '" aria-label="Insert ' + escape(record.title) + '">' +
      '<span class="relic-cart-label"' + (art ? ' style="background-image: url(&quot;' + escape(art) + '&quot;)"' : '') + '></span><b>' + escape(record.title) + '</b></button>';
  }
  // kind: "projects" | "games"; groups: [{ title, records }] (the readers' own split).
  function renderModule(kind, groups, { code = "", label = "", readout = "", escape = escapeDefault, image = (record) => record.banner } = {}) {
    const list = (groups || []).filter((group) => group && Array.isArray(group.records));
    const head = moduleHead(kind, { code, label, readout, escape });
    const tabs = groupSwitch(list, escape);
    if (kind === "projects") {
      const panels = list.map((group, k) => '<div class="relic-stack" data-relic-panel="' + k + '" data-index="0" tabindex="0" aria-label="' + escape(group.title) + '. Swipe or use the arrow keys to cycle, Enter opens."' + (k ? ' hidden' : '') + '>' + (group.records.length ? group.records.map((record, i) => projectPlate(record, i, { escape, image })).join("") : '<p class="relic-empty">NOTHING ON THIS BENCH</p>') + '<p class="relic-count" aria-hidden="true"><span data-relic-count>01</span> / ' + String(group.records.length).padStart(2, "0") + '</p></div>').join("");
      return '<div class="relic-module relic-module--projects" data-relic-module="projects">' + head + tabs + panels + '</div>';
    }
    const panels = list.map((group, k) => '<div class="relic-slots" data-relic-panel="' + k + '" data-index="0" aria-label="' + escape(group.title) + '"' + (k ? ' hidden' : '') + '>' + (group.records.length ? group.records.map((record, i) => cartridge(record, i, { escape, image })).join("") : '<p class="relic-empty">NO CARTRIDGES HERE</p>') + '</div>').join("");
    const reader = '<div class="relic-reader"><div class="relic-reader-screen"><img data-relic-reader-img alt="" hidden><span class="relic-reader-empty">INSERT A CARTRIDGE</span><i class="relic-reader-noise" aria-hidden="true"></i></div>' +
      '<div class="relic-reader-info" aria-live="polite"><small data-relic-reader-state></small><h3 data-relic-reader-title></h3><p data-relic-reader-facts></p><button class="relic-reader-boot" type="button" data-relic-open hidden>BOOT LOG</button></div></div>';
    return '<div class="relic-module relic-module--games" data-relic-module="games">' + head + reader + tabs + panels + '</div>';
  }

  // ---------- Pass 3: Logs as the field printer, Setup as schematic bays, Archive as vault drawers ----------
  const fullDay = (value) => { const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + " / " + m[2] + " / " + m[1] : ""; };
  const bayTitles = { systems: "SYSTEMS", tools: "TOOLS", peripherals: "PERIPHERALS", notes: "NOTES" };
  function renderList(kind, records, { code = "", label = "", readout = "", escape = escapeDefault, excerpt = (record) => record.summary || "", dateOf = (record) => record.updated, groupOf = () => "systems", filedCount = 0 } = {}) {
    const head = moduleHead(kind, { code, label, readout, escape });
    const list = Array.isArray(records) ? records : [];
    if (kind === "logs") {
      const prints = list.map((record) => '<button class="relic-print" type="button" data-relic-open="' + escape(record.id) + '" data-relic-content="notes"><time>' + escape(fullDay(dateOf(record))) + '</time><strong>' + escape(record.title) + '</strong><p>' + escape(excerpt(record)) + '</p><small>READ &rsaquo;</small></button>').join("");
      return '<div class="relic-module relic-module--logs" data-relic-module="logs">' + head +
        '<div class="relic-printer" aria-hidden="true"><span>FIELD PRINTER · ONLINE</span><i></i></div>' +
        '<div class="relic-tape">' + (prints || '<p class="relic-empty">NOTHING PRINTED YET</p>') + '<p class="relic-tape-end">END OF TAPE' + (filedCount ? ' · ' + String(filedCount).padStart(2, "0") + ' FILED IN THE VAULT' : '') + '</p></div></div>';
    }
    if (kind === "setup") {
      // The loadout rack: machines as plates, tools as a kit of icon tiles, peripherals as tags on a
      // rail, notes as clipped cards.
      const order = ["systems", "tools", "peripherals", "notes"];
      const racks = order.map((id) => ({ id, records: list.filter((record) => (groupOf(record) || "systems") === id) })).filter((rack) => rack.records.length);
      const icon = (record) => field(record, "iconImage");
      const monogram = (title) => escape(String(title || "?").replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase() || "?");
      const open = (record) => 'data-relic-open="' + escape(record.id) + '"';
      const art = (record, cls) => icon(record) ? '<span class="' + cls + '" style="background-image: url(&quot;' + escape(icon(record)) + '&quot;)"></span>' : '<span class="' + cls + ' is-monogram">' + monogram(record.title) + '</span>';
      const body = {
        systems: (records) => '<div class="relic-machines">' + records.map((record) => '<button class="relic-machine" type="button" ' + open(record) + '>' + art(record, "relic-machine-screen") + '<span><strong>' + escape(record.title) + '</strong><small>' + escape([record.type, record.status].filter(Boolean).join(" · ").toUpperCase()) + '</small></span></button>').join("") + '</div>',
        tools: (records) => '<div class="relic-kit">' + records.map((record) => '<button class="relic-tool" type="button" ' + open(record) + '>' + art(record, "relic-tool-icon") + '<b>' + escape(record.title) + '</b></button>').join("") + '</div>',
        peripherals: (records) => '<div class="relic-rail"><i class="relic-rail-bar" aria-hidden="true"></i>' + records.map((record) => '<button class="relic-tag" type="button" ' + open(record) + '><i class="relic-tag-hole" aria-hidden="true"></i><strong>' + escape(record.title) + '</strong><small>' + escape(String(record.type || "Peripheral").toUpperCase()) + '</small></button>').join("") + '</div>',
        notes: (records) => '<div class="relic-clips">' + records.map((record) => '<button class="relic-clip" type="button" ' + open(record) + '><i aria-hidden="true"></i><strong>' + escape(record.title) + '</strong><small>' + escape(String(record.status || "").toUpperCase()) + '</small></button>').join("") + '</div>'
      };
      const markup = racks.map((rack, r) => '<section class="relic-rack relic-rack--' + rack.id + '"><h3><span>RACK ' + String(r + 1).padStart(2, "0") + '</span>' + escape(bayTitles[rack.id] || rack.id.toUpperCase()) + '<small>' + String(rack.records.length).padStart(2, "0") + '</small></h3>' + body[rack.id](rack.records) + '</section>').join("");
      return '<div class="relic-module relic-module--setup" data-relic-module="setup">' + head + (markup || '<p class="relic-empty">THE RACK IS EMPTY</p>') + '</div>';
    }
    // Archive: one drawer per year, newest first; the newest starts open.
    const years = new Map();
    for (const record of list) {
      const year = String(dateOf(record) || "").slice(0, 4) || "UNDATED";
      if (!years.has(year)) years.set(year, []);
      years.get(year).push(record);
    }
    const drawers = [...years.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, items], d) => {
      items.sort((a, b) => String(dateOf(b)).localeCompare(String(dateOf(a))));
      return '<section class="relic-drawer"><button class="relic-drawer-front" type="button" data-relic-drawer aria-expanded="' + (d === 0) + '"><span>DRAWER</span><strong>' + escape(year) + '</strong><small>' + String(items.length).padStart(2, "0") + ' RECORDS</small><i aria-hidden="true"></i></button>' +
        '<div class="relic-drawer-body"' + (d === 0 ? '' : ' hidden') + '>' + items.map((record) => '<button class="relic-filed" type="button" data-relic-open="' + escape(record.id) + '" data-relic-content="' + (record.section === "logs" ? "notes" : "overview") + '"><time>' + escape(fullDay(dateOf(record)).slice(0, 7)) + '</time><strong>' + escape(record.title) + '</strong><small>' + escape(record.section === "logs" ? "FIELD NOTE" : String(record.type || "").toUpperCase()) + '</small></button>').join("") + '</div></section>';
    }).join("");
    return '<div class="relic-module relic-module--archive" data-relic-module="archive">' + head + (drawers || '<p class="relic-empty">THE VAULT IS EMPTY</p>') + '</div>';
  }
  // The Relic header for a section that keeps its own body (Broadcasts).
  function renderHead(kind, options = {}) { return moduleHead(kind, { escape: escapeDefault, ...options }); }

  function bindModule(node, { onOpen = () => {}, onBack = null, host = globalThis.window } = {}) {
    // onOpen(id, content): content is "notes" for field notes, "overview" otherwise.
    const module = node?.matches?.("[data-relic-module]") ? node : node?.querySelector?.("[data-relic-module]");
    if (!module) return () => {};
    const kind = module.dataset.relicModule;
    const reduced = () => host.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const panels = [...module.querySelectorAll("[data-relic-panel]")];
    const tabs = [...module.querySelectorAll("[data-relic-tab]")];
    let panel = panels[0], swipe = null;
    const items = () => [...(panel?.querySelectorAll("[data-relic-item]") || [])];
    function stack(next) {
      const plates = items();
      if (!plates.length) return;
      const index = Math.max(0, Math.min(plates.length - 1, next));
      panel.dataset.index = String(index);
      plates.forEach((plate, i) => { plate.style.setProperty("--d", String(i - index)); if (i < index) plate.setAttribute("data-gone", "past"); else if (i > index + 2) plate.setAttribute("data-gone", "far"); else plate.removeAttribute("data-gone"); plate.toggleAttribute("aria-hidden", i !== index); plate.querySelector(".relic-plate-open")?.setAttribute("tabindex", i === index ? "0" : "-1"); });
      const count = panel.querySelector("[data-relic-count]");
      if (count) count.textContent = String(index + 1).padStart(2, "0");
    }
    const reader = { img: module.querySelector("[data-relic-reader-img]"), state: module.querySelector("[data-relic-reader-state]"), title: module.querySelector("[data-relic-reader-title]"), facts: module.querySelector("[data-relic-reader-facts]"), boot: module.querySelector(".relic-reader-boot"), screen: module.querySelector(".relic-reader-screen") };
    let readerTimer = 0;
    function insert(next) {
      const carts = items();
      if (!carts.length || !reader.screen) return;
      const index = Math.max(0, Math.min(carts.length - 1, next));
      const cart = carts[index];
      panel.dataset.index = String(index);
      carts.forEach((entry, i) => entry.toggleAttribute("data-inserted", i === index));
      const show = () => {
        reader.screen.classList.remove("is-tuning");
        reader.img.hidden = !cart.dataset.cover;
        if (cart.dataset.cover) reader.img.src = cart.dataset.cover; else reader.img.removeAttribute("src");
        reader.state.textContent = cart.dataset.state;
        reader.title.textContent = cart.dataset.title;
        reader.facts.textContent = cart.dataset.facts;
        reader.boot.hidden = false;
        reader.boot.dataset.relicOpen = cart.dataset.record;
      };
      host.clearTimeout(readerTimer);
      if (reduced()) show(); else { reader.screen.classList.add("is-tuning"); readerTimer = host.setTimeout(show, 260); }
      cart.scrollIntoView?.({ inline: "center", block: "nearest", behavior: reduced() ? "auto" : "smooth" });
    }
    const select = kind === "projects" ? stack : insert;
    function showPanel(k) {
      panel = panels[k] || panels[0];
      if (!panel) return; // Logs, Setup and Archive have no tabbed panels.
      panels.forEach((entry) => { entry.hidden = entry !== panel; });
      tabs.forEach((tab, i) => tab.setAttribute("aria-selected", String(panels[i] === panel)));
      select(Number(panel.dataset.index) || 0);
    }
    showPanel(0);
    const onClick = (event) => {
      const tab = event.target.closest("[data-relic-tab]");
      if (tab) { showPanel(Number(tab.dataset.relicTab)); return; }
      if (event.target.closest("[data-relic-back]") && onBack) { event.preventDefault(); event.stopPropagation(); onBack(); return; }
      const drawer = event.target.closest("[data-relic-drawer]");
      if (drawer) {
        const open = drawer.getAttribute("aria-expanded") !== "true";
        drawer.setAttribute("aria-expanded", String(open));
        drawer.nextElementSibling.hidden = !open;
        return;
      }
      const open = event.target.closest("[data-relic-open]");
      if (open?.dataset.relicOpen) { onOpen(open.dataset.relicOpen, open.dataset.relicContent || "overview"); return; }
      const item = event.target.closest("[data-relic-item]");
      if (!item || swipe?.moved) return;
      const index = Number(item.dataset.relicItem);
      if (kind === "projects") { if (index === Number(panel.dataset.index)) onOpen(item.dataset.record); else stack(index); }
      else insert(index);
    };
    const onDown = (event) => { if (kind === "projects" && event.target.closest(".relic-stack")) swipe = { y: event.clientY, id: event.pointerId, moved: false }; };
    const onMove = (event) => { if (swipe && event.pointerId === swipe.id && Math.abs(event.clientY - swipe.y) > 8) swipe.moved = true; };
    const onUp = (event) => {
      if (!swipe || event.pointerId !== swipe.id) return;
      const dy = event.clientY - swipe.y;
      if (Math.abs(dy) > 40) stack(Number(panel.dataset.index) + (dy < 0 ? 1 : -1));
      host.setTimeout(() => { swipe = null; }, 0);
    };
    const onWheel = (event) => {
      if (kind !== "projects" || !event.target.closest(".relic-stack") || !event.deltaY) return;
      event.preventDefault();
      stack(Number(panel.dataset.index) + Math.sign(event.deltaY));
    };
    const onKey = (event) => {
      if (!panel) return;
      const forward = kind === "projects" ? "ArrowDown" : "ArrowRight", back = kind === "projects" ? "ArrowUp" : "ArrowLeft";
      if (event.key === forward || event.key === back) { event.preventDefault(); select(Number(panel.dataset.index) + (event.key === forward ? 1 : -1)); }
      else if (event.key === "Enter" && event.target === panel) { event.preventDefault(); const current = items()[Number(panel.dataset.index)]; if (current) onOpen(current.dataset.record); }
    };
    module.addEventListener("click", onClick);
    module.addEventListener("pointerdown", onDown);
    module.addEventListener("pointermove", onMove);
    module.addEventListener("pointerup", onUp);
    module.addEventListener("wheel", onWheel, { passive: false });
    module.addEventListener("keydown", onKey);
    return () => {
      host.clearTimeout(readerTimer);
      module.removeEventListener("click", onClick);
      module.removeEventListener("pointerdown", onDown);
      module.removeEventListener("pointermove", onMove);
      module.removeEventListener("pointerup", onUp);
      module.removeEventListener("wheel", onWheel);
      module.removeEventListener("keydown", onKey);
    };
  }

  return Object.freeze({ step, readouts, savedIndex, renderHome, bindDial, renderModule, renderList, renderHead, bindModule });
});
