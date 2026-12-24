"use client";

import { ImageLightbox } from "@/components/archive/image-lightbox";
import { renderCipherLetters } from "@/components/archive/headline-text";
import { gameActivityLabel, gameActivityValue, gameLogPlacement } from "@/lib/game-state";
import { ArrowLeft, Maximize2, Minimize2, Settings, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import {
  contentOrdinal,
  FocusedNotePanel,
  RecordNoteFiles,
  getRecordContents,
  noteReaderTitle,
  NoteFileSearch,
  NoteSearchBox,
  RecordBody,
  RecordContentPanel,
  UpdateHistory,
  UpdateHistoryModal,
  RecommendationModal,
  RecommendationWindow
} from "@/components/archive/record-content";
import { formatReadableDate, noteEntries, recordHeaderImage, recordLastUpdated } from "@/components/archive/record-utils";
import { setupGroupFor, setupNarrativeNotes, setupPathFor, setupProfile } from "@/components/archive/setup-utils";
import type { ContentKey } from "@/components/archive/types";
import type { InlineNoteFile } from "@/lib/inline-editing";
import type { RecordEntry } from "@/lib/types";
import imageFraming from "@/public/image-framing.js";
import pocket from "@/public/pocket-index.js";
import recordLinks from "@/public/record-links.js";
import recordMotion from "@/public/record-motion.js";
import { NoteLinkControl, RecordLinkButton, RecordLinkFeedback, SideWindowButton } from "@/components/archive/record-link-control";
import type { ArchiveNote } from "@/public/note-inline.js";
import memoryState from "@/public/memory-state.js";
import { steamBannerImage } from "@/public/steam-display.mjs";
type RecordWindowProps = {
  handheld?: boolean;
  minimized?: boolean;
  accessPending?: boolean;
  accessComplete?: boolean;
  initialContent: ContentKey;
  initialNoteIndex?: number;
  linkedNoteId?: string;
  maximized: boolean;
  record: RecordEntry;
  shareable?: boolean;
  onEdit?: (content?: ContentKey, file?: InlineNoteFile) => void;
  editor?: ReactNode;
  editorBusy?: boolean;
  escapeBlocked?: boolean;
  onClose: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  onOpenFullEntry?: () => void;
  sideOpen?: boolean;
  onToggleSide?: () => void;
  onNoteChange?: (index: number) => void;
};

export function RecordWindow({ handheld, minimized = false, accessPending = false, accessComplete = false, initialContent, initialNoteIndex, linkedNoteId, maximized, record, shareable, onEdit, editor, editorBusy, escapeBlocked, onClose, onMinimize, onMaximize, onOpenFullEntry, sideOpen, onToggleSide, onNoteChange }: RecordWindowProps) {
  if (record.section === "setup") {
    return <SetupRecordWindow handheld={handheld} minimized={minimized} accessPending={accessPending} accessComplete={accessComplete} maximized={maximized} record={record} shareable={shareable} initialNoteIndex={initialNoteIndex} linkedNoteId={linkedNoteId} onEdit={onEdit} editor={editor} editorBusy={editorBusy} escapeBlocked={escapeBlocked} onClose={onClose} onMinimize={onMinimize} onMaximize={onMaximize} sideOpen={sideOpen} onToggleSide={onToggleSide} />;
  }

  return <ArchiveRecordWindow handheld={handheld} minimized={minimized} accessPending={accessPending} accessComplete={accessComplete} initialContent={initialContent} initialNoteIndex={initialNoteIndex} linkedNoteId={linkedNoteId} maximized={maximized} record={record} shareable={shareable} onEdit={onEdit} editor={editor} editorBusy={editorBusy} escapeBlocked={escapeBlocked} onClose={onClose} onMinimize={onMinimize} onMaximize={onMaximize} onOpenFullEntry={onOpenFullEntry} sideOpen={sideOpen} onToggleSide={onToggleSide} onNoteChange={onNoteChange} />;
}

function useRecordFocus(minimized: boolean | undefined, id: string) {
  const ref = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!minimized) return recordMotion.focusWithin(ref.current);
  }, [minimized, id]);
  return ref;
}

function handleRecordEscape(event: KeyboardEvent<HTMLElement>, dismiss: () => void) {
  if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.nativeEvent.isComposing || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
  event.preventDefault();
  event.stopPropagation();
  dismiss();
}

// While editing, Escape closes an open side window and goes no further, so it cannot also leave the
// editor. An expanded search inside the editor keeps its own Escape.
function handleEditorEscape(event: KeyboardEvent<HTMLElement>, sideOpen?: boolean, onToggleSide?: () => void) {
  if (!sideOpen || !onToggleSide || (event.target as Element).closest?.(".record-note-search[data-expanded]")) return;
  handleRecordEscape(event, onToggleSide);
}

function ArchiveRecordWindow({ handheld, minimized, accessPending, accessComplete, initialContent, initialNoteIndex, linkedNoteId, maximized, record, shareable, onEdit, editor, editorBusy, escapeBlocked, onClose, onMinimize, onMaximize, onOpenFullEntry, sideOpen, onToggleSide, onNoteChange }: RecordWindowProps) {
  const windowRef = useRecordFocus(minimized, record.id);
  const logs = record.section === "logs";
  const paper = logs && !editor;
  const noteDirectory = record.section === "games" || record.section === "projects" || record.section === "broadcasts";
  const readingLayout = noteDirectory || logs;
  const contents = getRecordContents(record);
  const readingContents = pocket.readingContents(record.section, contents);
  const [requestedContent, setActiveContent] = useState<ContentKey>(initialContent);
  const availableContent = contents.some((item) => item.key === requestedContent) ? requestedContent : logs ? "notes" : "overview";
  const activeContent = handheld ? pocket.readingView(record.section, availableContent) : availableContent;
  const [keepArtwork, setKeepArtwork] = useState(false);
  // Tabs: the underline glides to the chosen tab and the new content slides in from the side you moved
  // toward (measured before paint, so nothing flashes in unanimated first).
  const tabLinksRef = useRef<HTMLDivElement>(null);
  const contentViewRef = useRef<HTMLDivElement>(null);
  const previousContent = useRef(activeContent);
  useLayoutEffect(() => {
    recordMotion.placeTabIndicator(tabLinksRef.current, window);
    const from = previousContent.current;
    previousContent.current = activeContent;
    if (from === activeContent) return;
    const order = contents.map((item) => item.key);
    recordMotion.enterTabContent(contentViewRef.current, order.indexOf(activeContent) - order.indexOf(from), window);
  }, [activeContent]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const place = () => recordMotion.placeTabIndicator(tabLinksRef.current, window);
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, []);
  const [noteSearchQuery, setNoteSearchQuery] = useState("");
  const [noteFileSearchOpen, setNoteFileSearchOpen] = useState(false);
  const fileSearchInput = useRef<HTMLInputElement>(null);
  const fileSearchButton = useRef<HTMLButtonElement>(null);
  const [focusedNoteIndex, setFocusedNoteIndex] = useState(initialNoteIndex);
  const [noteFileOpen, setNoteFileOpen] = useState(initialNoteIndex !== undefined && !onOpenFullEntry);
  const returnToFile = useRef<number | undefined>(undefined);
  const [updateHistoryOpen, setUpdateHistoryOpen] = useState(false);
  const [recommendationOpen, setRecommendationOpen] = useState(false);
  const closeRecommendation = () => {
    setRecommendationOpen(false);
    window.requestAnimationFrame(() => windowRef.current?.querySelector<HTMLElement>("[data-recommendation-open]")?.focus({ preventScroll: true }));
  };
  const recommendationWindow = { open: recommendationOpen, onOpen: () => setRecommendationOpen(true) };
  const updateHistoryRef = useRef<HTMLDivElement | null>(null);
  const artwork = imageFraming.recordHeadingArtwork(record, steamBannerImage);
  const readingNotes = activeContent === "notes";
  const retractArtwork = readingNotes && !readingLayout;
  const canSearchNoteFiles = noteDirectory && noteEntries(record.body).length > 1;
  const dashboardNote = onOpenFullEntry && initialNoteIndex !== undefined ? noteEntries(record.body)[initialNoteIndex] : undefined;
  const directoryNote = noteDirectory && readingNotes && noteFileOpen && focusedNoteIndex !== undefined ? noteEntries(record.body)[focusedNoteIndex] : undefined;
  const focusedNote = editor ? undefined : dashboardNote ?? directoryNote;
  const shownNote = focusedNote ? (dashboardNote ? initialNoteIndex : focusedNoteIndex) ?? -1 : -1;
  useEffect(() => { onNoteChange?.(shownNote); }, [shownNote]); // eslint-disable-line react-hooks/exhaustive-deps
  const editIndex = dashboardNote ? initialNoteIndex : directoryNote || (logs && readingNotes) ? focusedNoteIndex : undefined;
  const editableNote = editIndex === undefined ? undefined : (dashboardNote ?? directoryNote ?? noteEntries(record.body)[editIndex]);
  const editFile = editableNote && editIndex !== undefined
    ? { index: editIndex, id: editableNote.id, title: editableNote.title }
    : undefined;
  const caption = paper ? "FIELD NOTE" : focusedNote ? `// ${noteReaderTitle(focusedNote.title, record.title)}` : readingLayout || readingNotes ? `// ${record.title}` : "// ARCHIVE ENTRY";
  const headingImage = artwork && (!retractArtwork || keepArtwork) ? <img key={artwork.src} className="heading-banner-image" src={artwork.src} alt="" decoding="async" referrerPolicy="no-referrer" style={imageFraming.headerFrameStyle(record.meta)} onError={artwork.coverFallback ? (event) => {
    const image = event.currentTarget;
    if (image.dataset.coverFallback) return;
    image.dataset.coverFallback = "true";
    image.src = artwork.coverFallback;
  } : undefined} /> : null;
  const focusReading = () => {
    windowRef.current?.focus({ preventScroll: true });
    const layout = windowRef.current?.querySelector(".record-layout");
    if (layout) layout.scrollTop = 0;
  };

  const selectContent = (key: ContentKey) => {
    if (activeContent !== key) memoryState.record("content.select", { view: key });
    if (key !== activeContent) {
      const layout = windowRef.current?.querySelector(".record-layout");
      if (layout && !handheld) layout.scrollTop = 0;
      if (key === "notes" && !readingLayout) setKeepArtwork(true);
    }
    setActiveContent(key);
    if (handheld || key !== "notes") {
      setNoteSearchQuery("");
      setFocusedNoteIndex(undefined);
      setNoteFileOpen(false);
    }
    if (key !== "notes") setNoteFileSearchOpen(false);
    setUpdateHistoryOpen(false);
    setRecommendationOpen(false);
  };
  const noteSearch = readingNotes && !readingLayout ? <NoteSearchBox query={noteSearchQuery} record={record} onQueryChange={setNoteSearchQuery} /> : null;

  const toggleNoteFileSearch = (open: boolean) => {
    if (open && !readingNotes) selectContent("notes");
    setNoteFileSearchOpen(open);
    if (open) window.requestAnimationFrame(() => fileSearchInput.current?.focus());
    else {
      setNoteSearchQuery("");
      fileSearchButton.current?.focus({ preventScroll: true });
    }
  };

  useEffect(() => {
    setActiveContent(initialContent);
    setNoteSearchQuery("");
    setNoteFileSearchOpen(false);
    setFocusedNoteIndex(initialNoteIndex);
    setNoteFileOpen(initialNoteIndex !== undefined && !onOpenFullEntry);
    setUpdateHistoryOpen(false);
    setRecommendationOpen(false);
  }, [initialContent, initialNoteIndex, record.id]);

  // Index and paper: opening a note, the paper rises into place; back on the index, the list settles,
  // the month holding the note just read opens, and its row is lit for a moment.
  const hadFocusedNote = useRef(Boolean(focusedNote));
  useLayoutEffect(() => {
    const was = hadFocusedNote.current;
    hadFocusedNote.current = Boolean(focusedNote);
    if (was === Boolean(focusedNote) || !noteDirectory) return;
    const view = windowRef.current;
    if (focusedNote) { recordMotion.markEntrance(view?.querySelector(".focused-note"), "note", window); return; }
    const index = returnToFile.current;
    const row = index === undefined ? null : view?.querySelector<HTMLElement>(`.record-note-files [data-note-file-index="${index}"]`);
    const month = row?.closest("details");
    // Opened at once (a growing group can't take focus until it has grown), so the focus below lands.
    if (month && !month.open) { month.setAttribute("data-snap", ""); month.open = true; row?.focus({ preventScroll: true }); month.removeAttribute("data-snap"); }
    recordMotion.markEntrance(view?.querySelector(".record-note-files"), "index", window);
    recordMotion.markEntrance(row, "returned", window);
  }, [focusedNote]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const index = returnToFile.current;
    if (!focusedNote && index !== undefined) {
      returnToFile.current = undefined;
      windowRef.current?.querySelector<HTMLElement>(`[data-note-file-index="${index}"]`)?.focus();
    }
  }, [focusedNote, windowRef]);

  useEffect(() => {
    if (handheld) setActiveContent((current) => pocket.readingView(record.section, current));
  }, [handheld, record.section]);

  useEffect(() => {
    if (!updateHistoryOpen) {
      return;
    }

    const closeUpdateHistory = (event: MouseEvent) => {
      const target = event.target;

      if (!(target instanceof Element) || updateHistoryRef.current?.contains(target) || target.closest(".update-history-window")) {
        return;
      }

      setUpdateHistoryOpen(false);
    };

    document.addEventListener("mousedown", closeUpdateHistory);
    return () => document.removeEventListener("mousedown", closeUpdateHistory);
  }, [updateHistoryOpen]);

  const readingDetails = <div className="record-reading-details">
    {logs ? <dl className="record-reading-dates">
      <div><dt>Created</dt><dd>{record.started ? formatReadableDate(record.started) : "Unknown"}</dd></div>
      <div><dt>Last Updated</dt><dd>{formatReadableDate(recordLastUpdated(record))}</dd></div>
    </dl> : null}
    {record.section !== "games" ? <UpdateHistory body={record.body} containerRef={updateHistoryRef} isOpen={updateHistoryOpen} onToggle={() => setUpdateHistoryOpen((current) => !current)} /> : null}
  </div>;

  return (
    <>
    <article
      ref={windowRef}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      hidden={minimized}
      inert={minimized}
      className={`${maximized ? "record-window is-maximized" : "record-window"}${accessPending ? " is-access-pending" : accessComplete ? " is-access-complete" : ""}${updateHistoryOpen || recommendationOpen ? " has-index-modal" : ""}${readingLayout ? " has-reading-layout" : ""}${logs ? " is-log-record" : ""}${paper ? " is-field-paper-reader" : ""}${focusedNote ? " is-note-reader" : readingNotes ? " is-notes-view" : ""}`}
      data-state={recordStateKey(record.status)}
      aria-label={`${record.title} ${paper || focusedNote ? "note reader" : "archive entry"}`}
      onKeyDown={(event) => {
        if (editor && !minimized) handleEditorEscape(event, sideOpen, onToggleSide);
        if (minimized || escapeBlocked || editor || editorBusy) return;
        handleRecordEscape(event, () => {
          if (recommendationOpen) closeRecommendation();
          else if (updateHistoryOpen) {
            setUpdateHistoryOpen(false);
            updateHistoryRef.current?.querySelector("button")?.focus({ preventScroll: true });
          } else if (!focusedNote && canSearchNoteFiles && noteFileSearchOpen) toggleNoteFileSearch(false);
          else if (noteSearchQuery && !focusedNote) setNoteSearchQuery("");
          else if (sideOpen) onToggleSide?.();
          else onClose();
        });
      }}
    >
      {!paper ? <RecordAccessSurface /> : null}
      <header className="window-bar">
        <button className="pocket-record-back" type="button" disabled={editorBusy} onClick={onClose}><ArrowLeft size={16} aria-hidden="true" />Back</button>
        <div className="window-title-group">
          <span className="record-window-caption">{caption}</span>
        </div>
        <div className="window-control-group">
          {onToggleSide ? <SideWindowButton open={Boolean(sideOpen)} onToggle={onToggleSide} /> : null}
          {shareable ? <RecordLinkButton id={record.id} noteId={focusedNote?.id} /> : null}
          {onEdit && (!dashboardNote || noteDirectory) ? <button className="window-edit-action" type="button" disabled={editorBusy} onClick={() => editFile ? onEdit(activeContent, editFile) : onEdit(activeContent)} aria-pressed={Boolean(editor)} aria-label={editor ? "Read saved record" : editFile ? "Edit this note locally" : "Edit this record locally"} title={editor ? "Read saved record" : editFile ? "Edit note locally" : "Edit locally"}><Settings size={15} aria-hidden="true" /></button> : null}
          <div className="window-actions">
            <button type="button" disabled={editorBusy} data-window-action="minimize" onClick={onMinimize} aria-label="Minimize record">
              <Minimize2 size={14} />
            </button>
            <button type="button" data-window-action="maximize" onClick={onMaximize} aria-label={maximized ? "Restore record" : "Maximize record"}>
              <Maximize2 size={14} />
            </button>
            <button type="button" disabled={editorBusy} data-window-action="close" onClick={onClose} aria-label="Close record">
              <X size={15} />
            </button>
          </div>
        </div>
      </header>

      {shareable ? <RecordLinkFeedback note={Boolean(focusedNote?.id)} unavailable={Boolean(linkedNoteId && initialNoteIndex === undefined)} /> : null}
      <div className={editor ? "record-layout is-editing-record" : "record-layout"} aria-busy={editorBusy || undefined}>
        {editor ?? (focusedNote ? <FocusedNotePanel note={focusedNote} recordTitle={record.title} toFiles={Boolean(directoryNote && !dashboardNote)} onReturn={() => {
          focusReading();
          if (noteDirectory) returnToFile.current = focusedNoteIndex;
          if (dashboardNote) {
            if (noteDirectory && shareable) recordLinks.open(window, record.id);
            onOpenFullEntry?.();
          }
          else {
            setNoteFileOpen(false);
            if (shareable) recordLinks.open(window, record.id);
          }
        }} /> : <>
        <div className="record-main">
          {readingLayout && contents.length > 1 ? <nav className="record-view-tabs" aria-label="Entry contents">
            <div className="record-view-tab-links" ref={tabLinksRef}>
              {contents.map(({ key, label }) => <button type="button" key={key} aria-current={key === activeContent ? "true" : undefined} onClick={() => selectContent(key)}>{label}</button>)}
            </div>
            {canSearchNoteFiles ? <NoteFileSearch expanded={noteFileSearchOpen} query={noteSearchQuery} inputRef={fileSearchInput} buttonRef={fileSearchButton} onToggle={toggleNoteFileSearch} onQueryChange={setNoteSearchQuery} /> : null}
          </nav> : null}
          {paper ? <div className="record-heading field-paper-heading">
            <div className="field-paper-filing"><span>{recordLinks.traceId(record.id, "logs")}</span><span>{record.status}</span></div>
            <h2>{record.title}</h2>
            {headingImage}
          </div> : <div
            className={`${artwork ? "record-heading has-heading-banner" : "record-heading"}${retractArtwork ? " is-notes-heading" : ""}`}
          >
            {headingImage}
            <span className="record-kind">{record.type.toUpperCase()}</span>
            <span className="record-id">{recordLinks.traceId(record.id, record.section)}</span>
            <h2>
              <span
                className={record.title.length > 26 ? "record-title-text is-long-title" : "record-title-text"}
              >
                {record.title}
              </span>
            </h2>
            <p>
              Status: {record.status}
              {record.section === "games" && gameLogPlacement(record) === "session" && gameActivityValue(record) ? <><span>.</span>Activity: {gameActivityLabel(record)}</> : null}
              <span>.</span>
              Type: {record.type}
              {record.started ? (
                <>
                  <span>.</span>
                  Started: {formatReadableDate(record.started)}
                </>
              ) : null}
              <span>.</span>
              Updated: {formatReadableDate(recordLastUpdated(record))}
            </p>
          </div>}

          {!readingLayout && readingContents.length > 1 ? <label className="pocket-record-contents">
            <span>Contents</span>
            <span className="pocket-record-select">
              <select value={activeContent} onChange={(event) => {
                const item = readingContents.find(({ key }) => key === event.target.value);
                if (item) selectContent(item.key);
              }}>
                {readingContents.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
              </select>
            </span>
          </label> : null}
          {logs ? readingDetails : null}
          <div className="record-content-view" ref={contentViewRef}>
            {noteDirectory && readingNotes ? <RecordNoteFiles query={noteSearchQuery} record={record} onOpen={(index) => {
              focusReading();
              setFocusedNoteIndex(index);
              setNoteFileOpen(true);
              if (shareable) recordLinks.open(window, record.id, noteEntries(record.body)[index]?.id);
              memoryState.record("note.expand", { index: index + 1 });
            }} /> : <RecommendationWindow.Provider value={recommendationWindow}><RecordContentPanel activeContent={activeContent} focusedNoteIndex={focusedNoteIndex} noteSearchQuery={noteSearchQuery} record={record} shareable={shareable} handheld={handheld} noteSearch={handheld ? noteSearch : undefined} /></RecommendationWindow.Provider>}
          </div>
          {noteDirectory && activeContent === "overview" ? readingDetails : null}
        </div>

        {!readingLayout ? <aside className="record-aside">
          <div className="record-contents-list">
            <h3>CONTENTS</h3>
            <ol>
              {contents.map((item, index) => (
                <li className={activeContent === item.key ? "is-active" : ""} key={item.key}>
                  <button
                    type="button"
                    onClick={() => selectContent(item.key)}
                  >
                    {contentOrdinal(record, index)}_{item.label}
                  </button>
                </li>
              ))}
            </ol>
          </div>

          <dl className="record-meta">
            <div>
              <dt>Created:</dt>
              <dd>{record.started ? formatReadableDate(record.started) : "Unknown"}</dd>
            </div>
            <div>
              <dt>Last Updated:</dt>
              <dd>{formatReadableDate(recordLastUpdated(record))}</dd>
            </div>
          </dl>
          {handheld ? null : noteSearch}
          {record.section === "games" || activeContent === "notes" ? null : (
            <UpdateHistory body={record.body} containerRef={updateHistoryRef} isOpen={updateHistoryOpen} onToggle={() => setUpdateHistoryOpen((current) => !current)} />
          )}
        </aside> : null}
        </>)}
      </div>
      {updateHistoryOpen && record.section !== "games" ? <UpdateHistoryModal body={record.body} onClose={() => setUpdateHistoryOpen(false)} /> : null}
      {recommendationOpen && record.section === "games" && !focusedNote ? <RecommendationModal record={record} onClose={closeRecommendation} /> : null}
    </article>
    </>
  );
}

function SetupRecordWindow({ handheld, minimized, accessPending, accessComplete, initialNoteIndex, linkedNoteId, maximized, record, shareable, onEdit, editor, editorBusy, escapeBlocked, onClose, onMinimize, onMaximize, sideOpen, onToggleSide }: Omit<RecordWindowProps, "initialContent">) {
  const windowRef = useRecordFocus(minimized, record.id);
  const editing = Boolean(editor);
  const wasEditing = useRef(editing);
  useEffect(() => {
    if (wasEditing.current && !editing && !minimized && document.activeElement === document.body) {
      windowRef.current?.querySelector<HTMLButtonElement>(".window-edit-action")?.focus({ preventScroll: true });
    }
    wasEditing.current = editing;
  }, [editing, minimized, windowRef]);
  const group = setupGroupFor(record);
  const profile = setupProfile(record);
  const headerImage = setupRecordImage(record);
  const notes = setupNarrativeNotes(record);
  const [expandedImage, setExpandedImage] = useState<{ alt: string; src: string } | null>(null);
  useEffect(() => {
    if (!minimized && linkedNoteId && initialNoteIndex !== undefined) {
      windowRef.current?.querySelector(`[data-setup-note-id="${CSS.escape(linkedNoteId)}"]`)?.scrollIntoView({ block: "nearest" });
    }
  }, [windowRef, initialNoteIndex, linkedNoteId, minimized]);
  const specs = profile.specs.length > 0
    ? profile.specs
    : [
        { label: "STATUS", value: record.status },
        { label: "UPDATED", value: formatReadableDate(recordLastUpdated(record)) },
        { label: "PROGRESS", value: `${record.progress}%` }
      ];

  return (
    <article
      ref={windowRef}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      hidden={minimized}
      inert={minimized}
      className={`${maximized ? "record-window is-maximized" : "record-window"}${accessPending ? " is-access-pending" : accessComplete ? " is-access-complete" : ""}${editor ? " is-editing-setup" : ""} is-setup-record is-setup-record--${group}`}
      data-state={recordStateKey(record.status)}
      aria-label={`${record.title} setup terminal`}
      onKeyDown={(event) => {
        if (editor && !minimized) handleEditorEscape(event, sideOpen, onToggleSide);
        if (!minimized && !escapeBlocked && !expandedImage && !editor && !editorBusy) handleRecordEscape(event, () => sideOpen ? onToggleSide?.() : onClose());
      }}
    >
      <RecordAccessSurface />
      {shareable ? <RecordLinkFeedback unavailable={Boolean(linkedNoteId && initialNoteIndex === undefined)} /> : null}
      <div className="setup-window-shell">
        <section className={`setup-console setup-console--${group}`} aria-label={`${record.title} setup profile`}>
          <SetupPrompt
            command={profile.command}
            editing={Boolean(editor)}
            busy={editorBusy}
            maximized={maximized}
            record={record}
            shareable={shareable}
            onClose={onClose}
            onEdit={onEdit}
            onMaximize={onMaximize}
            onMinimize={onMinimize}
            sideOpen={sideOpen}
            onToggleSide={onToggleSide}
          />

          {editor ?? (group === "tools" ? (
            <SetupToolBody headerImage={headerImage} profile={profile} record={record} specs={specs} />
          ) : group === "peripherals" ? (
            <SetupPeripheralBody headerImage={headerImage} record={record} onExpandImage={setExpandedImage} />
          ) : group === "notes" ? (
            <SetupNoteBody notes={notes} record={record} shareable={shareable} handheld={handheld} />
          ) : (
            <SetupSystemBody headerImage={headerImage} profile={profile} record={record} specs={specs} />
          ))}
        </section>

        {!editor && group !== "notes" && notes.length > 0 ? <SetupNotesTerminal notes={notes} record={record} shareable={shareable} handheld={handheld} /> : null}
      </div>
      {expandedImage ? (
        <ImageLightbox image={expandedImage} label="Close expanded setup image" onClose={() => setExpandedImage(null)} />
      ) : null}
    </article>
  );
}

function RecordAccessSurface() {
  return (
    <div className="record-access-surface" aria-hidden="true">
      <div className="record-access-identity">
        <small>ARCHIVE LINK // 01</small>
        <strong>{renderCipherLetters("ACCESSING")}</strong>
        <span className="record-access-meter"><i /></span>
        <small className="record-access-state">INDEXING RECORD</small>
      </div>
      <div className="record-access-frame" aria-hidden="true">
        <i className="record-access-rule record-access-rule--top" />
        <i className="record-access-rule record-access-rule--right" />
        <i className="record-access-rule record-access-rule--bottom" />
        <i className="record-access-rule record-access-rule--left" />
        <span className="record-access-corners">
          <i /><i /><i /><i />
        </span>
        <span className="record-access-traces">
          <i /><i /><i /><i />
        </span>
        <span className="record-access-ticks">
          <i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i />
        </span>
      </div>
      <i className="record-access-scan" />
    </div>
  );
}

function SetupPrompt({
  busy,
  command,
  editing = false,
  maximized,
  onClose,
  onEdit,
  onMaximize,
  onMinimize,
  onToggleSide,
  record,
  shareable,
  sideOpen
}: {
  busy?: boolean;
  command: string;
  editing?: boolean;
  maximized: boolean;
  record: RecordEntry;
  shareable?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onMaximize: () => void;
  onMinimize: () => void;
  sideOpen?: boolean;
  onToggleSide?: () => void;
}) {
  return (
    <div className="setup-console-prompt">
      <button className="pocket-record-back" type="button" disabled={busy} onClick={editing ? onEdit : onClose}><ArrowLeft size={16} aria-hidden="true" />Back</button>
      <div className="setup-prompt-command">
        <span>eightmouse@gestalt</span>
        <i>:</i>
        <span>{setupPathFor(record)}</span>
        <i>$</i>
        <strong>{command}</strong>
      </div>
      <div className="setup-prompt-actions">
        {onToggleSide ? <SideWindowButton open={Boolean(sideOpen)} onToggle={onToggleSide} /> : null}
        {shareable ? <RecordLinkButton id={record.id} /> : null}
        {onEdit ? <button className="window-edit-action" type="button" disabled={busy} onClick={onEdit} aria-pressed={editing} aria-label={editing ? "Read saved record" : "Edit this record locally"} title={editing ? "Read saved record" : "Edit locally"}><Settings size={15} aria-hidden="true" /></button> : null}
        <div className="window-actions setup-window-actions">
          <button type="button" data-window-action="minimize" disabled={busy} onClick={onMinimize} aria-label="Minimize setup terminal">
            <Minimize2 size={14} />
          </button>
          <button type="button" data-window-action="maximize" onClick={onMaximize} aria-label={maximized ? "Restore setup terminal" : "Maximize setup terminal"}>
            <Maximize2 size={14} />
          </button>
          <button type="button" data-window-action="close" disabled={busy} onClick={onClose} aria-label="Close setup terminal">
            <X size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}

function SetupSystemBody({
  headerImage,
  profile,
  record,
  specs
}: {
  headerImage: string;
  profile: { category: string };
  record: RecordEntry;
  specs: Array<{ label: string; value: string }>;
}) {
  return (
    <div className="setup-console-body setup-console-body--system">
      <div className={headerImage ? "setup-terminal-avatar has-image" : "setup-terminal-avatar"} aria-hidden="true">
        {headerImage ? <img src={headerImage} alt="" decoding="async" loading="lazy" /> : null}
        <span />
        <span />
        <span />
        <span />
      </div>

      <SetupFetchDetails command="profile.loaded / public-safe" profile={profile} record={record} specs={specs} />
    </div>
  );
}

function SetupToolBody({
  headerImage,
  profile,
  record,
  specs
}: {
  headerImage: string;
  profile: { category: string };
  record: RecordEntry;
  specs: Array<{ label: string; value: string }>;
}) {
  return (
    <div className="setup-console-body setup-console-body--tool">
      <div className={headerImage ? "setup-shortcut-preview has-image" : "setup-shortcut-preview"} aria-hidden="true">
        {headerImage ? <img src={headerImage} alt="" decoding="async" loading="lazy" /> : null}
        <span />
      </div>

      <SetupFetchDetails command="shortcut.loaded / local-use" profile={profile} record={record} specs={specs} />
    </div>
  );
}

function SetupPeripheralBody({
  headerImage,
  onExpandImage,
  record
}: {
  headerImage: string;
  onExpandImage: (image: { alt: string; src: string }) => void;
  record: RecordEntry;
}) {
  const description = cleanDisplaySummary(record.summary);

  return (
    <div className="setup-console-body setup-console-body--peripheral">
      <button
        className={headerImage ? "setup-inspection-photo has-image" : "setup-inspection-photo"}
        disabled={!headerImage}
        type="button"
        onClick={() => headerImage && onExpandImage({ alt: record.title, src: headerImage })}
      >
        {headerImage ? <img src={headerImage} alt="" decoding="async" loading="lazy" /> : null}
        <span>{headerImage ? "inspect photo" : "no capture"}</span>
      </button>
      <div className="setup-peripheral-copy">
        <h2>{record.title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
    </div>
  );
}

type SetupNoteProps = { notes: ArchiveNote[]; record: RecordEntry; shareable?: boolean; handheld?: boolean };

function SetupNoteBody({ notes, record, shareable, handheld }: SetupNoteProps) {
  const noteFiles = notes.length > 0 ? notes : [{ title: record.title, body: record.body }];

  return (
    <div className="setup-note-file-shell">
      <div className="setup-note-file-icon" aria-hidden="true">
        <span />
      </div>
      <div className="setup-note-file-copy">
        <p className="setup-command">&gt; note.opened / public-safe</p>
        <h2>{record.title}</h2>
        {record.summary ? <p className="setup-motd">{record.summary}</p> : null}
      </div>
      <SetupNoteStack notes={noteFiles} recordId={shareable ? record.id : undefined} handheld={handheld} />
    </div>
  );
}

function SetupFetchDetails({
  command,
  profile,
  record,
  specs
}: {
  command: string;
  profile: { category: string };
  record: RecordEntry;
  specs: Array<{ label: string; value: string }>;
}) {
  const externalUrl = safeExternalUrl(record.meta.externalUrl);

  return (
    <div className="setup-fetch setup-fetch--terminal">
      <p className="setup-command">&gt; {command}</p>
      <h2>{record.title}</h2>
      {record.summary ? <p className="setup-motd">{record.summary}</p> : null}
      <dl>
        <div>
          <dt>TYPE</dt>
          <dd>{profile.category}</dd>
        </div>
        <div>
          <dt>STATE</dt>
          <dd>{record.status}</dd>
        </div>
        <div>
          <dt>UPDATED</dt>
          <dd>{formatReadableDate(recordLastUpdated(record))}</dd>
        </div>
        {externalUrl ? (
          <div>
            <dt>LINK</dt>
            <dd><a href={externalUrl} target="_blank" rel="noreferrer">open page</a></dd>
          </div>
        ) : null}
        {specs.map((spec, index) => (
          <div key={`${spec.label}-${index}`}>
            <dt>{spec.label}</dt>
            <dd>{spec.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function SetupNotesTerminal({ notes, record, shareable, handheld }: SetupNoteProps) {
  return (
    <section className="setup-console setup-notes-terminal" aria-label={`${record.title} setup notes`}>
      <div className="setup-console-prompt">
        <span>eightmouse@gestalt</span>
        <i>:</i>
        <span>{setupPathFor(record)}</span>
        <i>$</i>
        <strong>cat notes.log</strong>
      </div>
      <SetupNoteStack notes={notes} recordId={shareable ? record.id : undefined} handheld={handheld} />
    </section>
  );
}

function SetupNoteStack({ notes, recordId, handheld }: { notes: ArchiveNote[]; recordId?: string; handheld?: boolean }) {
  return <div className="setup-note-stack">
    {notes.map((note, index) => {
      const link = recordId && note.id ? <NoteLinkControl id={recordId} noteId={note.id} /> : null;
      return <article className="setup-note" data-setup-note-id={note.id} key={note.id ?? index}>
        <h3>// {note.title}</h3>
        {!handheld ? link : null}
        <RecordBody body={note.body} />
        {handheld ? link : null}
      </article>;
    })}
  </div>;
}

function setupRecordImage(record: RecordEntry): string {
  const iconImage = typeof record.meta.iconImage === "string" ? record.meta.iconImage : "";

  return iconImage || recordHeaderImage(record) || record.banner || "";
}

function safeExternalUrl(value: unknown): string {
  return typeof value === "string" && /^https?:\/\/[^\s]+$/i.test(value) ? value : "";
}

function cleanDisplaySummary(value: string): string {
  const summary = value.trim();

  return summary && summary.toLowerCase() !== "no summary recorded." ? summary : "";
}

function recordStateKey(status: string): string {
  return status.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown";
}
