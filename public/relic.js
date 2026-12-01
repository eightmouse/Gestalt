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

  // A picture per section for the blurred backdrop: the most recently updated record that has one.
  function backdrops(records = [], pictureOf = (record) => record?.banner || record?.headerImage || record?.meta?.headerImage) {
    const best = {};
    for (const record of records) {
      const picture = pictureOf(record);
      const section = record?.section === "logs" && record?.archived ? "archive" : record?.section;
      if (!picture || !section) continue;
      if (!best[section] || String(record.updated || "") > String(best[section].updated || "")) best[section] = { updated: record.updated, picture };
    }
    return Object.fromEntries(Object.entries(best).map(([section, entry]) => [section, entry.picture]));
  }

  // ---------- Live instruments (2.0): each section shows its own small instrument before you enter ----------
  // Projects: a process monitor. Games: the running cartridge. Broadcasts: a live band and ticker.
  // Logs: a teletype. Setup: a turning loadout. Archive: a vault counter. All from the real records.
  const day2 = (value) => { const m = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + " / " + m[2] + " / " + m[1] : ""; };
  const plain = (text) => String(text || "").replace(/:::note[^\n]*\n/g, " ").replace(/:::/g, " ").replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#*_>`~|{}]/g, "").replace(/\s+/g, " ").trim();
  function instruments(records = [], { pictureOf = (record) => record?.banner || field(record, "headerImage") || "" } = {}) {
    const by = (section) => records.filter((record) => record?.section === section).sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")));
    const active = /^(active|in progress|working|playing)$/i;
    const projects = by("projects");
    const running = projects.filter((record) => active.test(record.status || ""));
    const lead = running[0] || projects[0];
    const games = by("games");
    const game = games.find((record) => field(record, "gamePlacement") === "session") || games[0];
    const broadcasts = by("broadcasts");
    const tuned = broadcasts.find((record) => /receiving/i.test(record.status || "")) || broadcasts[0];
    const logs = by("logs");
    const note = logs[0];
    const tools = by("setup").map((record) => ({ record, icon: field(record, "iconImage") || "", picture: field(record, "iconImage") ? "" : pictureOf(record) || "" })).filter((tool) => tool.icon || tool.picture).sort((a, b) => Number(Boolean(b.icon)) - Number(Boolean(a.icon))).slice(0, 8);
    const filed = by("archive").length + logs.length;
    const lastFiled = by("archive")[0] || logs[logs.length - 1];
    const seasonOf = (record) => { const value = String(field(record, "season") || "").trim(); return !value ? "" : /^\d+$/.test(value) ? "S" + value : value.toUpperCase() + (/\barc$/i.test(value) ? "" : " ARC"); };
    const hours = (record) => { const m = String(field(record, "playtime") || "").match(/[\d.]+/); return m ? Number(m[0]) : null; };
    return {
      projects: lead ? { id: lead.id, title: lead.title, progress: Math.max(0, Math.min(100, Math.round(Number(lead.progress) || 0))), next: (Array.isArray(lead.milestones) ? lead.milestones : []).find((stop) => Number(stop?.progress) < 100)?.label || String(lead.status || ""), others: running.slice(1, 4).map((record) => record.title) } : null,
      games: game ? { id: game.id, title: game.title, picture: game.banner || pictureOf(game) || "", status: String(game.status || "").toUpperCase(), hours: hours(game), last: day2(game.updated) } : null,
      broadcasts: tuned ? { id: tuned.id, line: [String(tuned.status || "").toUpperCase(), tuned.title, seasonOf(tuned), field(tuned, "episodes") ? "EP " + field(tuned, "episodes") : ""].filter(Boolean).join(" · ").toUpperCase(), count: broadcasts.length } : null,
      logs: note ? { id: note.id, title: note.title, date: day2(note.updated), excerpt: (plain(note.body) || plain(note.summary)).slice(0, 150) } : null,
      setup: tools.length ? { id: tools[0].record.id, icons: tools.map((tool) => ({ title: tool.record.title, icon: tool.icon || tool.picture, picture: !tool.icon })), total: by("setup").length } : null,
      counts: Object.fromEntries(["projects", "games", "broadcasts", "logs", "setup", "archive"].map((section) => [section, section === "archive" ? filed : by(section).length])),
      archive: { id: lastFiled?.id || "", count: filed, last: lastFiled ? lastFiled.title : "", date: lastFiled ? day2(lastFiled.updated).slice(5) : "" }
    };
  }
  function renderInstrument(section, data, escape) {
    if (!data) return '<p class="relic-empty">NO SIGNAL YET</p>';
    const open = data.id ? ' data-open-record="' + escape(data.id) + '" data-relic-latest="' + escape(data.id) + '"' : "";
    if (section === "projects") return '<div class="inst inst-proc"' + open + '><span class="inst-ring" style="--p: ' + data.progress + '"><b>' + data.progress + '%</b></span><div class="inst-body"><small>PROCESS · RUNNING</small><strong>' + escape(data.title) + '</strong><p class="inst-type" data-type="' + escape("NEXT › " + data.next) + '">' + escape("NEXT › " + data.next) + '</p></div>' + (data.others.length ? '<ul class="inst-pids">' + data.others.map((title, i) => '<li style="--i: ' + i + '"><i></i>' + escape(title) + '</li>').join("") + '</ul>' : '') + '</div>';
    if (section === "games") return '<div class="inst inst-run"' + open + '><span class="inst-case" aria-hidden="true"><i class="inst-case-back"></i><i class="inst-case-spine"></i><i class="inst-case-edge"></i><span class="inst-card"' + (data.picture ? ' style="background-image: url(&quot;' + escape(data.picture) + '&quot;)"' : '') + '></span></span><div class="inst-body"><small>NOW RUNNING · ' + escape(data.status) + '</small><strong>' + escape(data.title) + '</strong>' + (data.hours !== null ? '<b class="inst-count" data-count="' + data.hours + '" data-decimals="1" data-unit="H">' + data.hours + 'H</b>' : data.last ? '<p class="inst-type" data-type="' + escape("LAST SESSION › " + data.last) + '">' + escape("LAST SESSION › " + data.last) + '</p>' : '') + '</div></div>';
    if (section === "broadcasts") return '<div class="inst inst-band"' + open + '><div class="inst-scale" aria-hidden="true"><i></i></div><div class="inst-ticker"><span>' + escape(data.line) + ' ·&nbsp;</span><span aria-hidden="true">' + escape(data.line) + ' ·&nbsp;</span></div><small>' + data.count + ' STATIONS ON THE DIAL</small></div>';
    if (section === "logs") return '<div class="inst inst-tele"' + open + '><small>TELETYPE · ' + escape(data.date) + '</small><strong>' + escape(data.title) + '</strong><p class="inst-type" data-type="' + escape(data.excerpt) + '">' + escape(data.excerpt) + '</p></div>';
    if (section === "setup") return '<div class="inst inst-kit"' + open + '><div class="inst-carousel" style="--n: ' + data.icons.length + '">' + data.icons.map((tool, i) => '<span' + (tool.picture ? ' class="is-picture"' : '') + ' style="--i: ' + i + '; background-image: url(&quot;' + escape(tool.icon) + '&quot;)" title="' + escape(tool.title) + '"></span>').join("") + '</div><small>' + data.total + ' PIECES IN THE LOADOUT</small></div>';
    return '<div class="inst inst-vault"' + open + '><b class="inst-count" data-count="' + data.count + '" data-pad="3">' + String(data.count).padStart(3, "0") + '</b><small>RECORDS IN THE VAULT</small>' + (data.last ? '<p><span class="inst-stamp">FILED ' + escape(data.date) + '</span>' + escape(data.last) + '</p>' : '') + '</div>';
  }

  // Pre-entry: each section's three newest entries, with their pictures where they have them.
  function previews(records = [], pictureOf = (record) => record?.banner || record?.headerImage || record?.meta?.headerImage) {
    const bySection = {};
    for (const record of records) {
      if (!record?.section) continue;
      (bySection[record.section] ||= []).push(record);
    }
    return Object.fromEntries(Object.entries(bySection).map(([section, list]) => [section, list
      .sort((a, b) => String(b.updated || "").localeCompare(String(a.updated || "")))
      .slice(0, 3)
      .map((record) => ({ id: record.id, title: record.title, picture: pictureOf(record) || "", detail: String(record.status || "").toUpperCase() }))]));
  }

  // entries: [[id, code, label], ...] (pocket.directory); latest: { id, title } or null.
  function renderHome(entries, { readout = {}, latest = null, start = 0, escape = escapeDefault, backdrop = {}, preview = {}, instrument = null } = {}) {
    const index = Math.max(0, Math.min(entries.length - 1, start));
    const [id, , label] = entries[index] || ["projects", "02", "Projects"];
    const marks = entries.map(([section, number, name], k) => `<button class="relic-mark" type="button" tabindex="-1" data-relic-mark="${k}" data-section="${escape(section)}" data-code="${escape(number)}" data-label="${escape(name)}" data-readout="${escape(readout[section] || "")}" data-backdrop="${escape(backdrop[section] || "")}" style="--k: ${k}" aria-label="${escape(name)}"${k === index ? " data-current" : ""}><span class="relic-glyphs" style="--n: ${[...name].length}">${[...name.toUpperCase()].map((char, i) => `<i style="--i: ${i}">${char === " " ? "&nbsp;" : escape(char)}</i>`).join("")}</span></button>`).join("");
    const firstBackdrop = backdrop[id] || "";
    const layer = (on) => `<i class="relic-backdrop" aria-hidden="true"${on && firstBackdrop ? ` style="background-image: url(&quot;${escape(firstBackdrop)}&quot;)" data-on` : ""}></i>`;
    return `<div class="relic-home" data-relic-home data-index="${index}" style="--turn: ${index}">
      ${layer(true)}${layer(false)}<i class="relic-holo" aria-hidden="true"></i>
      <div class="relic-face" aria-live="polite">
        <small class="relic-code" data-relic-code>${pad(index + 1)} / ${pad(entries.length)}</small>
        <h1 class="relic-name" data-relic-name>${escape(label)}</h1>
        <p class="relic-readout" data-relic-readout>${escape(readout[id] || "")}</p>
      </div>
      <div class="relic-previews">${instrument ? entries.map(([section], k) => `<div class="relic-preview relic-preview--${escape(section)}" data-relic-preview="${escape(section)}"${k === index ? "" : " hidden"}>${renderInstrument(section, instrument[section], escape)}</div>`).join("") : entries.map(([section], k) => `<div class="relic-preview" data-relic-preview="${escape(section)}"${k === index ? "" : " hidden"}>${(preview[section] || []).map((item, t) => `<button class="relic-tile" type="button" style="--t: ${t}" data-open-record="${escape(item.id)}" data-relic-latest="${escape(item.id)}"><span class="relic-tile-art${item.picture ? "" : " is-blank"}"${item.picture ? ` style="background-image: url(&quot;${escape(item.picture)}&quot;)"` : ""}></span><strong>${escape(item.title)}</strong><small>${escape(item.detail)}</small></button>`).join("") || '<p class="relic-empty">NO SIGNAL YET</p>'}</div>`).join("")}</div>
${instrument?.counts ? (() => { const counts = entries.map(([section]) => Number(instrument.counts[section]) || 0); const most = Math.max(1, ...counts); return `<div class="relic-spectrum" aria-hidden="true">${counts.map((count, k) => `<i style="--k: ${k}; --h: ${Math.max(.1, count / most).toFixed(3)}" data-code="${pad(k + 1)}"><b>${pad(count)}</b><u></u></i>`).join("")}</div>`; })() : ""}
      <div class="relic-dial" tabindex="0" aria-label="Section dial. Left and right turn it, Enter opens the section." aria-roledescription="dial">
        <div class="relic-ring" aria-hidden="true"><i class="relic-ticks"></i>${entries.map((entry, k) => `<i class="relic-arc" style="--k: ${k}" data-dist="${Math.min(3, Math.abs(k - index))}"></i>`).join("")}${marks}</div>
        <i class="relic-needle" aria-hidden="true"></i><i class="relic-orbit" aria-hidden="true"></i>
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
    // The Gestalt click: letters resolve out of cipher glyphs, a few frames, like the Dashboard headline.
    const cipher = "▚▞▖▗▘▝░▒#%&$@§¤";
    const decoding = new WeakMap();
    function decode(nodes, frames) {
      // One element: its text resolves left to right. Several (the bent ring letters, one per element):
      // they resolve as one word.
      const items = nodes.filter(Boolean).map((node) => ({ node, final: decoding.get(node)?.final ?? node.textContent }));
      const single = items.length === 1;
      items.forEach(({ node }) => host.clearInterval(decoding.get(node)?.timer));
      let frame = 0;
      const scramble = (final, i, total) => final === " " || final === " " || i < (total * frame) / frames ? final : cipher[(i * 7 + frame * 3) % cipher.length];
      const timer = host.setInterval(() => {
        frame += 1;
        items.forEach(({ node, final }, k) => {
          if (frame > frames) { node.textContent = final; decoding.delete(node); return; }
          node.textContent = single ? [...final].map((char, i) => scramble(char, i, final.length)).join("") : scramble(final, k, items.length);
        });
        if (frame > frames) host.clearInterval(timer);
      }, 42);
      items.forEach((item) => decoding.set(item.node, { final: item.final, timer }));
    }
    // The backdrop's blur, baked once: each picture is drawn at a few dozen pixels and stretched back up,
    // so turning swaps a tiny picture instead of re-blurring a full-screen one on every step.
    const softCache = host.__gestaltSoftBackdrops || (host.__gestaltSoftBackdrops = new Map());
    const softDone = host.__gestaltSoftReady || (host.__gestaltSoftReady = new Map());
    function soften(url) {
      if (!url || typeof host.Image !== "function") return Promise.resolve(null);
      if (softCache.has(url)) return softCache.get(url);
      const job = new Promise((resolve) => {
        const doc = host.document, image = new host.Image();
        try { if (new URL(url, host.location.href).origin !== host.location.origin) image.crossOrigin = "anonymous"; } catch {}
        image.decoding = "async";
        image.onload = () => {
          try {
            // Shrink to 24px (the blur), then grow back in smooth steps to 192px, so the final stretch
            // to full screen is small and stays soft instead of showing blocks.
            const ratio = (image.naturalHeight || 1) / (image.naturalWidth || 1);
            let canvas = doc.createElement("canvas");
            canvas.width = 24; canvas.height = Math.max(1, Math.round(24 * ratio));
            let context = canvas.getContext("2d");
            context.imageSmoothingQuality = "high";
            context.drawImage(image, 0, 0, canvas.width, canvas.height);
            for (let width = 48; width <= 192; width *= 2) {
              const next = doc.createElement("canvas");
              next.width = width; next.height = Math.max(1, Math.round(width * ratio));
              context = next.getContext("2d");
              context.imageSmoothingQuality = "high";
              context.drawImage(canvas, 0, 0, next.width, next.height);
              canvas = next;
            }
            const soft = canvas.toDataURL("image/jpeg", .82);
            softDone.set(url, soft);
            resolve(soft);
          } catch { softDone.set(url, null); resolve(null); }
        };
        image.onerror = () => { softDone.set(url, null); resolve(null); };
        image.src = url;
      });
      softCache.set(url, job);
      return job;
    }
    const setPicture = (layer, src, soft) => {
      layer.style.backgroundImage = `url("${src.replace(/["\\\n]/g, encodeURIComponent)}")`;
      layer.toggleAttribute("data-soft", soft);
    };
    function paint(layer, url) {
      layer.dataset.picture = url || "";
      if (!url) { layer.style.backgroundImage = "none"; layer.removeAttribute("data-soft"); return; }
      // Ready: the soft copy at once. Not yet: the real picture now (blurred the old way), never the
      // picture this layer showed before, then the soft copy as soon as it's made.
      const ready = softDone.get(url);
      if (ready) { setPicture(layer, ready, true); return; }
      setPicture(layer, url, false);
      if (softDone.has(url)) return;
      soften(url).then((soft) => { if (soft && layer.dataset.picture === url) setPicture(layer, soft, true); });
    }
    let arrivalTimers = [];
    function arrive(block) {
      arrivalTimers.forEach((timer) => host.clearInterval(timer));
      arrivalTimers = [];
      if (!block || reduced()) return;
      block.querySelectorAll("[data-type]").forEach((node) => {
        const text = node.dataset.type;
        let shown = 0;
        node.textContent = "";
        node.classList.add("is-typing");
        const timer = host.setInterval(() => {
          shown += 2;
          node.textContent = text.slice(0, shown);
          if (shown >= text.length) { host.clearInterval(timer); node.classList.remove("is-typing"); }
        }, 22);
        arrivalTimers.push(timer);
      });
      block.querySelectorAll("[data-count]").forEach((node) => {
        const target = Number(node.dataset.count), decimals = Number(node.dataset.decimals || 0), pad = Number(node.dataset.pad || 0), unit = node.dataset.unit || "";
        let frame = 0;
        const frames = 18;
        const timer = host.setInterval(() => {
          frame += 1;
          const value = (target * Math.min(1, frame / frames) ** .6).toFixed(decimals);
          node.textContent = (pad ? String(value).padStart(pad, "0") : value) + unit;
          if (frame >= frames) host.clearInterval(timer);
        }, 30);
        arrivalTimers.push(timer);
      });
    }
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
      // The projected arcs: lit at the needle, half-lit beside it, fading beyond.
      home.querySelectorAll(".relic-arc").forEach((arc, k) => arc.setAttribute("data-dist", String(Math.min(3, Math.abs(k - index)))));
      // The position on the dial (the Dashboard is not on the handheld dial).
      home.querySelector("[data-relic-code]").textContent = `${pad(index + 1)} / ${pad(marks.length)}`;
      home.querySelector("[data-relic-name]").textContent = mark.dataset.label;
      home.querySelector("[data-relic-readout]").textContent = mark.dataset.readout;
      core.dataset.openSection = mark.dataset.section;
      core.setAttribute("aria-label", `Open ${mark.dataset.label}`);
      core.querySelector(".nav-mark")?.setAttribute("data-icon", mark.dataset.section);
      home.querySelectorAll("[data-relic-preview]").forEach((block) => {
        const shown = block.dataset.relicPreview === mark.dataset.section;
        block.hidden = !shown;
        if (shown && !reduced()) { block.classList.remove("is-arriving"); host.requestAnimationFrame(() => block.classList.add("is-arriving")); arrive(block); }
      });
      // The backdrop crossfades to the new section's picture (or fades out if it has none).
      const [shown, hidden] = [...home.querySelectorAll(".relic-backdrop")].sort((a, b) => Number(b.hasAttribute("data-on")) - Number(a.hasAttribute("data-on")));
      if (hidden) {
        const picture = mark.dataset.backdrop;
        paint(hidden, picture);
        hidden.toggleAttribute("data-on", Boolean(picture));
        shown?.removeAttribute("data-on");
      }
      try { host.sessionStorage?.setItem(dialKey, String(index)); } catch {}
      if (changed && buzz && !reduced()) { try { host.navigator?.vibrate?.(8); } catch {} }
      if (changed && buzz) host.GestaltSound?.play?.("tick", { host });
      if (changed) { home.classList.remove("is-turned"); host.requestAnimationFrame(() => home.classList.add("is-turned")); }
      if (changed && !reduced()) {
        decode([...mark.querySelectorAll(".relic-glyphs i")], 4);
        decode([home.querySelector("[data-relic-name]")], 3);
        const ping = host.document.createElement("i");
        ping.className = "relic-ping";
        ping.setAttribute("aria-hidden", "true");
        dial.append(ping);
        ping.addEventListener("animationend", () => ping.remove(), { once: true });
        host.setTimeout(() => ping.remove(), 900);
        home.querySelector('.relic-arc[data-dist="0"]')?.animate?.([{ opacity: .4 }, { opacity: 1 }], { duration: 260, easing: "ease-out" });
      }
    }
    let dragged = false;
    const onDown = (event) => {
      if (event.button !== 0) return;
      dragged = false;
      drag = { x: event.clientX, id: event.pointerId, moved: false, mark: event.target.closest(".relic-mark"), core: Boolean(event.target.closest(".relic-core")) };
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
      const { moved, x, mark, core: fromCore } = drag;
      drag = null;
      home.classList.remove("is-dragging");
      if (!moved) {
        // The core's own click handles a tap on it; on the ring only the current name enters.
        if (fromCore) return;
        if (mark && Number(mark.dataset.relicMark) !== index) select(Number(mark.dataset.relicMark));
        else if (mark) enter();
        return;
      }
      dragged = true;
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
    // Entering: the core, the section name, or a tap on the dial that isn't a mark. The dial spins
    // away and the face falls through the core, then the section opens (at once with Reduced Motion).
    let entering = false, passThrough = false, enterTimer = 0;
    function enter() {
      if (entering) return;
      if (reduced()) { passThrough = true; core.click(); return; }
      entering = true;
      // A ring of light ripples out from the core first; the dive follows.
      const ripple = host.document.createElement("i");
      ripple.className = "relic-ripple";
      ripple.setAttribute("aria-hidden", "true");
      dial.append(ripple);
      ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
      host.setTimeout(() => ripple.remove(), 1200);
      home.classList.add("is-entering");
      try { host.navigator?.vibrate?.(14); } catch {}
      enterTimer = host.setTimeout(() => {
        passThrough = true;
        core.click();
        entering = false;
        host.setTimeout(() => home.classList.remove("is-entering"), 600);
      }, 340);
    }
    const onClick = (event) => {
      if (event.target.closest(".relic-core")) {
        // A swipe that began on the core turned the dial; it doesn't also enter.
        if (dragged && !passThrough) { dragged = false; event.preventDefault(); event.stopPropagation(); return; }
        if (!passThrough) { event.preventDefault(); event.stopPropagation(); enter(); return; }
        passThrough = false;
        if (onEnter) { event.preventDefault(); event.stopPropagation(); onEnter(core.dataset.openSection); }
        return;
      }
      else if (event.target.closest(".relic-sections [data-open-section]") && onEnter) { event.preventDefault(); event.stopPropagation(); onEnter(event.target.closest("[data-open-section]").dataset.openSection); }
      else if (event.target.closest("[data-relic-latest]")) { if (onLatest) { event.preventDefault(); event.stopPropagation(); onLatest(event.target.closest("[data-relic-latest]").dataset.relicLatest); } }
      else if (!event.target.closest("button, a, input, .relic-dial, [data-relic-console], .relic-pull")) enter();
    };
    arrive(home.querySelector("[data-relic-preview]:not([hidden])"));
    // The archive spectrum is a live level meter: each bar's LEDs flicker around its true value (a
    // wandering level pulled back to the count, now and then a surge), and a peak marker holds the
    // highest recent level and slowly falls. Whole LED steps only, like real hardware.
    const meter = [...home.querySelectorAll(".relic-spectrum i")].map((node) => {
      const h = Number.parseFloat(node.style.getPropertyValue("--h")) || 0;
      return { node, h, level: h, drift: 0, peak: h };
    });
    const steps = 15;
    const quantize = (value) => Math.max(1, Math.round(value * steps)) / steps;
    const meterTimer = meter.length ? host.setInterval(() => {
      // It rests while the handheld isn't on screen (the desktop keeps it folded away), so it never costs the desk a frame.
      if (reduced() || host.document.hidden || !home.isConnected || !home.getClientRects().length) return;
      const lit = Number(home.dataset.index) || 0;
      meter.forEach((bar, k) => {
        const swing = k === lit ? .34 : .24;
        bar.drift = bar.drift * .62 + (Math.random() - .5) * swing * Math.max(bar.h, .25);
        bar.level += bar.drift + (bar.h - bar.level) * .28;
        if (Math.random() < .035) bar.level += Math.max(bar.h, .2) * .35;
        bar.level = Math.max(.04, Math.min(1, bar.level));
        const live = quantize(bar.level);
        bar.peak = live >= bar.peak ? live : Math.max(live, bar.peak - .018);
        const next = live.toFixed(3) + "/" + bar.peak.toFixed(3);
        if (next === bar.shown) return;
        bar.shown = next;
        bar.node.style.setProperty("--live", live.toFixed(3));
        bar.node.style.setProperty("--peak", bar.peak.toFixed(3));
      });
    }, 110) : 0;
    // The first backdrop swaps to its soft copy; the other sections' copies are made in the background.
    const firstLayer = home.querySelector(".relic-backdrop[data-on]");
    if (firstLayer) paint(firstLayer, marks[index]?.dataset.backdrop);
    marks.forEach((mark, k) => host.setTimeout(() => soften(mark.dataset.backdrop), 400 + k * 160));
    dial.addEventListener("pointerdown", onDown);
    dial.addEventListener("pointermove", onMove);
    dial.addEventListener("pointerup", onUp);
    dial.addEventListener("pointercancel", onUp);
    dial.addEventListener("wheel", onWheel, { passive: false });
    dial.addEventListener("keydown", onKey);
    home.addEventListener("click", onClick);
    return () => {
      host.clearTimeout(enterTimer);
      host.clearInterval(meterTimer);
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
    const samples = field(record, "samples");
    const firstSample = Array.isArray(samples) ? samples[0] : String(samples || "").split(/[,\n]/)[0];
    const art = (record.banner ? image(record) : "") || String(firstSample || "").trim() || field(record, "headerImage") || "";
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
    const art = (record.banner ? image(record) : "") || field(record, "headerImage") || "";
    const capacity = String(field(record, "playtime") || "").toUpperCase() || String(record.status || "").toUpperCase();
    const facts = [field(record, "playtime"), field(record, "lastPlayed") ? "LAST " + field(record, "lastPlayed") : ""].filter(Boolean).join(" · ");
    return '<button class="relic-cart relic-sd" type="button" data-relic-item="' + index + '" data-record="' + escape(record.id) + '" data-cover="' + escape(art) + '" data-title="' + escape(record.title) + '" data-state="' + escape(String(record.status || "").toUpperCase()) + '" data-facts="' + escape(facts) + '" style="--i: ' + index + '" aria-label="Insert ' + escape(record.title) + '">' +
      '<i class="relic-card-led" aria-hidden="true"></i><i class="relic-card-lock" aria-hidden="true"></i>' +
      '<span class="relic-cart-label' + (art ? ' has-art' : '') + '"' + (art ? ' style="background-image: url(&quot;' + escape(art) + '&quot;)"' : '') + '></span>' +
      '<span class="relic-card-brand" aria-hidden="true">GESTALT · SD</span><b>' + escape(record.title) + '</b><span class="relic-card-cap">' + escape(capacity) + '</span><i class="relic-card-pins" aria-hidden="true"></i></button>';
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

  // ---------- The console (2.0): pulled down from under the bar, swiped back up ----------
  // A big projected clock and date, the weather and the Waymarks count, one card per section with its
  // latest record, and the Search and Settings keys.
  const sectionNames = { projects: "PROJECTS", games: "GAMES", broadcasts: "BROADCASTS", logs: "LOGS", setup: "SETUP", archive: "ARCHIVE" };
  function consoleNotes(records = [], entries = []) {
    const latest = {};
    for (const record of records) {
      const section = record?.section;
      if (!sectionNames[section]) continue;
      if (!latest[section] || String(record.updated || "") > String(latest[section].updated || "")) latest[section] = record;
    }
    return entries.map(([section]) => latest[section]).filter(Boolean).map((record) => ({
      id: record.id, section: record.section, title: record.title,
      detail: [String(record.status || "").toUpperCase(), shortDay(record.updated)].filter(Boolean).join(" · "),
      content: record.section === "logs" ? "notes" : "overview"
    }));
  }
  function renderConsole(notes = [], { escape = escapeDefault } = {}) {
    const cards = notes.map((note) => '<button class="relic-note" type="button" data-relic-open="' + escape(note.id) + '" data-relic-content="' + escape(note.content) + '"><span class="nav-mark" data-icon="' + escape(note.section) + '" aria-hidden="true"></span><small>' + escape(sectionNames[note.section] || note.section) + '</small><strong>' + escape(note.title) + '</strong><em>' + escape(note.detail) + '</em></button>').join("");
    return '<button class="relic-pull" type="button" data-relic-pull aria-label="Open the console" aria-expanded="false"><i aria-hidden="true"></i></button>' +
      '<div class="relic-console" data-relic-console hidden><div class="relic-console-sheet" role="dialog" aria-label="Console">' +
      '<div class="relic-console-clock"><b data-relic-clock-time>--:--</b><small data-relic-clock-date></small></div>' +
      '<div class="relic-console-chips"><span data-relic-weather hidden></span><span data-relic-waymarks hidden></span></div>' +
      '<p class="relic-season" data-season-countdown hidden></p>' +
      '<p class="relic-console-label">// LATEST SIGNALS</p><div class="relic-console-cards" data-relic-stack>' + (cards || '<p class="relic-empty">NO SIGNALS YET</p>') + '</div>' +
      '<div class="relic-console-keys"><button type="button" data-search-toggle data-relic-search aria-label="Search"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg></button><button type="button" data-open-os-behaviour data-relic-settings aria-label="Settings"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="7.2" stroke-width="3.2" stroke-dasharray="2.6 3.055"/><circle cx="12" cy="12" r="5" stroke-width="1.6"/><circle cx="12" cy="12" r="1.9" stroke-width="1.6"/></svg></button></div>' +
      '<button class="relic-console-grip" type="button" data-relic-close aria-label="Close the console"><i aria-hidden="true"></i><span>SWIPE UP</span></button></div></div>';
  }
  function bindConsole(node, { onOpen = null, onSearch = null, onSettings = null, weather = () => null, waymarks = () => Promise.resolve(null), clock = null, host = globalThis.window } = {}) {
    const doc = host.document;
    const pull = node?.querySelector?.("[data-relic-pull]");
    const panel = node?.querySelector?.("[data-relic-console]");
    if (!pull || !panel) return () => {};
    const sheet = panel.querySelector(".relic-console-sheet");
    const reduced = () => host.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const time = (date) => clock?.timeText ? clock.timeText(date) : date.toTimeString().slice(0, 5);
    const day = (date) => clock?.dateLine ? clock.dateLine(date) : date.toDateString().toUpperCase();
    let ticker = 0, drag = null, closeTimer = 0, returning = false, seenAway = false;
    const shell = doc.querySelector(".archive-shell");
    const away = () => Boolean(shell?.hasAttribute("data-search-open") || doc.querySelector(".os-behaviour-dialog"));
    const watcher = host.MutationObserver ? new host.MutationObserver(() => {
      if (!returning) return;
      if (away()) { seenAway = true; return; }
      if (seenAway) { returning = false; seenAway = false; open({ instant: true }); }
    }) : null;
    if (watcher) {
      if (shell) watcher.observe(shell, { attributes: true, attributeFilter: ["data-search-open"] });
      watcher.observe(doc.body, { childList: true });
    }
    function tick() {
      const now = new Date();
      doc.querySelectorAll("[data-relic-clock-time]").forEach((el) => { el.textContent = time(now); });
      doc.querySelectorAll("[data-relic-clock-date]").forEach((el) => { el.textContent = day(now); });
    }
    function fill() {
      // The weather may still be on its way: the chip fills in when it arrives.
      Promise.resolve(weather()).then((reading) => {
        const chip = panel.querySelector("[data-relic-weather]");
        const temp = String(reading?.temp || "").trim();
        chip.hidden = !/\d/.test(temp);
        if (!chip.hidden) chip.textContent = [temp, reading?.condition].filter(Boolean).join(" · ").toUpperCase();
      }).catch(() => {});
      Promise.resolve(waymarks()).then((total) => {
        const marks = panel.querySelector("[data-relic-waymarks]");
        marks.hidden = !Number.isFinite(total);
        if (!marks.hidden) marks.textContent = total + " PASSED THROUGH";
      }).catch(() => {});
    }
    function open({ instant = false } = {}) {
      if (!panel.hidden && panel.hasAttribute("data-open")) return;
      host.clearTimeout(closeTimer);
      tick(); fill();
      panel.classList.toggle("is-instant", instant);
      // Coming back from Search or Settings: the cards stay as they were (no second arrival).
      panel.toggleAttribute("data-returned", instant);
      if (instant) host.setTimeout(() => panel.classList.remove("is-instant"), 600);
      panel.hidden = false;
      void panel.offsetWidth;
      panel.setAttribute("data-open", "");
      pull.setAttribute("aria-expanded", "true");
      if (stack) { if (!instant) stack.scrollTop = 0; host.requestAnimationFrame(shape); }
      sheet.style.removeProperty("--pull");
      try { if (!reduced()) host.navigator?.vibrate?.(10); } catch {}
    }
    function close() {
      panel.removeAttribute("data-open");
      pull.setAttribute("aria-expanded", "false");
      sheet.style.removeProperty("--pull");
      closeTimer = host.setTimeout(() => { if (!panel.hasAttribute("data-open")) panel.hidden = true; }, reduced() ? 0 : 420);
    }
    // Pull the tab down to open; swipe the sheet up to close (it follows the finger).
    const onPullDown = (event) => { drag = { y: event.clientY, id: event.pointerId, from: "pull", moved: false }; pull.setPointerCapture?.(event.pointerId); };
    const onPullMove = (event) => { if (drag?.from === "pull" && event.pointerId === drag.id && event.clientY - drag.y > 8) drag.moved = true; };
    const onPullUp = (event) => {
      if (drag?.from !== "pull" || event.pointerId !== drag.id) return;
      const { moved, y } = drag;
      drag = null;
      if (!moved || event.clientY - y > 30) open();
    };
    const onSheetDown = (event) => { if (event.target.closest(".relic-note, [data-relic-search], [data-relic-settings]")) return; drag = { y: event.clientY, id: event.pointerId, from: "sheet" }; };
    const onSheetMove = (event) => {
      if (drag?.from !== "sheet" || event.pointerId !== drag.id) return;
      const dy = Math.min(0, event.clientY - drag.y);
      sheet.style.setProperty("--pull", dy + "px");
    };
    const onSheetUp = (event) => {
      if (drag?.from !== "sheet" || event.pointerId !== drag.id) return;
      const dy = event.clientY - drag.y;
      drag = null;
      if (dy < -60) close(); else sheet.style.removeProperty("--pull");
    };
    // The latest signals scroll as a vertical list, like the iOS lock screen: a card shrinks and fades
    // as it reaches the top edge and softens toward the bottom, so the list reads as a carousel.
    const stack = panel.querySelector("[data-relic-stack]");
    const cards = stack ? [...stack.querySelectorAll(".relic-note")] : [];
    let framePending = false;
    function shape() {
      framePending = false;
      if (!stack || !cards.length) return;
      const height = stack.clientHeight, top = stack.scrollTop;
      stack.toggleAttribute("data-overflow", stack.scrollHeight > height + 2);
      cards.forEach((card) => {
        const y = card.offsetTop - top, h = card.offsetHeight;
        let scale = 1, fade = 1, lift = 0;
        // Passing the top edge: it shrinks, fades and lags a little, as if sliding under the ones below.
        if (y < 0) { const p = Math.min(1, -y / (h * .9)); scale = 1 - .14 * p; fade = 1 - .92 * p; lift = Math.min(-y, h) * .5; }
        // Below the bottom edge: softer, waiting to come up.
        else if (y + h > height) { const q = Math.min(1, (y + h - height) / (h * .9)); scale = 1 - .05 * q; fade = 1 - .55 * q; }
        card.style.transform = scale === 1 && !lift ? "" : `translateY(${lift.toFixed(1)}px) scale(${scale.toFixed(3)})`;
        card.style.opacity = fade === 1 ? "" : fade.toFixed(3);
      });
    }
    const onStackScroll = () => { if (!framePending) { framePending = true; host.requestAnimationFrame(shape); } };
    const onClick = (event) => {
      if (event.target.closest("[data-relic-close]")) { close(); return; }
      const note = event.target.closest(".relic-note");
      if (note) { close(); if (onOpen) { event.stopPropagation(); onOpen(note.dataset.relicOpen, note.dataset.relicContent); } return; }
      if (event.target.closest("[data-relic-search]")) { returning = true; seenAway = false; close(); if (onSearch) { event.stopPropagation(); onSearch(); } return; }
      if (event.target.closest("[data-relic-settings]")) { returning = true; seenAway = false; close(); if (onSettings) { event.stopPropagation(); onSettings(); } }
    };
    pull.addEventListener("pointerdown", onPullDown);
    pull.addEventListener("pointermove", onPullMove);
    pull.addEventListener("pointerup", onPullUp);
    sheet.addEventListener("pointerdown", onSheetDown);
    sheet.addEventListener("pointermove", onSheetMove);
    sheet.addEventListener("pointerup", onSheetUp);
    sheet.addEventListener("pointercancel", onSheetUp);
    panel.addEventListener("click", onClick);
    stack?.addEventListener("scroll", onStackScroll, { passive: true });
    tick();
    ticker = host.setInterval(tick, 15000);
    return () => {
      host.clearInterval(ticker); host.clearTimeout(closeTimer); watcher?.disconnect();
      pull.removeEventListener("pointerdown", onPullDown);
      pull.removeEventListener("pointermove", onPullMove);
      pull.removeEventListener("pointerup", onPullUp);
      sheet.removeEventListener("pointerdown", onSheetDown);
      sheet.removeEventListener("pointermove", onSheetMove);
      sheet.removeEventListener("pointerup", onSheetUp);
      sheet.removeEventListener("pointercancel", onSheetUp);
      panel.removeEventListener("click", onClick);
    };
  }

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
      if (cart.hasAttribute("data-inserted") && reader.boot.dataset.relicOpen === cart.dataset.record) return;
      panel.dataset.index = String(index);
      carts.forEach((entry, i) => entry.toggleAttribute("data-inserted", i === index));
      const show = () => {
        // The old picture goes at once; the screen stays on its tuning static until the new one has
        // actually arrived (a phone can take a moment), and a picture that fails leaves the screen
        // empty instead of showing the previous game's art.
        const cover = cart.dataset.cover || "";
        reader.img.hidden = true;
        reader.img.onload = reader.img.onerror = null;
        reader.img.removeAttribute("src");
        reader.img.dataset.want = cover;
        if (cover) {
          reader.screen.classList.add("is-tuning");
          const settle = (loaded) => {
            if (reader.img.dataset.want !== cover) return;
            reader.img.hidden = !loaded;
            reader.screen.classList.remove("is-tuning");
          };
          reader.img.onload = () => settle(true);
          reader.img.onerror = () => settle(false);
          reader.img.src = cover;
        } else reader.screen.classList.remove("is-tuning");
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
    function showPanel(k, switching = false) {
      const previous = panel;
      panel = panels[k] || panels[0];
      if (!panel) return; // Logs, Setup and Archive have no tabbed panels.
      if (switching && panel !== previous && !reduced()) {
        panel.classList.remove("is-switching");
        void panel.offsetWidth;
        panel.classList.add("is-switching");
        host.setTimeout(() => panel?.classList.remove("is-switching"), 900);
      }
      panels.forEach((entry) => { entry.hidden = entry !== panel; });
      tabs.forEach((tab, i) => tab.setAttribute("aria-selected", String(panels[i] === panel)));
      select(Number(panel.dataset.index) || 0);
    }
    showPanel(0);
    const onClick = (event) => {
      const tab = event.target.closest("[data-relic-tab]");
      if (tab) { showPanel(Number(tab.dataset.relicTab), true); return; }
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

  return Object.freeze({ instruments, previews, consoleNotes, renderConsole, bindConsole, step, readouts, backdrops, savedIndex, renderHome, bindDial, renderModule, renderList, renderHead, bindModule });
});
