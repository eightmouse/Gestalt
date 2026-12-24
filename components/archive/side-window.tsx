"use client";

import { ArrowLeft } from "lucide-react";
import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { noteReaderTitle, RecordBody, RecordOverviewPage } from "@/components/archive/record-content";
import { cleanSummaryText, formatReadableDate, noteEntries, noteTitleDate, recordLastUpdated } from "@/components/archive/record-utils";
import { setupNarrativeNotes, setupProfile } from "@/components/archive/setup-utils";
import type { RecordEntry } from "@/lib/types";
import archiveSearch from "@/public/archive-search.js";
import recordMotion from "@/public/record-motion.js";

type SideView = { view: "picker" } | { view: "entry"; id: string } | { view: "note"; id: string; noteId?: string; index: number };
type SideWindowProps = {
  /** Saved records only: a draft being written never shows here. */
  records: RecordEntry[];
  /** The entry open in the main window, and the note on screen there (left out of the picker). */
  main: RecordEntry;
  openNote?: number;
  handheld?: boolean;
  minimized?: boolean;
  onClose: () => void;
};

const notesFor = (record: RecordEntry) => record.section === "setup" ? setupNarrativeNotes(record) : noteEntries(record.body);

// The side window: an older note, or another entry, read beside the one that is open. It is read-only,
// belongs to that entry and stays mounted next to it, so the entry (and any editor in it) is untouched.
export function SideWindow({ records, main, openNote = -1, handheld = false, minimized = false, onClose }: SideWindowProps) {
  const windowRef = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const [requested, setView] = useState<SideView>({ view: "picker" });
  const [query, setQuery] = useState("");
  const pickerScroll = useRef(0);
  const resumed = useRef(false);
  const close = useEffectEvent(onClose);

  // An entry or note that is no longer filed falls back to the picker.
  const record = requested.view === "picker" ? undefined : records.find((entry) => entry.id === requested.id);
  const notes = record ? notesFor(record) : [];
  const note = requested.view === "note" ? requested.noteId ? notes.find((entry) => entry.id === requested.noteId) : notes[requested.index] : undefined;
  const picker = !record;

  const focusView = useEffectEvent(() => {
    (picker && !handheld ? findRef.current : windowRef.current)?.focus({ preventScroll: true });
  });

  useLayoutEffect(() => {
    const node = windowRef.current;
    const entry = node?.parentElement?.querySelector<HTMLElement>(":scope > .record-window");
    // Coming back from the tray is not an opening: nothing slides, and only a window on top takes the focus.
    if (minimized) resumed.current = true;
    if (minimized || !node || !entry) return;
    const still = resumed.current;
    const release = recordMotion.bindSideWindow(node, entry, { onClose: () => close(), still });
    if (!still || node.hasAttribute("data-over")) focusView();
    return release;
  }, [minimized]);

  const show = (next: SideView) => {
    if (picker) pickerScroll.current = bodyRef.current?.scrollTop ?? 0;
    const target = next.view === "entry" ? records.find((entry) => entry.id === next.id) : undefined;
    // A field note is its one note: go straight to it.
    if (target?.section === "logs") {
      const only = archiveSearch.listNotes(notesFor(target));
      if (only.length === 1) { setView({ view: "note", id: target.id, noteId: only[0].id, index: only[0].index }); return; }
    }
    setView(next);
  };
  const shown = useRef(requested);
  useLayoutEffect(() => {
    if (shown.current === requested) return;
    shown.current = requested;
    if (bodyRef.current) bodyRef.current.scrollTop = requested.view === "picker" ? pickerScroll.current : 0;
    focusView();
  }, [requested]);

  const noteRows = (entry: RecordEntry, open = -1) => archiveSearch.listNotes(notesFor(entry), { title: entry.title, open }).map((item) =>
    <button className="side-row" type="button" key={item.id ?? item.index} onClick={() => show({ view: "note", id: entry.id, noteId: item.id, index: item.index })}>
      <strong>{item.title}</strong>{item.date ? <small>{item.date}</small> : null}
    </button>);
  const lit = (text: string) => archiveSearch.highlight(text, query).map((part, index) => part.hit ? <mark key={index}>{part.text}</mark> : part.text);

  const renderPicker = () => {
    if (!query.trim()) {
      const rows = noteRows(main, openNote);
      return <section className="side-list" aria-label="Notes in this entry"><h3 className="terminal-title">// NOTES IN THIS ENTRY</h3>{rows.length ? rows : <p className="search-empty">No other notes in this entry.</p>}</section>;
    }
    const results = archiveSearch.find(records, query, notesFor);
    return <section className="side-list" aria-label="Matches"><h3 className="terminal-title">// MATCHES</h3>
      {results.length ? results.map((result) => <button className="side-row" type="button" key={archiveSearch.resultKey(result)}
        onClick={() => show(result.kind === "note" ? { view: "note", id: result.record.id, noteId: result.noteId, index: -1 } : { view: "entry", id: result.record.id })}>
        <strong>{lit(result.kind === "note" ? result.title : result.record.title)}</strong><small>{result.detail}</small>
      </button>) : <p className="search-empty">No matching entries or notes.</p>}
    </section>;
  };

  return (
    <aside ref={windowRef} className="side-window" role="dialog" tabIndex={-1} hidden={minimized} data-view={picker ? "picker" : note ? "note" : "entry"}
      aria-label={picker ? "Side window: choose what to read" : `Side window: ${note ? noteReaderTitle(note.title, record.title) : record.title}`}>
      <header className="window-bar">
        <button className="side-window-back" type="button" data-side-back="" hidden={picker} onClick={() => show({ view: "picker" })}><ArrowLeft size={16} aria-hidden="true" />Back</button>
        <span className="side-window-caption">{picker ? "// OPEN BESIDE" : `// ${record.title}`}</span>
        <div className="window-actions"><button type="button" data-window-action="close" data-side-close="" aria-label="Close side window" onClick={onClose}>close</button></div>
      </header>
      <div className="side-window-find" hidden={!picker}>
        <input ref={findRef} type="search" aria-label="Find another entry or note" placeholder="Find another entry or note" autoComplete="off" value={query}
          onChange={(event) => {
            bodyRef.current?.querySelectorAll("[data-cursor]").forEach((row) => row.removeAttribute("data-cursor"));
            setQuery(event.target.value);
            if (bodyRef.current) bodyRef.current.scrollTop = 0;
          }}
          onKeyDown={(event) => {
            if (event.metaKey || event.ctrlKey || event.altKey || event.nativeEvent.isComposing || event.repeat && event.key === "Enter" || !["ArrowDown", "ArrowUp", "Enter"].includes(event.key) || !bodyRef.current) return;
            event.preventDefault();
            if (event.key === "Enter") archiveSearch.cursorRow(bodyRef.current)?.click();
            else archiveSearch.moveCursor(bodyRef.current, event.key === "ArrowDown" ? 1 : -1);
          }} />
      </div>
      <div className="side-window-body" ref={bodyRef}>
        {picker ? renderPicker() : note ? <SideNote record={record} note={note} onOpenEntry={() => setView({ view: "entry", id: record.id })} /> : <SideEntry record={record} notes={noteRows(record)} />}
      </div>
    </aside>
  );
}

function SideNote({ record, note, onOpenEntry }: { record: RecordEntry; note: ReturnType<typeof notesFor>[number]; onOpenEntry: () => void }) {
  const date = noteTitleDate(note.title);
  const title = noteReaderTitle(note.title, record.title);
  return <article className="side-note">
    <header className="side-heading">{date ? <time dateTime={date}>{date.split("-").reverse().join(" / ")}</time> : null}<h2>{title}</h2>{title === record.title ? null : <button className="side-entry-link" type="button" onClick={onOpenEntry}>{record.title}</button>}</header>
    <RecordBody body={note.body} />
  </article>;
}

function SideEntry({ record, notes }: { record: RecordEntry; notes: ReactNode[] }) {
  const setup = record.section === "setup";
  const specs = setup ? setupProfile(record).specs : [];
  const summary = cleanSummaryText(record.summary);
  return <article className="side-entry">
    <header className="side-heading"><h2>{record.title}</h2><p>{record.type} / {record.status} · Updated {formatReadableDate(recordLastUpdated(record))}</p></header>
    {setup || record.section === "logs" ? <>
      {summary ? <section className="record-section"><h3>// OVERVIEW</h3><p>{record.summary}</p></section> : null}
      {specs.length ? <dl className="side-specs">{specs.map((spec, index) => <div key={`${spec.label}-${index}`}><dt>{spec.label}</dt><dd>{spec.value}</dd></div>)}</dl> : null}
    </> : <RecordOverviewPage record={record} />}
    {notes.length ? <section className="side-list" aria-label={`${record.title} notes`}><h3 className="terminal-title">// NOTES</h3>{notes}</section> : null}
  </article>;
}
