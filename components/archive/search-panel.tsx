"use client";

import { Fragment, useLayoutEffect, type RefObject } from "react";
import { Settings } from "lucide-react";
import { renderCipherLetters } from "@/components/archive/headline-text";
import type { SearchResult } from "@/components/archive/types";
import type { RecordEntry } from "@/lib/types";
import archiveSearch from "@/public/archive-search.js";

type SearchPanelProps = {
  panelRef: RefObject<HTMLDivElement | null>;
  query: string;
  records?: RecordEntry[];
  results: SearchResult[];
  onOpenResult: (result: SearchResult, returnKey?: string) => void;
  onQueryChange: (query: string) => void;
  onClose: () => void;
};

// The command palette is a small terminal window: a title bar, a prompt line, results filed under
// headings (or Recent / Go to / System when empty), a cursor moved with the arrow keys and a status bar.
export function SearchPanel({ panelRef, query, records = [], results, onOpenResult, onQueryChange, onClose }: SearchPanelProps) {
  const open = (result: SearchResult) => onOpenResult(result, result.record ? archiveSearch.resultKey(result) : undefined);
  // Opening clears a copy still leaving; closing leaves one behind for the closing beat.
  useLayoutEffect(() => {
    archiveSearch.clearPaletteGhosts(document);
    const node = panelRef.current;
    return () => { archiveSearch.leavePalette(node); };
  }, [panelRef]);
  const blank = !query.trim();
  const groups = blank ? archiveSearch.home(records) : archiveSearch.group(results);
  const count = groups.reduce((total, group) => total + group.items.length, 0);
  const lit = (text: string) => archiveSearch.highlight(text, query).map((part, index) => part.hit ? <mark key={index}>{part.text}</mark> : <Fragment key={index}>{part.text}</Fragment>);
  return (
    <div className="search-panel command-panel" ref={panelRef} role="search">
      <div className="palette-bar">
        <label htmlFor="archive-search" className="cipher-on-open">~ {renderCipherLetters("COMMAND PALETTE")}</label>
        <div className="window-actions"><button type="button" data-window-action="close" data-palette-close aria-label="Close command palette" onClick={onClose}>close</button></div>
      </div>
      <div className="palette-prompt">
        <span className="palette-prompt-user" aria-hidden="true">eightmouse@gestalt:~$ find</span>
        <input
          autoComplete="off"
          autoFocus
          id="archive-search"
          onChange={(event) => {
            event.currentTarget.closest(".command-panel")?.querySelectorAll("[data-cursor]").forEach((row) => row.removeAttribute("data-cursor"));
            onQueryChange(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.metaKey || event.ctrlKey || event.altKey || event.nativeEvent.isComposing) return;
            const list = event.currentTarget.closest(".command-panel")?.querySelector(".search-suggestions");
            if (!list) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              if (archiveSearch.moveCursor(list, event.key === "ArrowDown" ? 1 : -1)) event.preventDefault();
            } else if (event.key === "Enter" && !event.defaultPrevented && !event.repeat) {
              const row = archiveSearch.cursorRow(list);
              if (!row) return;
              event.preventDefault();
              row.click();
            }
          }}
          placeholder="Find a record, note or command"
          type="search"
          value={query}
        />
      </div>
      <div className="search-suggestions">
        {groups.length > 0 ? groups.map((group) => (
          <Fragment key={group.id}>
            {group.label ? <p className="palette-group-label" data-palette-group={group.id}>{group.label}</p> : null}
            {group.items.map((result) => (
              <button
                data-state={searchResultStateKey(result)}
                data-search-result={result.record ? archiveSearch.resultKey(result) : undefined}
                key={`${group.id}:${result.kind === "record" ? result.record.id : result.id}`}
                type="button"
                aria-haspopup={result.kind === "command" && (result.action === "connections" || result.action === "behaviour") ? "dialog" : undefined}
                onClick={() => open(result)}
              >
                <span>
                  <strong>{result.kind === "record" ? lit(result.record.title) : result.kind === "note" ? lit(result.title) : result.title}</strong>
                  <small className={result.kind === "command" ? "cipher-description" : undefined}>
                    {result.kind === "command" ? renderCipherLetters(result.detail) : result.detail}
                  </small>
                </span>
                <i>{result.kind === "record" ? result.record.section.toUpperCase() : result.kind === "note" ? "NOTE" : "CMD"}</i>
              </button>
            ))}
          </Fragment>
        )) : (
          <p className="search-empty">No matching records, notes or commands.</p>
        )}
      </div>
      <footer className="palette-status">
        <span>↑↓ move · ↵ open · esc close</span>
        <span data-palette-count>{blank ? "> commands · # notes" : `${count} ${count === 1 ? "match" : "matches"}`}</span>
        <button type="button" className="palette-settings-gear" aria-haspopup="dialog" aria-label="Settings" title="Settings"
          onClick={() => open({ kind: "command", id: "cmd-os-behaviour", title: "Settings", detail: "", action: "behaviour" })}>
          <Settings size={16} aria-hidden="true" />
        </button>
      </footer>
    </div>
  );
}

function searchResultStateKey(result: SearchResult): string | undefined {
  const status = result.record?.status;

  return status ? status.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown" : undefined;
}
