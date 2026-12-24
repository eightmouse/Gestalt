(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.GestaltArchiveSearch = factory();
})(globalThis, function () {
  const indexes = new WeakMap();
  // Text as someone would type it: lower case, without ™ ® © or colons, so "dark souls iii" finds
  // "DARK SOULS™ III". `at` maps each letter back to its place in the original, for highlighting.
  function fold(value) {
    let text = "";
    const at = [];
    for (let index = 0; index < value.length; index += 1) {
      const letter = /[\u2122\u00ae\u00a9:]/.test(value[index]) ? "" : /\s/.test(value[index]) ? " " : value[index].toLowerCase();
      if (letter === " " && (!text || text.endsWith(" "))) continue;
      for (const part of letter) { text += part; at.push(index); }
    }
    return { text, at };
  }
  const normalize = (value) => fold(value).text.trim();

  const commands = [
    { kind: "command", id: "cmd-dashboard", title: "Open dashboard", detail: "Jump to system snapshot", section: "system" },
    { kind: "command", id: "cmd-timeline", title: "Open timeline", detail: "Reconstruct recent archive activity", action: "timeline" },
    { kind: "command", id: "cmd-roadmap", title: "Open roadmap", detail: "Work in progress and filed milestones", action: "roadmap" },
    { kind: "command", id: "cmd-connections", title: "Connections", detail: "External channels and social profiles", action: "connections" },
    { kind: "command", id: "cmd-os-behaviour", title: "Settings", detail: "Display, motion, startup, navigation and the tour", action: "behaviour" },
    { kind: "command", id: "cmd-projects", title: "Open projects", detail: "Browse active and filed processes", section: "projects" },
    { kind: "command", id: "cmd-games", title: "Open games", detail: "Browse session and past logs", section: "games" },
    { kind: "command", id: "cmd-broadcasts", title: "Open broadcasts", detail: "Tune the receiver: recovered features and serials", section: "broadcasts" },
    { kind: "command", id: "cmd-logs", title: "Open logs", detail: "Browse field notes", section: "logs" }
  ];

  const readable = (date) => date.split("-").reverse().join(" / ");
  function noteParts(value) {
    const raw = value.trim();
    const prefix = /^(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})\s*[-:\u2013\u2014]?\s*/.exec(raw);
    return {
      title: (prefix ? raw.slice(prefix[0].length) : raw).trim() || "Untitled note",
      date: prefix ? `${prefix[3]}-${prefix[2].padStart(2, "0")}-${prefix[1].padStart(2, "0")}` : ""
    };
  }

  function buildIndex(records, notesFor) {
    const entries = [];
    for (const record of records) {
      if (record.section === "system") continue;
      const notes = notesFor(record);
      entries.push({
        title: normalize(record.title),
        terms: normalize([record.type, record.status, record.section, record.summary, ...notes.filter((note) => !note.id).map((note) => note.title)].join(" ")),
        date: record.updated,
        result: { kind: "record", record, detail: `${record.type} / ${record.status}` }
      });
      const ids = new Map();
      for (const note of notes) if (note.id) ids.set(note.id, (ids.get(note.id) ?? 0) + 1);
      for (const note of notes) {
        if (!note.id || ids.get(note.id) !== 1 || (note.id === "main" && note.title === "Current note")) continue;
        const { title, date } = noteParts(note.title);
        const detail = date ? `${record.title} \u00b7 ${readable(date)}` : record.title;
        entries.push({
          title: normalize(title), terms: normalize(note.title), date: date || record.updated,
          result: { kind: "note", id: `${record.id}:${note.id}`, noteId: note.id, title, detail, record }
        });
      }
    }
    return entries;
  }

  // Prefixes narrow the palette: ">" lists commands only, "#" searches notes only.
  function parseQuery(query) {
    const raw = String(query ?? "").trimStart();
    const mode = raw.startsWith(">") ? "commands" : raw.startsWith("#") ? "notes" : "all";
    return { mode, term: normalize(mode === "all" ? raw : raw.slice(1)) };
  }

  function search(records, query, notesFor, currentGame, latestLog) {
    const { mode, term: modeTerm } = parseQuery(query);
    if (mode !== "all") {
      const extras = [
        ...(currentGame ? [{ kind: "command", id: "cmd-active-game", title: "Open active game", detail: currentGame.title, record: currentGame, content: "notes" }] : []),
        ...(latestLog ? [{ kind: "command", id: "cmd-latest-log", title: "Open latest log", detail: latestLog.title, record: latestLog }] : [])
      ];
      if (mode === "commands") return [...commands, ...extras].filter((command) => !modeTerm || normalize(`${command.title} ${command.detail}`).includes(modeTerm));
      if (!modeTerm) return [];
      return search(records, modeTerm.length === 1 ? `${modeTerm} ` : modeTerm, notesFor).filter((result) => result.kind === "note");
    }
    const term = normalize(query);
    if (!term) return commands.slice(0, 5);

    const shortQuery = term.length === 1;
    const matchedCommands = shortQuery ? [] : [
      ...commands,
      ...(currentGame ? [{ kind: "command", id: "cmd-active-game", title: "Open active game", detail: currentGame.title, record: currentGame, content: "notes" }] : []),
      ...(latestLog ? [{ kind: "command", id: "cmd-latest-log", title: "Open latest log", detail: latestLog.title, record: latestLog }] : [])
    ].filter((command) => normalize(`${command.title} ${command.detail}`).includes(term));

    return [...matchedCommands, ...rankMatches(records, term, notesFor).slice(0, 6)].slice(0, 8);
  }

  // Entries and notes that match, best first. A single letter only matches the start of a title.
  function rankMatches(records, term, notesFor) {
    const shortQuery = term.length === 1;
    // Both readers replace the record collection when saved content changes.
    let index = indexes.get(records);
    if (!index) {
      index = buildIndex(records, notesFor);
      indexes.set(records, index);
    }
    const matches = [];
    for (const entry of index) {
      const rank = entry.title === term ? 0
        : entry.title.startsWith(term) ? 1
        : shortQuery ? -1
        : entry.title.includes(term) ? 2
        : entry.terms.includes(term) ? 3 : -1;
      if (rank !== -1) matches.push({ ...entry, rank });
    }
    matches.sort((a, b) => a.rank - b.rank
      || (a.result.kind === "note") - (b.result.kind === "note")
      || b.date.localeCompare(a.date) || a.result.record.priority - b.result.record.priority);
    return matches.map(({ result }) => result);
  }

  // The side window's find field: entries and notes only, never commands.
  function find(records, query, notesFor, limit = 14) {
    const term = normalize(String(query ?? ""));
    return term ? rankMatches(records, term, notesFor).slice(0, limit) : [];
  }

  // An entry's notes as a plain list, newest first; undated ones keep their order at the end. `open` is
  // the note already on screen, left out. A note is remembered by its id, so saving a newer one above it
  // cannot swap it for another; without a usable id only its place is known.
  function listNotes(notes, { title = "", open = -1 } = {}) {
    return notes.map((note, index) => {
      const parts = noteParts(note.title);
      const unique = note.id && notes.filter((other) => other.id === note.id).length === 1;
      return { index, id: unique ? note.id : undefined, title: parts.title === "Current note" ? title || parts.title : parts.title, key: parts.date, date: parts.date ? readable(parts.date) : "", blank: !note.body.trim() };
    }).filter((note) => !note.blank && note.index !== open)
      .sort((a, b) => b.key.localeCompare(a.key) || a.index - b.index)
      .map(({ index, id, title, date }) => ({ index, id, title, date }));
  }

  // The palette's empty view: what you opened last, every section, and the system commands.
  const recentKey = "gestalt.palette-recent";
  let recentThisPage = [];
  function readRecent(storage) {
    try {
      const local = storage || globalThis.localStorage;
      if (local.getItem("gestalt.local-memory") === "granted") {
        const saved = JSON.parse(local.getItem(recentKey) || "[]");
        if (Array.isArray(saved)) return saved.filter((id) => typeof id === "string").slice(0, 5);
      }
    } catch { /* Fall back to this page's list. */ }
    return recentThisPage.slice(0, 5);
  }
  function rememberRecent(id, storage) {
    if (typeof id !== "string" || !id) return;
    const next = [id, ...readRecent(storage).filter((entry) => entry !== id)].slice(0, 5);
    recentThisPage = next;
    try {
      const local = storage || globalThis.localStorage;
      if (local.getItem("gestalt.local-memory") === "granted") local.setItem(recentKey, JSON.stringify(next));
    } catch { /* This page still remembers. */ }
  }
  // The entries behind that list, without the one named (the side window leaves out the open entry).
  function recentEntries(records, without, recentIds = readRecent()) {
    const byId = new Map(records.map((record) => [record.id, record]));
    return recentIds.map((id) => byId.get(id)).filter((record) => record && record.section !== "system" && record.id !== without).slice(0, 4);
  }
  // The side window's own list of notes: with entries listed under it, a long one shows only the newest,
  // so they stay in sight. Never folded to hide a single row.
  const notesShown = 4;
  function foldNotes(notes, { all = false, followed = false } = {}) {
    return all || !followed || notes.length <= notesShown + 1 ? notes : notes.slice(0, notesShown);
  }
  function home(records, recentIds = readRecent()) {
    const recent = recentEntries(records, undefined, recentIds)
      .map((record) => ({ kind: "record", record, detail: `${record.type} / ${record.status}` }));
    const command = (id) => commands.find((entry) => entry.id === id);
    // System first, Recent last. No "Go to" list: the sidebar and Terminal already go everywhere,
    // and typing a section's name still finds its command.
    return [
      { id: "system", label: "SYSTEM", items: ["cmd-timeline", "cmd-roadmap", "cmd-connections"].map(command) },
      { id: "recent", label: "RECENT", items: recent }
    ].filter((group) => group.items.length);
  }
  // Results filed under headings, in the order the search ranked them.
  function group(results) {
    return [
      { id: "commands", label: "COMMANDS", items: results.filter((result) => result.kind === "command") },
      { id: "entries", label: "ENTRIES", items: results.filter((result) => result.kind === "record") },
      { id: "notes", label: "NOTES", items: results.filter((result) => result.kind === "note") }
    ].filter((entry) => entry.items.length);
  }
  // The first place the query appears in a title, so the matching letters can be lit.
  function highlight(text, query) {
    const value = String(text ?? "");
    const { term } = parseQuery(query);
    const folded = fold(value);
    const found = term ? folded.text.indexOf(term) : -1;
    if (found < 0) return [{ text: value, hit: false }];
    const from = folded.at[found], to = folded.at[found + term.length - 1] + 1;
    return [{ text: value.slice(0, from), hit: false }, { text: value.slice(from, to), hit: true }, { text: value.slice(to), hit: false }].filter((part) => part.text);
  }

  // The palette's cursor: ↑↓ move it over the rows (wrapping), Enter opens the row under it. With
  // no cursor yet, the first row is the one Enter opens, and the first ↓ moves to the second.
  function moveCursor(list, delta) {
    const rows = [...list.querySelectorAll("button")];
    if (!rows.length) return null;
    const at = rows.findIndex((row) => row.hasAttribute("data-cursor"));
    const next = at < 0 ? (delta > 0 ? 1 : rows.length - 1) % rows.length : (at + delta + rows.length) % rows.length;
    for (const row of rows) row.removeAttribute("data-cursor");
    rows[next].setAttribute("data-cursor", "");
    rows[next].scrollIntoView?.({ block: "nearest" });
    return rows[next];
  }
  function cursorRow(list) {
    return list.querySelector("button[data-cursor]") || list.querySelector("button");
  }

  // Closing: both readers drop the palette at once, so a still copy of it (inert, without ids) stays
  // in its place for one beat to lift and fade with the scrim. Desktop only, and not under Reduced
  // Motion. Opening again clears any copy that is still leaving.
  const leaveMs = 170;
  function leavePalette(panel, host = globalThis.window) {
    const parent = panel?.parentNode;
    if (!parent || typeof panel.cloneNode !== "function" || !host?.matchMedia) return null;
    if (!host.matchMedia("(min-width: 761px)").matches || host.matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    const ghost = panel.cloneNode(true);
    const value = panel.querySelector?.("input")?.value;
    ghost.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    ghost.removeAttribute("id");
    const input = ghost.querySelector("input");
    if (input && value != null) input.value = value;
    ghost.setAttribute("data-closing", "");
    ghost.setAttribute("aria-hidden", "true");
    ghost.inert = true;
    parent.appendChild(ghost);
    host.setTimeout(() => ghost.remove(), leaveMs);
    return ghost;
  }
  function clearPaletteGhosts(doc = globalThis.document) {
    doc?.querySelectorAll?.(".command-panel[data-closing]").forEach((node) => node.remove());
  }

  function resultKey(result) {
    return `${result.kind}:${result.kind === "record" ? result.record.id : result.id}`;
  }

  return Object.freeze({ search, find, listNotes, recentEntries, foldNotes, resultKey, parseQuery, home, group, highlight, readRecent, rememberRecent, moveCursor, cursorRow, leavePalette, clearPaletteGhosts });
});
