(function (root, factory) {
  const api = root.GestaltBroadcasts || factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GestaltBroadcasts = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // Recovered Broadcasts (2.0): movies and anime as signals the archive salvaged. The section is a
  // receiver: two bands (Features for films, Serials for series), each a sliding scale under a fixed
  // needle, and a monitor that tunes in to whatever station sits under it. Watched is RECOVERED (the
  // picture is clean); watching is RECEIVING (interference stays until it ends). Serials show their
  // episodes as reception bars; the rating is a signal quality out of 10, pending while receiving.
  const bands = [
    { id: "features", title: "FEATURES", unit: "FM", base: 88, step: 0.6, digits: 1 },
    { id: "serials", title: "SERIALS", unit: "SW", base: 6, step: 0.15, digits: 2 }
  ];
  const gap = 76;

  // Studio records keep these under meta; the static export keeps them at the top level.
  function field(record, key) { return record?.meta?.[key] ?? record?.[key]; }
  function text(value) { return value === undefined || value === null ? "" : String(value).trim(); }
  function kindOf(record) {
    const kind = text(field(record, "broadcastKind")).toLowerCase() || text(record?.type).toLowerCase();
    return kind.includes("serial") || kind.includes("series") || kind.includes("anime") ? "serials" : "features";
  }
  // Four signal states: RECEIVING (watching), STANDBY (caught up, waiting for a new season or the end
  // of a break), RECOVERED (finished) and SIGNAL LOST (dropped).
  const stateLabels = { receiving: "RECEIVING", standby: "STANDBY", recovered: "RECOVERED", lost: "SIGNAL LOST" };
  function recovered(record) { return /^(recovered|watched|completed|finished|done)$/i.test(text(record?.status)); }
  function stateOf(record) {
    const status = text(record?.status);
    if (recovered(record)) return "recovered";
    if (/^(standby|on standby|on hold|on break|awaiting season|caught up)$/i.test(status)) return "standby";
    if (/^(signal lost|lost|dropped|abandoned)$/i.test(status)) return "lost";
    return "receiving";
  }
  // Season or arc: a number reads "S2"; words read as the arc ("Egghead" -> "EGGHEAD ARC"), for long
  // runners that never had seasons.
  function seasonOf(record) {
    const value = text(field(record, "season")).replace(/[\u0000-\u001f"<>]/g, "").slice(0, 40).trim();
    if (!value) return null;
    if (/^\d{1,3}$/.test(value)) return Number(value) > 0 ? { kind: "season", value, short: `S${Number(value)}` } : null;
    return { kind: "arc", value, short: /\barc$/i.test(value) ? value.toUpperCase() : `${value.toUpperCase()} ARC` };
  }
  function episodesOf(record) {
    const raw = text(field(record, "episodes"));
    const match = raw.match(/^(\d+)\s*(?:\/\s*(\d+))?$/);
    if (!match) return null;
    const seen = Number(match[1]), total = match[2] ? Number(match[2]) : null;
    return { seen, total: total && total >= seen ? total : total ? seen : null };
  }
  function ratingOf(record) {
    const value = Number(text(field(record, "rating")));
    // A rating shows once there is something to judge: recovered, on standby (so far) or lost.
    return text(field(record, "rating")) !== "" && Number.isFinite(value) && value >= 0 && value <= 10 ? Math.round(value * 10) / 10 : null;
  }
  // The picture on the monitor: the banner if there is one, otherwise the header image (the Studio's
  // picture picker writes headerImage).
  function coverOf(record) { return text(record?.banner) || text(record?.headerImage) || text(field(record, "headerImage")); }
  function yearOf(record) { const year = text(field(record, "year")); return /^\d{4}$/.test(year) ? year : ""; }
  function frequency(band, index) {
    const config = bands.find((entry) => entry.id === band) || bands[0];
    return `${(config.base + index * config.step).toFixed(config.digits)}`;
  }
  // Oldest first along the dial, so new stations appear at the far end.
  function bandRecords(records) {
    const order = (record) => text(record.started) || text(record.updated) || "";
    const sorted = [...(records || [])].filter((record) => record?.section === "broadcasts").sort((a, b) => order(a).localeCompare(order(b)) || text(a.title).localeCompare(text(b.title)));
    return Object.fromEntries(bands.map((band) => [band.id, sorted.filter((record) => kindOf(record) === band.id)]));
  }
  // Tuned at open: the most recently updated broadcast.
  function initialStation(records) {
    const grouped = bandRecords(records);
    let best = null;
    for (const band of bands) grouped[band.id].forEach((record, index) => {
      if (!best || text(record.updated) > text(best.record.updated)) best = { band: band.id, index, record };
    });
    return best ? { band: best.band, index: best.index } : { band: "features", index: 0 };
  }

  // The monitor shows a snippet of the summary (the overall thoughts); notes stay in the entry.
  function summarySnippet(record) {
    const summary = text(record?.summary);
    return summary && !/^no summary recorded\.?$/i.test(summary) ? { label: "SUMMARY", text: summary.length > 220 ? `${summary.slice(0, 217).trimEnd()}…` : summary } : null;
  }

  const defaultEscape = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  function readout(record, band, index, { escape = defaultEscape } = {}) {
    const state = stateOf(record), episodes = band === "serials" ? episodesOf(record) : null, rating = ratingOf(record), year = yearOf(record);
    const season = band === "serials" ? seasonOf(record) : null;
    const config = bands.find((entry) => entry.id === band);
    const quality = {
      recovered: rating !== null ? `SIGNAL QUALITY <b>${rating}</b> / 10` : "SIGNAL QUALITY NOT LOGGED",
      standby: rating !== null ? `SIGNAL QUALITY <b>${rating}</b> / 10 · SO FAR` : "AWAITING NEXT TRANSMISSION",
      receiving: rating !== null ? `SIGNAL QUALITY <b>${rating}</b> / 10 · SO FAR` : "AWAITING FULL SIGNAL",
      lost: rating !== null ? `LAST READING <b>${rating}</b> / 10` : "NO FURTHER SIGNAL"
    }[state];
    // With a total, the bars fill as episodes go by. Without one (a long runner still airing), they
    // show a live signal instead of a made-up fraction.
    const bars = 10;
    const lit = episodes?.total ? Math.round(bars * episodes.seen / episodes.total) : 0;
    const live = Boolean(episodes && !episodes.total);
    return `<p class="receiver-frequency">${escape(frequency(band, index))} ${config.unit} <span>// ${config.title.slice(0, -1)}</span></p>
      <h3 class="receiver-title">${escape(record.title)}</h3>
      <p class="receiver-origin">${year ? `ORIGIN ${escape(year)}` : "ORIGIN UNKNOWN"}</p>
      <p class="receiver-state" data-state="${state}">${stateLabels[state]}</p>
      ${episodes || season ? `<div class="receiver-episodes"><span>${season ? escape(season.short) : ""}${season && episodes ? " · " : ""}${episodes ? `EP ${episodes.seen}${episodes.total ? ` / ${episodes.total}` : ""}` : ""}</span>${episodes ? `<span class="receiver-bars"${live ? " data-live" : ""} aria-hidden="true">${Array.from({ length: bars }, (_, k) => `<i${k < lit ? " data-lit" : ""} style="--bar-index: ${k}"></i>`).join("")}</span>` : ""}</div>` : ""}
      <p class="receiver-quality">${quality}</p>
      ${(() => { const log = summarySnippet(record); return log ? `<p class="receiver-log"><span>${escape(log.label)}</span>${escape(log.text)}</p>` : ""; })()}
      <button class="receiver-open" type="button" data-broadcast-open="${escape(record.id)}">Open transmission log</button>`;
  }
  function renderPage(records, { escape = defaultEscape, image = (src) => src, empty = "No broadcasts recovered yet." } = {}) {
    const grouped = bandRecords(records);
    const start = initialStation(records);
    const total = bands.reduce((sum, band) => sum + grouped[band.id].length, 0);
    const bandMarkup = bands.map((band) => {
      const list = grouped[band.id];
      const index = start.band === band.id ? start.index : Math.max(0, list.length - 1);
      const stations = list.map((record, i) => `<button class="receiver-station" type="button" tabindex="-1" data-station="${i}" data-record="${escape(record.id)}" data-state="${stateOf(record)}" data-title="${escape(text(record.title).toLowerCase())}" style="--station: ${i}" aria-label="${escape(record.title)}, ${frequency(band.id, i)} ${band.unit}">${frequency(band.id, i)}</button>`).join("");
      const templates = list.map((record, i) => `<template data-readout="${i}" data-cover="${escape(coverOf(record) ? image(coverOf(record)) : "")}" data-state="${stateOf(record)}" data-card-frequency="${escape(`${frequency(band.id, i)} ${band.unit}`)}" data-card-title="${escape(text(record.title))}">${readout(record, band.id, i, { escape })}</template>`).join("");
      return `<section class="receiver-band" data-band="${band.id}" data-position="${index}" tabindex="0" aria-label="${band.title.charAt(0) + band.title.slice(1).toLowerCase()} band, ${list.length} ${list.length === 1 ? "station" : "stations"}. Arrow keys tune, Enter opens."${start.band === band.id ? " data-active" : ""}>
        <header><span>// ${band.title}</span><small>${band.unit} · ${list.length} ${list.length === 1 ? "station" : "stations"}</small></header>
        <div class="receiver-scale"><div class="receiver-track" style="--position: ${index}">${stations || `<span class="receiver-silent">NO SIGNAL ON THIS BAND</span>`}</div><i class="receiver-needle" aria-hidden="true"></i></div>
        ${templates}
      </section>`;
    }).join("");
    return `<div class="broadcast-receiver" data-broadcast-receiver>
      <div class="receiver-monitor" data-state="none">
        <div class="receiver-screen"><span class="receiver-bloom" aria-hidden="true"></span><img data-receiver-cover alt="" hidden><span class="receiver-card" aria-hidden="true"><small data-card-frequency></small><strong data-card-title></strong><small>NO PICTURE ON FILE</small></span><span class="receiver-noise" aria-hidden="true"></span><span class="receiver-nosignal">${total ? "TUNING" : "NO SIGNAL"}</span></div>
        <div class="receiver-readout" data-receiver-readout aria-live="polite">${total ? "" : `<p class="receiver-origin">${escape(empty)}</p>`}</div>
      </div>
      <div class="receiver-bands">
        <div class="receiver-scan"><label><span>SCAN</span><input type="search" data-receiver-scan placeholder="title" aria-label="Scan for a broadcast by title. Enter for the next match, Escape to clear." autocomplete="off" spellcheck="false"${total ? "" : " disabled"}></label><small data-receiver-scan-count aria-live="polite"></small></div>
        ${bandMarkup}
      </div>
    </div>`;
  }

  // Tuning: drag the band (it follows, then settles on the nearest station; a flick carries it on),
  // one station per wheel notch, click a station, or arrow keys on the focused band. Up and Down
  // move between bands; Enter opens the tuned broadcast.
  // The screen is the light in the room: when a picture locks in, its colour is sampled (16 x 16, the
  // same weighting as the Dashboard screens) and set on the receiver as --screen-light-rgb, which the
  // housing and faceplate pick up by Night.
  function averageColour(pixels) {
    let red = 0, green = 0, blue = 0, total = 0;
    for (let index = 0; index + 3 < pixels.length; index += 4) {
      if (pixels[index + 3] < 128) continue;
      const r = pixels[index], g = pixels[index + 1], b = pixels[index + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const saturation = max ? (max - min) / max : 0, lightness = max / 255;
      // Lit, colourful pixels carry the light; dark and grey ones barely count.
      const weight = lightness * (0.08 + saturation * saturation * 2.4);
      red += r * weight; green += g * weight; blue += b * weight; total += weight;
    }
    if (!total) return null;
    const mean = [red / total, green / total, blue / total], peak = Math.max(...mean, 1);
    return mean.map((value) => Math.round(value * (220 / peak))).join(" ");
  }
  function bindReceiver(node, { onOpen = () => {}, host = globalThis.window, lightColour = averageColour } = {}) {
    // (lightColour can be swapped for tests; by default the receiver uses its own picture colour.)
    const receiver = node?.matches?.("[data-broadcast-receiver]") ? node : node?.querySelector?.("[data-broadcast-receiver]");
    if (!receiver) return () => {};
    const monitor = receiver.querySelector(".receiver-monitor");
    const screen = receiver.querySelector(".receiver-screen");
    const cover = receiver.querySelector("[data-receiver-cover]");
    const bloom = receiver.querySelector(".receiver-bloom");
    const card = receiver.querySelector(".receiver-card");
    const out = receiver.querySelector("[data-receiver-readout]");
    const bandNodes = [...receiver.querySelectorAll(".receiver-band")];
    const reduced = () => host.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let timer = 0, drag = null;
    const colours = new Map();
    function light() {
      // The address being shown now (the browser keeps naming the previous picture until this one loads).
      const src = cover.hidden || !cover.getAttribute("src") ? "" : cover.src;
      const apply = () => {
        const colour = colours.get(src);
        if (colour && monitor.dataset.state !== "lost") receiver.style.setProperty("--screen-light-rgb", colour);
        else receiver.style.removeProperty("--screen-light-rgb");
      };
      if (!src || colours.has(src)) return apply();
      const read = () => {
        if (!cover.naturalWidth || cover.src !== src) return;
        try {
          const canvas = host.document.createElement("canvas");
          canvas.width = canvas.height = 16;
          const context = canvas.getContext("2d", { willReadFrequently: true });
          context.drawImage(cover, 0, 0, 16, 16);
          colours.set(src, lightColour(context.getImageData(0, 0, 16, 16).data));
        } catch { colours.set(src, null); }
        apply();
      };
      if (cover.complete && cover.naturalWidth) read(); else cover.addEventListener("load", read, { once: true });
    }
    const count = (band) => band.querySelectorAll(".receiver-station").length;
    const position = (band) => Number(band.dataset.position) || 0;
    const place = (band, x, settle) => {
      const track = band.querySelector(".receiver-track");
      track.classList.toggle("is-settling", settle);
      track.style.setProperty("--offset", `${x}px`);
    };
    const mark = (band, index) => band.querySelectorAll(".receiver-station").forEach((station, i) => station.toggleAttribute("data-tuned", i === index));
    function show(band, index) {
      const template = band.querySelector(`template[data-readout="${index}"]`);
      if (!template) return;
      monitor.dataset.state = template.dataset.state;
      out.innerHTML = template.innerHTML;
      const src = template.dataset.cover;
      cover.hidden = !src;
      // No picture: a test card with the station's frequency and title, so the screen never looks stuck.
      screen.toggleAttribute("data-card", !src);
      if (card) {
        card.querySelector("[data-card-frequency]").textContent = template.dataset.cardFrequency || "";
        card.querySelector("[data-card-title]").textContent = template.dataset.cardTitle || "";
      }
      if (src) cover.src = src; else cover.removeAttribute("src");
      // The picture glows from within: a soft copy of it fills the glass behind the image.
      if (bloom) bloom.style.backgroundImage = src ? `url("${src.replace(/["\\\n]/g, encodeURIComponent)}")` : "none";
      screen.classList.remove("is-tuning");
      light();
    }
    function tune(band, index, { focus = false } = {}) {
      const total = count(band);
      if (!total) { bandNodes.forEach((entry) => entry.toggleAttribute("data-active", entry === band)); return; }
      const next = Math.max(0, Math.min(total - 1, index));
      const changed = next !== position(band) || !band.hasAttribute("data-active") || monitor.dataset.state === "none";
      band.dataset.position = String(next);
      place(band, next * gap, true);
      mark(band, next);
      bandNodes.forEach((entry) => entry.toggleAttribute("data-active", entry === band));
      if (focus) band.focus({ preventScroll: true });
      if (!changed) return;
      host.clearTimeout(timer);
      if (reduced()) { show(band, next); return; }
      screen.classList.add("is-tuning");
      timer = host.setTimeout(() => show(band, next), 320);
    }
    for (const band of bandNodes) { place(band, position(band) * gap, false); mark(band, position(band)); }
    const active = bandNodes.find((band) => band.hasAttribute("data-active") && count(band)) || bandNodes.find(count);
    if (active) tune(active, position(active));

    const onDown = (event) => {
      const band = event.target.closest?.(".receiver-band");
      if (!band || event.button !== 0 || !count(band) || event.target.closest(".receiver-open")) return;
      drag = { band, x: event.clientX, start: position(band) * gap, last: event.clientX, time: event.timeStamp, v: 0, moved: false, id: event.pointerId };
    };
    const onMove = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) < 4) return;
      if (!drag.moved) { drag.moved = true; drag.band.setPointerCapture?.(event.pointerId); drag.band.classList.add("is-dragging"); }
      const dt = Math.max(1, event.timeStamp - drag.time);
      drag.v = (event.clientX - drag.last) / dt; drag.last = event.clientX; drag.time = event.timeStamp;
      const max = (count(drag.band) - 1) * gap;
      const x = Math.max(-gap * 0.4, Math.min(max + gap * 0.4, drag.start - dx));
      place(drag.band, x, false);
      mark(drag.band, Math.round(Math.max(0, Math.min(max, x)) / gap));
    };
    const onUp = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const { band, moved, x, start, v } = drag;
      drag = null;
      band.classList.remove("is-dragging");
      if (!moved) return;
      const flick = reduced() ? 0 : -v * 160;
      tune(band, Math.round((start - (event.clientX - x) + flick) / gap), { focus: true });
    };
    const onClick = (event) => {
      const open = event.target.closest?.("[data-broadcast-open]");
      if (open) { onOpen(open.dataset.broadcastOpen); return; }
      const station = event.target.closest?.(".receiver-station");
      const band = event.target.closest?.(".receiver-band");
      if (station && band) tune(band, Number(station.dataset.station), { focus: true });
    };
    const onWheel = (event) => {
      const band = event.target.closest?.(".receiver-band");
      if (!band || !count(band)) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      event.preventDefault();
      tune(band, position(band) + Math.sign(delta));
    };
    const onKey = (event) => {
      const band = event.target.closest?.(".receiver-band");
      if (!band || event.target !== band) return;
      const index = bandNodes.indexOf(band);
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); tune(band, position(band) + (event.key === "ArrowRight" ? 1 : -1)); }
      else if (event.key === "Home" || event.key === "End") { event.preventDefault(); tune(band, event.key === "Home" ? 0 : count(band) - 1); }
      else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const next = bandNodes[index + (event.key === "ArrowDown" ? 1 : -1)];
        if (next) { event.preventDefault(); tune(next, position(next), { focus: true }); }
      } else if (event.key === "Enter") {
        const record = band.querySelector(`.receiver-station[data-station="${position(band)}"]`)?.dataset.record;
        if (record) { event.preventDefault(); onOpen(record); }
      }
    };
    receiver.addEventListener("pointerdown", onDown);
    receiver.addEventListener("pointermove", onMove);
    receiver.addEventListener("pointerup", onUp);
    receiver.addEventListener("pointercancel", onUp);
    receiver.addEventListener("click", onClick);
    receiver.addEventListener("wheel", onWheel, { passive: false });
    receiver.addEventListener("keydown", onKey);
    // SCAN tunes to the first title containing what is typed; Enter steps to the next, Escape clears.
    const scan = receiver.querySelector("[data-receiver-scan]");
    const scanCount = receiver.querySelector("[data-receiver-scan-count]");
    let matches = [], matchIndex = 0;
    const tuneMatch = () => {
      const station = matches[matchIndex];
      if (!station) return;
      tune(station.closest(".receiver-band"), Number(station.dataset.station));
      scanCount.textContent = `${matchIndex + 1} / ${matches.length}`;
    };
    const onScan = () => {
      const query = scan.value.trim().toLowerCase();
      matches = query ? [...receiver.querySelectorAll(".receiver-station")].filter((station) => station.dataset.title?.includes(query)) : [];
      matchIndex = 0;
      scanCount.textContent = query && !matches.length ? "NO SIGNAL" : "";
      tuneMatch();
    };
    const onScanKey = (event) => {
      event.stopPropagation();
      if (event.key === "Enter" && matches.length) { event.preventDefault(); matchIndex = (matchIndex + 1) % matches.length; tuneMatch(); }
      else if (event.key === "Escape" && scan.value) { event.preventDefault(); scan.value = ""; onScan(); }
    };
    scan?.addEventListener("input", onScan);
    scan?.addEventListener("keydown", onScanKey);
    return () => {
      host.clearTimeout(timer);
      receiver.removeEventListener("pointerdown", onDown);
      receiver.removeEventListener("pointermove", onMove);
      receiver.removeEventListener("pointerup", onUp);
      receiver.removeEventListener("pointercancel", onUp);
      receiver.removeEventListener("click", onClick);
      receiver.removeEventListener("wheel", onWheel);
      receiver.removeEventListener("keydown", onKey);
      scan?.removeEventListener("input", onScan);
      scan?.removeEventListener("keydown", onScanKey);
    };
  }

  // The Overview's readout for a broadcast record window (both readers).
  function overviewSpecs(record) {
    const band = kindOf(record), episodes = band === "serials" ? episodesOf(record) : null, rating = ratingOf(record), year = yearOf(record);
    const state = stateOf(record), season = band === "serials" ? seasonOf(record) : null;
    const signal = { recovered: "Recovered", standby: "Standby", receiving: "Receiving", lost: "Signal lost" }[state];
    const pending = { recovered: "Not logged", standby: "Awaiting next transmission", receiving: "Awaiting full signal", lost: "No further signal" }[state];
    return [
      { label: "BAND", value: band === "serials" ? "Serial" : "Feature" },
      { label: "SIGNAL", value: signal },
      ...(year ? [{ label: "ORIGIN", value: year }] : []),
      ...(season ? [{ label: season.kind === "arc" ? "ARC" : "SEASON", value: season.value }] : []),
      ...(episodes ? [{ label: "EPISODES", value: episodes.total ? `${episodes.seen} / ${episodes.total}` : `${episodes.seen}, still airing` }] : []),
      { label: "QUALITY", value: rating !== null ? `${rating} / 10${state === "standby" || state === "receiving" ? " so far" : ""}` : pending }
    ];
  }

  // Go-live: the section launched with a backfill of everything already watched (dated up to
  // 01 / 12 / 2026). Recent Activity only picks Broadcasts up from the launch on, so the backfill doesn't
  // flood it; the section itself still shows every station.
  const liveFrom = "2026-12-02";
  function onAir(item) { return item?.record?.section !== "broadcasts" || String(item?.date || "") >= liveFrom; }
  return Object.freeze({ liveFrom, onAir, summarySnippet, averageColour, bands, gap, stateLabels, coverOf, kindOf, stateOf, seasonOf, recovered, episodesOf, ratingOf, yearOf, frequency, bandRecords, initialStation, readout, renderPage, bindReceiver, overviewSpecs });
});
