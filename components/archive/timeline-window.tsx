"use client";

import { useEffect, useRef, useState } from "react";
import type { RecordEntry } from "@/lib/types";
import { formatReadableDate } from "@/components/archive/record-utils";
import type { ContentKey, TimelineItem } from "@/components/archive/types";
import { foldTimelineDay, groupTimelineItems, timelineItemTitle, timelineSectionLabel, timelineSources } from "@/components/archive/timeline-utils";
import recordMotion from "@/public/record-motion.js";

type TimelineWindowProps = {
  items: TimelineItem[];
  behind?: boolean;
  onClose: () => void;
  onOpenRecord: (record: RecordEntry, content: ContentKey) => void;
};

export function TimelineWindow({ items, behind = false, onClose, onOpenRecord }: TimelineWindowProps) {
  const [source, setSource] = useState("all");
  const bodyRef = useRef<HTMLDivElement>(null);
  const windowRef = useRef<HTMLElement | null>(null);
  // Behind an entry it waits, inert; when the entry closes it takes focus back.
  useEffect(() => { if (!behind) recordMotion.focusWithin(windowRef.current); }, [behind]);
  const sources = timelineSources(items);
  const activeSource = source === "all" || sources.some((item) => item.id === source) ? source : "all";
  const groups = groupTimelineItems(items, activeSource);
  const visibleCount = groups.reduce((count, group) => count + group.items.length, 0);
  const total = groupTimelineItems(items, "all").reduce((count, group) => count + group.items.length, 0);
  const row = (item: TimelineItem) => (
    <li data-state={timelineStateKey(item.record.status)} data-kind={item.kind} key={item.id}>
      <button type="button" onClick={() => onOpenRecord(item.record, item.content)}>
        <i>{item.kind === "note" ? "NOTE" : "RECORD"}</i>
        <span>{timelineItemTitle(item)}</span>
        <small>{item.detail}</small>
      </button>
    </li>
  );

  return (
    <article
      ref={windowRef}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      className="timeline-window"
      data-behind={behind ? "" : undefined}
      inert={behind}
      aria-label="Archive timeline"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.nativeEvent.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="timeline-registration" aria-hidden="true"><i /><i /><i /></div>
      <header className="window-bar">
        <span>// TIMELINE RECONSTRUCTION</span>
        <div className="window-actions">
          <button type="button" data-window-action="close" aria-label="Close timeline" onClick={onClose}>
            close
          </button>
        </div>
      </header>
      <div className="timeline-toolbar">
        <div className="timeline-range">
          <span>RECENT SIGNALS</span>
          <strong>{items.length ? `${formatReadableDate(items[items.length - 1].date)} to ${formatReadableDate(items[0].date)}` : "No activity recorded"}</strong>
        </div>
        <div className="timeline-filters" role="group" aria-label="Source">
          {[{ id: "all", label: "All", count: total }, ...sources].map((item) => (
            <button type="button" key={item.id} aria-pressed={activeSource === item.id} aria-controls="timeline-results" onClick={() => {
              setSource(item.id);
              if (bodyRef.current) bodyRef.current.scrollTop = 0;
            }}>{item.label} <b>{item.count}</b></button>
          ))}
        </div>
      </div>
      <div className="timeline-body" ref={bodyRef}>
        <div id="timeline-results">
          <p className="timeline-scope" role="status">Showing {visibleCount} of {total} recent signals / Newest first</p>
          {groups.length ? groups.map((group) => (
            <section className="timeline-day" key={group.date} aria-label={formatReadableDate(group.date)}>
              <h2><time dateTime={group.date}>{formatReadableDate(group.date)}</time><span>{group.items.length} {group.items.length === 1 ? "SIGNAL" : "SIGNALS"}</span></h2>
              <ol className="timeline-list">
                {foldTimelineDay(group.items).map((entry) => entry.item ? row(entry.item) : (
                  <li className="timeline-fold" key={`fold-${entry.fold.section}`}>
                    <details>
                      <summary><i>+{entry.fold.items.length}</i><span>more in {timelineSectionLabel(entry.fold.section)}</span></summary>
                      <ol className="timeline-list">{entry.fold.items.map(row)}</ol>
                    </details>
                  </li>
                ))}
              </ol>
            </section>
          )) : <p className="timeline-empty">No signals in this view.</p>}
        </div>
      </div>
    </article>
  );
}

function timelineStateKey(status: string): string {
  return status.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown";
}
