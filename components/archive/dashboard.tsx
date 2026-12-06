"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import pocket from "@/public/pocket-index.js";
import osBehaviour from "@/public/os-behaviour.js";
import { FilePlus2 } from "lucide-react";
import type { RecordEntry, RecordSection } from "@/lib/types";
import { activityFreshness, cleanSummaryText, dashboardProjectRecords, noteEntries, recordDisplaySummary, shortDate } from "@/components/archive/record-utils";
import type { ActivityEntry } from "@/components/archive/record-utils";
import { currentGameCover, portraitCoverFallback, steamBannerImage, type CurrentGameDisplay } from "@/public/steam-display.mjs";
import { SeasonalAccent } from "@/components/archive/seasonal-accent";
import ambience from "@/public/ambience.js";
import type { SeasonalMode } from "@/public/seasonal.js";
import { MemoryState } from "@/components/archive/memory-state";
import type { MemoryStateMode } from "@/public/memory-state.js";

type DashboardProps = {
  now?: Date | null;
  seasonalMode?: SeasonalMode;
  memoryMode?: MemoryStateMode;
  activity: ActivityEntry[];
  currentGame?: RecordEntry;
  currentGameDisplay: CurrentGameDisplay | null;
  currentGameLoading?: boolean;
  latestLog?: RecordEntry;
  deskCount?: number;
  panelOpen: boolean;
  projectRecords: RecordEntry[];
  onOpenRecord: (record: RecordEntry, content?: "notes", noteIndex?: number) => void;
  onOpenNote: (record: RecordEntry, noteIndex: number) => void;
  onOpenSection: (section: RecordSection) => void;
  onOpenTimeline: () => void;
  onCreateCurrentGame?: () => void;
};

type DashboardPanelProps = {
  title: string;
  children: React.ReactNode;
  footerLabel?: string;
  className?: string;
  onFooter?: () => void;
};

type WeatherState = {
  label: string;
  temp: string;
  condition: string;
  meta: string;
  note: string;
  loading: boolean;
  trace?: number[];
};

type WeatherLocation = {
  label: string;
  latitude: number;
  longitude: number;
};

const MEMORY_STATE_ENABLED = true;

const defaultWeatherState: WeatherState = {
  label: "AUTO WEATHER",
  temp: "--",
  condition: "Awaiting signal",
  meta: "Approximate network signal",
  note: "No browser location prompt. Gestalt stores nothing.",
  loading: false
};

let cachedWeather = defaultWeatherState;
// The handheld console reads the last weather the Dashboard fetched.
export function weatherReading() { return cachedWeather; }
let weatherLoaded = false;

export function ArchiveDashboard({
  now = null,
  seasonalMode = "auto",
  memoryMode = "trace",
  activity,
  currentGame,
  currentGameDisplay,
  currentGameLoading = false,
  latestLog,
  deskCount,
  panelOpen,
  projectRecords,
  onOpenRecord,
  onOpenNote,
  onOpenSection,
  onOpenTimeline,
  onCreateCurrentGame
}: DashboardProps) {
  const activityRows = activity.map((item) => {
    const freshness = activityFreshness(item.date);

    return { freshness, item };
  });

  return (
    <div className={`dashboard-grid${panelOpen ? " is-muted" : ""}${MEMORY_STATE_ENABLED ? "" : " without-memory"}`}>
      <DashboardPanel
        title="PROJECTS"
        className="wide-panel active-projects-panel"
        footerLabel={`View all (${projectRecords.length})`}
        onFooter={() => onOpenSection("projects")}
      >
        {projectRecords.length > 0 ? (
          <RecordList records={dashboardProjectRecords(projectRecords)} onOpenRecord={onOpenRecord} />
        ) : (
          <p className="subtle">No projects filed yet.</p>
        )}
      </DashboardPanel>

      <DashboardPanel
        title="CURRENT GAME"
        className="current-game-panel"
        footerLabel={currentGame ? "Read note" : onCreateCurrentGame ? "Create game record" : undefined}
        onFooter={currentGame ? () => onOpenRecord(currentGame, "notes") : onCreateCurrentGame}
      >
        {currentGameDisplay ? <CurrentGame display={currentGameDisplay} record={currentGame} onCreate={onCreateCurrentGame} /> : <p className="subtle" role="status">{currentGameLoading ? "Reading Steam snapshot..." : "No session active."}</p>}
      </DashboardPanel>

      <DashboardPanel title="LOCAL WEATHER" className="weather-panel">
        <WeatherPanel />
      </DashboardPanel>

      {MEMORY_STATE_ENABLED ? (
        <DashboardPanel title="MEMORY STATE" className="memory-panel">
          <MemoryState mode={memoryMode} />
        </DashboardPanel>
      ) : null}

      <DashboardPanel title="LATEST LOG" className="latest-log-panel" footerLabel="Read log" onFooter={() => latestLog && onOpenNote(latestLog, 0)}>
        {latestLog ? (
          <div className="latest-log" data-state={dashboardRecordStateKey(latestLog.status)}>
            <i className="latest-log-signal" aria-hidden="true" />
            <span>{shortDate(latestLog.updated)}</span>
            <strong className="latest-log-title">{latestLog.title}</strong>
            <p>{recordDisplaySummary(latestLog)}</p>
            <LatestLogMeta record={latestLog} desk={deskCount ?? 0} />
          </div>
        ) : (
          <p className="subtle">No field notes stored.</p>
        )}
      </DashboardPanel>

      <DashboardPanel title="RECENT ACTIVITY" className="wide-panel activity-panel" footerLabel="View full timeline" onFooter={onOpenTimeline}>
        {activityRows.length > 0 ? (
          <ol className="activity-feed">
            {activityRows.map(({ freshness, item }) => (
              <li data-activity-age={freshness} data-state={dashboardRecordStateKey(item.record.status)} key={item.id}>
                <span>[{shortDate(item.date)}]</span>
                <button type="button" onClick={() => {
                  if (item.record.section !== "setup" && item.content === "notes" && item.noteIndex !== undefined) onOpenNote(item.record, item.noteIndex);
                  else onOpenRecord(item.record, item.content, item.noteIndex);
                }}>
                  <strong>{item.title}{item.more ? <b className="activity-more" title={`Also: ${(item.moreTitles ?? []).join(", ")}`}>+{item.more}</b> : null}</strong>
                  <small>{item.detail}</small>
                </button>
                <i className="activity-badge" aria-hidden="true">{freshness}</i>
              </li>
            ))}
          </ol>
        ) : (
          <p className="subtle">No activity filed yet.</p>
        )}
      </DashboardPanel>
      <SeasonalAccent now={now} mode={seasonalMode} />
    </div>
  );
}

function DashboardPanel({ title, children, footerLabel, className = "", onFooter }: DashboardPanelProps) {
  const isActionable = Boolean(footerLabel && onFooter);
  const module = osBehaviour.bootModules[title];

  return (
    <article className={`dashboard-panel ${className}`} data-boot-module={module?.id} style={module ? { "--boot-module-order": module.order } as CSSProperties : undefined}>
      <h2>
        {isActionable ? (
          <button className="panel-title-action" type="button" onClick={onFooter} aria-label={footerLabel} title={footerLabel}>
            {title}
          </button>
        ) : (
          title
        )}
      </h2>
      <div>{children}</div>
    </article>
  );
}

function CurrentGame({ display, record, onCreate }: { display: CurrentGameDisplay; record?: RecordEntry; onCreate?: () => void }) {
  const picked = currentGameCover(record, display.coverAppId) || "/images/archive-backdrop.webp";
  // A landscape picture in this portrait slot swaps to Steam's portrait cover for the same game.
  const [portrait, setPortrait] = useState<{ from: string; to: string } | null>(null);
  const image = portrait?.from === picked ? portrait.to : picked;
  const fallback = portraitCoverFallback(record, display.coverAppId, picked);
  const summary = cleanSummaryText(record?.summary);
  const hint = display.changedAt ? `Steam snapshot changed ${display.changedAt.slice(0, 10).split("-").reverse().join(" / ")}. Not live presence.` : undefined;
  return (
    <div className="current-game" data-state={dashboardRecordStateKey(display.status)} title={hint}>
      <div className={steamBannerImage(image) ? "game-cover is-steam-artwork" : "game-cover"}>
        <img key={image} src={image} alt="" decoding="async" fetchPriority="low" referrerPolicy="no-referrer" onLoad={(event) => {
          const { naturalWidth, naturalHeight } = event.currentTarget;
          if (fallback && image === picked && naturalWidth > naturalHeight) setPortrait({ from: picked, to: fallback });
        }} onError={(event) => {
          if (!event.currentTarget.dataset.coverFallback) {
            event.currentTarget.dataset.coverFallback = "true";
            event.currentTarget.src = "/images/archive-backdrop.webp";
          }
        }} />
        <img className="screen-bloom" src={image} alt="" aria-hidden="true" decoding="async" referrerPolicy="no-referrer" />
      </div>
      <div>
        <strong>{display.title}</strong>
        {summary ? <span className="current-game-summary" title={summary}>{summary}</span> : null}
        <CurrentGamePlate display={display} record={record} />
        {onCreate ? <button className="current-game-create" type="button" onClick={onCreate}><FilePlus2 size={14} aria-hidden="true" />Create game record</button> : null}
      </div>
    </div>
  );
}

// The figures Steam knows, the achievement bar, and the record's latest note: nothing invented.
function CurrentGamePlate({ display, record }: { display: CurrentGameDisplay; record?: RecordEntry }) {
  const plate = pocket.gamePlate(display, record, record ? noteEntries(record.body) : []);
  if (!plate) return null;
  return <>
    {plate.figures.length ? <dl className="current-game-figures">{plate.figures.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null}
    {plate.share !== null ? <span className="current-game-bar" aria-hidden="true"><i style={{ "--share": `${plate.share}%` } as CSSProperties} /></span> : null}
    {plate.note ? <span className="current-game-note">Latest note · {plate.note.title}{plate.note.date ? ` · ${plate.note.date.replace(/ \/ \d{4}$/, "").replace(/ /g, "")}` : ""}</span> : null}
  </>;
}

// Latest Log's foot: how long it takes to read, and how many papers are on the desk.
function LatestLogMeta({ record, desk }: { record: RecordEntry; desk: number }) {
  const minutes = pocket.readingMinutes(record.body);
  const parts = [minutes ? `${minutes} min read` : "", desk ? `${desk} ${desk === 1 ? "paper" : "papers"} on the desk` : ""].filter(Boolean);
  return parts.length ? <small className="latest-log-meta">{parts.join(" · ")}</small> : null;
}

function RecordList({ records, onOpenRecord }: { records: RecordEntry[]; onOpenRecord: (record: RecordEntry) => void }) {
  return (
    <div className="record-list">
      {records.map((record) => (
        <button data-state={dashboardRecordStateKey(record.status)} key={record.id} type="button" onClick={() => onOpenRecord(record)}>
          <span>
            <strong>{record.title}</strong>
            <small>{[record.status, pocket.projectLine(record, noteEntries(record.body))].filter(Boolean).join(" · ")}</small>
          </span>
          <i>{record.progress}%</i>
        </button>
      ))}
    </div>
  );
}

function dashboardRecordStateKey(status: string): string {
  return status.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "unknown";
}

// The weather fetch, shared by the Dashboard panel and the handheld console.
const weatherListeners = new Set<(next: WeatherState) => void>();
export async function loadWeather(): Promise<WeatherState> {
  if (cachedWeather.loading) {
    return cachedWeather;
  }

  const updateWeather = (next: WeatherState) => {
    cachedWeather = next;
    weatherListeners.forEach((listener) => listener(next));
  };

  if (typeof fetch !== "function") {
    updateWeather({
      ...cachedWeather,
      condition: "Signal unavailable",
      meta: "This browser cannot read weather",
      note: "Weather remains client-side; no location is stored.",
      loading: false
    });
    weatherLoaded = true;
    return cachedWeather;
  }

  updateWeather({
    ...cachedWeather,
    loading: true,
    condition: "Reading signal",
    meta: "Resolving approximate sky",
    note: "No browser permission dialog is required."
  });

  try {
    const location = await resolveWeatherLocation();
    const latitude = location.latitude.toFixed(3);
    const longitude = location.longitude.toFixed(3);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&hourly=temperature_2m&forecast_hours=12&daily=sunrise,sunset&forecast_days=1&timezone=auto`;
    const response = await fetch(url);
    const data = await response.json();
    const current = data.current ?? {};

    updateWeather({
      label: "AUTO WEATHER",
      temp: Number.isFinite(current.temperature_2m) ? `${Math.round(current.temperature_2m)}C` : "--",
      condition: weatherCodeLabel(Number(current.weather_code)),
      meta: `Humidity ${current.relative_humidity_2m ?? "--"}% / Wind ${current.wind_speed_10m ?? "--"} kmh`,
      note: `${location.label}, approximate: found from your connection by ipapi.co. Gestalt keeps nothing.`,
      loading: false,
      trace: Array.isArray(data.hourly?.temperature_2m) ? data.hourly.temperature_2m : []
    });
    // The living desk reads the same sky.
    ambience.feed({ code: Number(current.weather_code), tempC: current.temperature_2m, wind: current.wind_speed_10m, sunrise: data.daily?.sunrise?.[0], sunset: data.daily?.sunset?.[0] });
    ambience.mount(document, { date: new Date(), mode: ambience.readMode() });
    weatherLoaded = true;
  } catch {
    updateWeather({
      label: "AUTO WEATHER",
      temp: "--",
      condition: "Signal interrupted",
      meta: "Weather endpoints did not respond",
      note: "Try again later; the archive remains offline-safe.",
      loading: false
    });
    weatherLoaded = true;
  }
  return cachedWeather;
}

function WeatherPanel() {
  const mountedRef = useRef(false);
  const [weather, setWeather] = useState<WeatherState>(cachedWeather);

  const requestWeather = () => loadWeather();

  useEffect(() => {
    mountedRef.current = true;
    setWeather(cachedWeather);
    const listener = (next: WeatherState) => { if (mountedRef.current) setWeather(next); };
    weatherListeners.add(listener);

    if (!pocket.isHandheld() && !weatherLoaded && !cachedWeather.loading) {
      void requestWeather();
    }

    return () => {
      mountedRef.current = false;
      weatherListeners.delete(listener);
    };
  }, []);

  return (
    <div className="weather-readout">
      <div className="weather-primary">
        <span className="weather-temp" data-temp={weather.temp}>{weather.temp}</span>
        <WeatherTrace values={weather.trace} />
        <button
          aria-label={weather.loading ? "Reading sky signal" : "Refresh sky"}
          className={weather.loading ? "weather-action is-loading" : "weather-action"}
          disabled={weather.loading}
          onClick={requestWeather}
          title={weather.loading ? "Reading sky signal" : "Refresh sky"}
          type="button"
        >
          <svg aria-hidden="true" className="weather-action-icon" fill="none" focusable="false" stroke="currentColor" strokeLinecap="square" strokeLinejoin="miter" strokeWidth="1.75" viewBox="0 0 36 36">
            <path className="weather-action-frame" d="M18 8.5 27.5 18 18 27.5 8.5 18Z" />
            <path className="weather-action-core" d="M18 13.5 22.5 18 18 22.5 13.5 18Z" />
            <path className="weather-action-signal" d="M26.5 10H30v3.5M9.5 26H6v-3.5M27 23l3 3M9 13l-3-3" />
          </svg>
        </button>
        <span className="weather-condition">{weather.condition}</span>
      </div>
      <div className="weather-meta">
        <span>{weather.label}</span>
        <span>{weather.meta}</span>
      </div>
      <p className="weather-note">{weather.note}</p>
    </div>
  );
}

function WeatherTrace({ values }: { values?: number[] }) {
  const trace = pocket.weatherTrace(values);
  if (!trace) return <span className="weather-trace" aria-hidden="true" />;
  return <span className="weather-trace" role="img" aria-label={`Next ${trace.hours} hours: low ${trace.low}C, high ${trace.high}C`}>
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <polyline points={trace.points} vectorEffect="non-scaling-stroke" />
      <circle cx={trace.now[0]} cy={trace.now[1]} r="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
    <small><span>{trace.hours}H</span>{trace.low}&ndash;{trace.high}C</small>
  </span>;
}

async function resolveWeatherLocation(): Promise<WeatherLocation> {
  const fallback: WeatherLocation = {
    label: "Shanghai, CN",
    latitude: 31.2304,
    longitude: 121.4737
  };

  try {
    const response = await fetch("https://ipapi.co/json/");
    const data = await response.json();
    const latitude = Number(data.latitude);
    const longitude = Number(data.longitude);

    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      return fallback;
    }

    return {
      label: [data.city, data.country_code].filter(Boolean).join(", ") || "network location",
      latitude,
      longitude
    };
  } catch {
    return fallback;
  }
}

function weatherCodeLabel(code: number): string {
  if ([0].includes(code)) return "Clear";
  if ([1, 2].includes(code)) return "Partly cloudy";
  if ([3].includes(code)) return "Clouded";
  if ([45, 48].includes(code)) return "Fog";
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return "Rain signal";
  if ([71, 73, 75, 85, 86].includes(code)) return "Snow signal";
  if ([95, 96, 99].includes(code)) return "Storm signal";
  return "Unclassified";
}
