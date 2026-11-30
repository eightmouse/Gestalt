import { ArrowLeft, ArrowUpRight, ChevronRight, Search, Settings } from "lucide-react";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import relic from "@/public/relic.js";
import { steamBannerImage } from "@/public/steam-display.mjs";
import chromeClock from "@/public/chrome-clock.js";
import waymarks from "@/public/waymarks.js";
import { loadWeather, weatherReading } from "@/components/archive/dashboard";
import { shortDate, type ActivityEntry } from "@/components/archive/record-utils";
import pocket from "@/public/pocket-index.js";
import type { RecordEntry, RecordSection } from "@/lib/types";

export function PocketHeader({ searchOpen, onHome, onSearch, onSettings, localReview }: { searchOpen: boolean; onHome: () => void; onSearch: () => void; onSettings: () => void; localReview?: ReactNode }) {
  return <header className="pocket-header">
    <button className="pocket-brand" type="button" aria-label="Gestalt home" onClick={onHome}><strong>GESTALT</strong><small>HANDHELD FIELD MODE</small></button>
    <span className="relic-bar-clock" aria-hidden="true"><b data-relic-clock-time /><small data-relic-clock-date /></span>
    <div className="pocket-tools">
      <button type="button" data-search-toggle aria-expanded={searchOpen} onClick={onSearch}><Search size={16} aria-hidden="true" />Search</button>
      <button type="button" data-open-os-behaviour aria-haspopup="dialog" onClick={onSettings}><Settings size={16} aria-hidden="true" />Settings</button>
      {localReview}
    </div>
  </header>;
}

// The relic's home: the shared core dial, so the Studio and the public reader turn alike.
function RelicHome({ records, latest, onSection, onRead, onSearch, onSettings }: { records: RecordEntry[]; latest?: RecordEntry; onSection: (section: RecordSection) => void; onRead: (record: RecordEntry) => void; onSearch?: () => void; onSettings?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const markup = useMemo(() => relic.renderHome(pocket.directory, {
    readout: relic.readouts(records),
    latest: latest ? { id: latest.id, title: latest.title } : null,
    start: typeof window === "undefined" ? 0 : relic.savedIndex(pocket.directory.length) ?? 0,
    backdrop: relic.backdrops(records, ((record: RecordEntry) => (record.section === "games" ? steamBannerImage(record.banner) : null) || record.banner || (typeof record.meta.headerImage === "string" ? record.meta.headerImage : "")) as never)
    , instrument: relic.instruments(records, { pictureOf: ((record: RecordEntry) => (record.section === "games" ? steamBannerImage(record.banner) : null) || record.banner || (typeof record.meta.headerImage === "string" ? record.meta.headerImage : "")) as never })
    , preview: relic.previews(records, ((record: RecordEntry) => (record.section === "games" ? steamBannerImage(record.banner) : null) || record.banner || (typeof record.meta.headerImage === "string" ? record.meta.headerImage : "")) as never)
  }) + relic.renderConsole(relic.consoleNotes(records, pocket.directory)), [records, latest]);
  const handlers = useRef({ onSection, onRead, latest, records, onSearch, onSettings });
  handlers.current = { onSection, onRead, latest, records, onSearch, onSettings };
  useEffect(() => relic.bindConsole(host.current, {
    host: window,
    clock: chromeClock,
    weather: () => { const now = weatherReading(); return now.temp && now.temp !== "--" ? now : loadWeather(); },
    waymarks: () => waymarks.readCounts(window).then((counts) => counts?.total ?? null),
    onOpen: (id) => { const record = handlers.current.records.find((entry) => entry.id === id); if (record) handlers.current.onRead(record); },
    onSearch: () => handlers.current.onSearch?.(),
    onSettings: () => handlers.current.onSettings?.()
  }), [markup]);
  useEffect(() => relic.bindDial(host.current, {
    host: window,
    onEnter: (section) => handlers.current.onSection(section as RecordSection),
    onLatest: (id) => { const record = handlers.current.records.find((entry) => entry.id === id); if (record) handlers.current.onRead(record); }
  }), [markup]);
  return <div ref={host} className="relic-home-host" style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: markup }} />;
}

export function PocketIndex({ records, latest, dispatches, onSection, onRead, onBack, onSearch, onSettings }: {
  records?: RecordEntry[];
  onSearch?: () => void;
  onSettings?: () => void;
  latest?: RecordEntry;
  dispatches: ActivityEntry[];
  onSection: (section: RecordSection) => void;
  onRead: (record: RecordEntry, dispatch?: ActivityEntry) => void;
  onBack: () => void;
}) {
  const read = (button: HTMLButtonElement, record: RecordEntry, dispatch?: ActivityEntry) => {
    button.focus({ preventScroll: true });
    onRead(record, dispatch);
  };
  if (records) return <>
    <div className="pocket-context"><button type="button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Back to Index</button></div>
    <div className="pocket-index"><RelicHome records={records} latest={latest} onSection={onSection} onRead={(record) => onRead(record)} onSearch={onSearch} onSettings={onSettings} /></div>
  </>;
  return <>
    <div className="pocket-context"><button type="button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" />Back to Index</button></div>
    <div className="pocket-index">
      <div className="pocket-register"><div><small>// FIELD DIRECTORY</small><h1>Archive index</h1></div><span className="pocket-stamp" aria-hidden="true"><i /><i /><i /></span></div>
      <nav className="pocket-directory" aria-label="Archive sections">
        {pocket.directory.map(([id, number, label]) => <button type="button" key={id} data-pocket-section-link={id} onClick={() => onSection(id)}>
          <small aria-hidden="true">{number}</small><span className="nav-mark" data-icon={id} aria-hidden="true" /><strong>{label}</strong><ChevronRight size={16} aria-hidden="true" />
        </button>)}
      </nav>
      {latest || dispatches.length ? <section className="pocket-dispatches" aria-label="Recent dispatches">
        {latest ? <button className="pocket-dispatch" type="button" onClick={(event) => read(event.currentTarget, latest)}><span><small>LATEST FIELD NOTE</small><strong>{latest.title}</strong></span><ArrowUpRight size={16} aria-hidden="true" /></button> : null}
        {dispatches.length ? <div className="pocket-dispatch-list">
          <p>// RECENT DISPATCHES</p>
          {dispatches.map((dispatch) => <button className="pocket-dispatch-row" type="button" key={dispatch.id} onClick={(event) => read(event.currentTarget, dispatch.record, dispatch)}>
            <time dateTime={dispatch.date}>{shortDate(dispatch.date)}</time>
            <span><strong>{dispatch.noteTitle || dispatch.title}</strong>{dispatch.noteTitle && dispatch.noteTitle !== dispatch.title ? <small>{dispatch.title}</small> : null}</span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>)}
        </div> : null}
      </section> : null}
    </div>
  </>;
}

export function PocketBoot() {
  return <div className="pocket-boot-mount" dangerouslySetInnerHTML={{ __html: pocket.bootMarkup }} />;
}
