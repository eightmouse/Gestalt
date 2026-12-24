"use client";

import { AnimatePresence, motion } from "framer-motion";
import dynamic from "next/dynamic";
import {
  Square,
} from "lucide-react";
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { create } from "zustand";
import { BootScreen } from "@/components/archive/boot-screen";
import { scheduleBootCompletion } from "@/lib/boot";
import { ArchiveDashboard } from "@/components/archive/dashboard";
import { renderCipherLetters } from "@/components/archive/headline-text";
import { PocketBoot, PocketHeader, PocketIndex } from "@/components/archive/pocket-index";
import pocket, { type PocketBootMode } from "@/public/pocket-index.js";
import { RecordWindow } from "@/components/archive/record-window";
import { SideWindow, type SideView } from "@/components/archive/side-window";
import {
  getArchiveMetrics,
  noteEntries,
  recentActivity,
} from "@/components/archive/record-utils";
import { SectionPage, sectionRegistryLabels } from "@/components/archive/section-page";
import { setupGroupFor, setupNarrativeNotes, type SetupGroupId } from "@/components/archive/setup-utils";
import { compareLogWritingOrder, partitionFieldLogs } from "@/lib/log-archive";
import { SearchPanel } from "@/components/archive/search-panel";
import { getSearchResults, getTimelineItems } from "@/components/archive/search-utils";
import { ArchiveNavigationMenu, sections, Sidebar } from "@/components/archive/sidebar";
import { TimelineWindow } from "@/components/archive/timeline-window";
import { RoadmapWindow } from "@/components/archive/roadmap-window";
import { OsBehaviourWindow } from "@/components/archive/os-behaviour-window";
import { WorkspaceToolWindow } from "@/components/archive/workspace-tool-window";
import workspaceTools from "@/public/workspace-tools.js";
import recordMotion from "@/public/record-motion.js";
import recordLinks from "@/public/record-links.js";
import noteInline from "@/public/note-inline.js";
import memoryState, { type MemoryStateMode } from "@/public/memory-state.js";
import ambientMotion from "@/public/ambient-motion.js";
import behaviour, { type StartupMode, type PreferenceKey } from "@/public/os-behaviour.js";
import tour from "@/public/first-tour.js";
import chromeClock from "@/public/chrome-clock.js";
import waymarks from "@/public/waymarks.js";
import sectionMotion, { type SectionTransition } from "@/public/section-motion.js";
import archiveSearch from "@/public/archive-search.js";
import appearance, { type AppearanceMode } from "@/public/appearance.js";
import type { ContentKey, SearchResult } from "@/components/archive/types";
import type { RecordEntry, RecordSection } from "@/lib/types";
import { createSteamSnapshotLoader, loadSteamSnapshot, resolveCurrentGame, steamRecordSeed, type SteamRecordSeed, type SteamSnapshot } from "@/public/steam-display.mjs";
import { normalizeEntryAccessMode, readEntryAccessMode, saveEntryAccessMode, shouldPlayEntryAccess, type EntryAccessMode } from "@/lib/entry-access";
import { inlineNoteIndex, newInlineRecord, supportsInlineEditing, type InlineNoteFile, type InlineSection } from "@/lib/inline-editing";
import seasonal, { type SeasonalMode } from "@/public/seasonal.js";
import ambience, { type LivingDeskMode } from "@/public/ambience.js";
import sound, { type SoundMode } from "@/public/sound.js";
import desktopNavigation, { type DesktopNavigationMode } from "@/public/desktop-navigation.js";
import { DesktopNavigationChrome, DesktopTerminalRestore, SystemTipsButton, useDesktopNavigation } from "@/components/archive/desktop-navigation";

const LocalStudioEditor = dynamic(
  () => import("@/components/studio-client").then((module) => module.StudioClient),
  { ssr: false, loading: () => <p role="status">Opening local editor...</p> }
);
const LocalReviewButton = dynamic(() => import("@/components/studio/local-change-review").then((module) => module.LocalReviewButton), { ssr: false });
const LocalChangeReview = dynamic(() => import("@/components/studio/local-change-review").then((module) => module.LocalChangeReview), { ssr: false });

const loadLocalSteamPreview = createSteamSnapshotLoader((url, options) => fetch(url, { ...options, method: "POST", credentials: "same-origin" }));

type ArchiveState = {
  selectedId: string;
  activeSection: RecordSection;
  setSelectedId: (id: string) => void;
  setActiveSection: (section: RecordSection) => void;
};

const useArchiveStore = create<ArchiveState>((set) => ({
  selectedId: "dashboard",
  activeSection: "system",
  setSelectedId: (id) => set({ selectedId: id }),
  setActiveSection: (section) => set({ activeSection: section })
}));

const latinSayings = [
  { latin: "Festina lente.", english: "Make haste slowly.", meaning: "Move with urgency, but keep enough control to avoid careless mistakes." },
  { latin: "Per aspera ad astra.", english: "Through hardship to the stars.", meaning: "Difficult work can still point somewhere luminous." },
  { latin: "Nulla dies sine linea.", english: "No day without a line.", meaning: "A small daily mark still counts as progress." },
  { latin: "Ars longa, vita brevis.", english: "Art is long, life is brief.", meaning: "The work outlives the short window we get to shape it." },
  { latin: "Respice finem.", english: "Consider the end.", meaning: "Keep the final shape in mind before making the next move." },
  { latin: "Non ducor, duco.", english: "I am not led; I lead.", meaning: "A reminder to steer the archive instead of letting noise steer it." },
  { latin: "Acta non verba.", english: "Deeds, not words.", meaning: "Let the record show what actually changed." }
];

const projectStatusOrder = ["active", "in progress", "planning", "blocked", "paused", "on hold", "completed", "filed", "archived"];

function projectStatusRank(status: string): number {
  const rank = projectStatusOrder.indexOf(status.toLowerCase());
  return rank === -1 ? projectStatusOrder.length : rank;
}

type ArchiveOSProps = {
  records: RecordEntry[];
};

type LocalMemoryState = "checking" | "prompt" | "granted" | "session";

const localMemoryKey = "gestalt.local-memory";
const publicReader = process.env.NODE_ENV !== "development";

function subscribeHandheld(onChange: () => void) {
  const media = window.matchMedia("(max-width: 760px)");
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function ArchiveOS({ records }: ArchiveOSProps) {
  const handheld = useSyncExternalStore(subscribeHandheld, () => pocket.isHandheld(), () => false);
  const { selectedId, activeSection, setSelectedId, setActiveSection } = useArchiveStore();
  // The refresh sweep is prepared just before the section changes and played once the new one is drawn.
  const pendingSweep = useRef<(() => (() => void) | void) | null>(null);
  useLayoutEffect(() => { const play = pendingSweep.current; pendingSweep.current = null; play?.(); }, [activeSection]);
  const [archiveRecords, setArchiveRecords] = useState(records);
  const [steamSnapshot, setSteamSnapshot] = useState<SteamSnapshot | null>(null);
  const [steamReady, setSteamReady] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [recordLinkMissing, setRecordLinkMissing] = useState(false);
  const [linkedNoteId, setLinkedNoteId] = useState<string>();
  const [dashboardNoteReader, setDashboardNoteReader] = useState(false);
  const [recordAccessPending, setRecordAccessPending] = useState(false);
  const [recordAccessComplete, setRecordAccessComplete] = useState(false);
  const [panelMinimized, setPanelMinimized] = useState(false);
  const [panelMaximized, setPanelMaximized] = useState(false);
  const [initialContent, setInitialContent] = useState<ContentKey>("overview");
  const [initialNoteIndex, setInitialNoteIndex] = useState<number>();
  const [now, setNow] = useState<Date | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [timelineOpen, setTimelineOpen] = useState(false);
  // An entry opened from the Timeline hides it (still mounted: filter, scroll and folds kept) until it closes.
  const [timelineBehind, setTimelineBehind] = useState(false);
  useEffect(() => {
    if (panelOpen || !timelineBehind) return;
    setTimelineOpen(true);
    setTimelineBehind(false);
  }, [panelOpen, timelineBehind]);
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const [osBehaviourOpen, setOsBehaviourOpen] = useState(false);
  const [webSearchOpen, setWebSearchOpen] = useState(false);
  const [connectionsOpen, setConnectionsOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [headlineAnimating, setHeadlineAnimating] = useState(true);
  const [localMemory, setLocalMemory] = useState<LocalMemoryState>("checking");
  const [bootComplete, setBootComplete] = useState(false);
  const [studioSteamGame, setStudioSteamGame] = useState<SteamRecordSeed | undefined>();
  const [inlineRecordId, setInlineRecordId] = useState<string | null>(null);
  const [inlineNoteFile, setInlineNoteFile] = useState<InlineNoteFile | null>(null);
  const [inlineBusy, setInlineBusy] = useState(false);
  const [inlineDraftWindow, setInlineDraftWindow] = useState<RecordEntry | null>(null);
  // The side window beside the open entry. It belongs to that entry: it goes when the entry does.
  const [side, setSide] = useState<SideView | null>(null);
  const sideOpen = Boolean(side);
  const [readingNote, setReadingNote] = useState(-1);
  useEffect(() => { if (!panelOpen && !panelMinimized) setSide(null); }, [panelOpen, panelMinimized]);
  const toggleSide = () => {
    if (sideOpen) recordMotion.leaveSideWindow(shellRef.current?.querySelector<HTMLElement>(".side-window:not([data-closing])"));
    setSide(sideOpen ? null : { view: "picker" });
  };
  // Read more on a game: the whole recommendation, in place of whatever the side window was on.
  const recommendationOpen = side?.view === "recommendation" && side.id === selectedId;
  const toggleRecommendation = () => {
    if (recommendationOpen) toggleSide();
    else if (selectedId) setSide({ view: "recommendation", id: selectedId });
  };
  const webSearchState = useRef({ ready: false, busy: true });
  const webSearchAvailable = !panelOpen && !timelineOpen && !roadmapOpen && !osBehaviourOpen && !webSearchOpen && !connectionsOpen && !(inlineRecordId && panelOpen);
  webSearchState.current = { ready: bootComplete && (localMemory === "granted" || localMemory === "session"), busy: !webSearchAvailable || searchOpen || navOpen };
  const searchRef = useRef<HTMLDivElement | null>(null);
  const holoClockRef = useRef<HTMLDivElement | null>(null);
  // The seconds sweep follows the clock (set from the time, only when it drifts).
  // Images in notes fade in once they have arrived.
  useEffect(() => { recordMotion.watchImageArrivals(document); }, []);
  useEffect(() => { if (now) chromeClock.syncSweep(holoClockRef.current, now); }, [now]);
  const recordAccessTimerRef = useRef<number | null>(null);
  const recordMotionRef = useRef<ReturnType<typeof recordMotion.createController> | null>(null);
  const recordAccessPlayedRef = useRef(false);
  const [entryAccessMode, setEntryAccessMode] = useState<EntryAccessMode>("first");
  const [seasonalMode, setSeasonalMode] = useState<SeasonalMode>("auto");
  // The season (December's lamps, frost, snow and countdown) follows the clock, the section and the setting.
  useEffect(() => { seasonal.mount(document, now ?? new Date(), seasonalMode); }, [now, seasonalMode, activeSection, selectedId]);
  // The living desk: the visitor's sky and light, on the same clock; droplets on the plates while it rains.
  const [livingMode, setLivingMode] = useState<LivingDeskMode>("live");
  const [soundMode, setSoundMode] = useState<SoundMode>("off");
  // The launcher blips as it comes up (only when sound is on).
  const paletteWasOpen = useRef(false);
  useEffect(() => { if (searchOpen && !paletteWasOpen.current) sound.play("blip"); paletteWasOpen.current = searchOpen; }, [searchOpen]);
  useEffect(() => { ambience.mount(document, { date: now ?? new Date(), mode: livingMode }); }, [now, livingMode]);
  useEffect(() => ambience.startDroplets(document), []);
  const [sectionTransition, setSectionTransition] = useState<SectionTransition>("slide");
  const [cursorMode, setCursorMode] = useState<"gestalt" | "system">("gestalt");
  const [paletteMode, setPaletteMode] = useState<"cold" | "classic">("cold");
  const [desktopNavigationMode, setDesktopNavigationMode] = useState<DesktopNavigationMode>("terminal");
  const [startupMode, setStartupMode] = useState<StartupMode>("full");
  const [pocketBootMode, setPocketBootMode] = useState<PocketBootMode>("once");
  const [appearanceMode, setAppearanceMode] = useState<AppearanceMode>("auto");
  const [memoryMode, setMemoryMode] = useState<MemoryStateMode>("trace");
  const shellRef = useRef<HTMLElement | null>(null);
  const entryAccessModeRef = useRef<EntryAccessMode>("first");
  const recordSearchReturn = useRef<{ query: string; key?: string } | null>(null);
  const searchReturnFocus = useRef<string | undefined>(undefined);
  const previousPocketSection = useRef(activeSection);

  useEffect(() => {
    const previous = previousPocketSection.current;
    previousPocketSection.current = activeSection;
    if (!handheld || previous === activeSection) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    const target = activeSection === "system" ? `[data-pocket-section-link="${previous}"]` : ".pocket-context button";
    shellRef.current?.querySelector<HTMLElement>(target)?.focus({ preventScroll: true });
  }, [activeSection, handheld]);

  useEffect(() => { ambientMotion.initialize(); }, []);
  useEffect(() => { behaviour.trackKeyboardFocus(document); }, []);

  const changeEntryAccessMode = (value: EntryAccessMode) => {
    const mode = normalizeEntryAccessMode(value);
    if (mode === entryAccessModeRef.current) return;
    entryAccessModeRef.current = mode;
    setEntryAccessMode(mode);
    if (localMemory === "granted") saveEntryAccessMode(mode);
    stopRecordAccess();
    setRecordAccessComplete(true);
  };

  const stopRecordAccess = () => {
    if (recordAccessTimerRef.current !== null) {
      window.clearTimeout(recordAccessTimerRef.current);
      recordAccessTimerRef.current = null;
    }
    setRecordAccessPending(false);
    setRecordAccessComplete(false);
  };

  const startRecordAccess = (fieldPaper = false) => {
    stopRecordAccess();

    if (
      !shouldPlayEntryAccess(entryAccessModeRef.current, recordAccessPlayedRef.current,
        window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    ) {
      return;
    }

    recordAccessPlayedRef.current = true;
    setRecordAccessPending(true);
    setRecordAccessComplete(false);
    recordAccessTimerRef.current = window.setTimeout(() => {
      recordAccessTimerRef.current = null;
      setRecordAccessPending(false);
      setRecordAccessComplete(true);
    }, fieldPaper ? recordMotion.paperRevealMs : recordMotion.accessRevealMs);
  };

  useEffect(() => () => {
    if (recordAccessTimerRef.current !== null) {
      window.clearTimeout(recordAccessTimerRef.current);
    }
  }, []);

  useEffect(() => {
    const mode = readEntryAccessMode();
    setSeasonalMode(seasonal.readMode());
    setLivingMode(ambience.readMode());
    setSoundMode(sound.setMode(sound.readMode()));
    setDesktopNavigationMode(desktopNavigation.readMode());
    setStartupMode(behaviour.readStartupMode());
    setPocketBootMode(pocket.readBootMode());
    appearance.initialize(window);
    setAppearanceMode(appearance.getMode(document));
    setMemoryMode(memoryState.readMode());
    setSectionTransition(sectionMotion.readTransition());
    setCursorMode(behaviour.applyCursor(behaviour.readCursor(), document));
    setPaletteMode(behaviour.applyPalette(behaviour.readPalette(), document));
    entryAccessModeRef.current = mode;
    setEntryAccessMode(mode);
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => {
      if (motionQuery.matches) {
        stopRecordAccess();
        setRecordAccessComplete(true);
      }
    };
    motionQuery.addEventListener("change", onMotionChange);
    return () => motionQuery.removeEventListener("change", onMotionChange);
  }, []);

  useEffect(() => {
    if (!bootComplete || (localMemory !== "granted" && localMemory !== "session")) return;
    // Memory State's first lines are the boot itself, with the real time and record count.
    const instant = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    memoryState.record("workspace.boot", { mode: instant ? "instant" : startupMode, ms: Math.round(performance.now()), records: archiveRecords.length });
    memoryState.record("workspace.ready");
  }, [bootComplete, localMemory]);

  // The last visit is read before this one is saved, and only with local memory.
  const [lastSession, setLastSession] = useState<string | null>(null);
  const lastSessionSaved = useRef(false);
  useEffect(() => {
    if (localMemory === "granted" && !lastSessionSaved.current) setLastSession(behaviour.lastSessionLabel(behaviour.readLastSession()));
  }, [localMemory]);
  useEffect(() => {
    if (!bootComplete || localMemory !== "granted" || lastSessionSaved.current) return;
    lastSessionSaved.current = behaviour.saveLastSession();
  }, [bootComplete, localMemory]);

  const recordsBySection = useMemo(() => {
    return sections.reduce<Record<RecordSection, RecordEntry[]>>(
      (acc, section) => {
        acc[section.id] = archiveRecords.filter((record) => record.section === section.id);
        return acc;
      },
      {
        system: [],
        projects: [],
        games: [],
        broadcasts: [],
        logs: [],
        setup: [],
        archive: []
      }
    );
  }, [archiveRecords]);

  const filingDay = now?.toISOString().slice(0, 10);
  const fieldLogs = useMemo(() => partitionFieldLogs(recordsBySection.logs, filingDay ? new Date(filingDay) : undefined), [recordsBySection.logs, filingDay]);
  const archivePageRecords = useMemo(() => [...recordsBySection.archive, ...recordsBySection.logs], [recordsBySection]);

  const selectedRecord = archiveRecords.find((record) => record.id === selectedId) ?? inlineDraftWindow ?? archiveRecords[0];
  const recordWindowKey = inlineDraftWindow?.id ?? selectedRecord?.id;
  useEffect(() => () => recordMotionRef.current?.cancel(), [recordWindowKey]);
  useEffect(() => {
    if (panelMinimized && !panelOpen) shellRef.current?.querySelector<HTMLButtonElement>(".reopen-control")?.focus({ preventScroll: true });
  }, [panelMinimized, panelOpen]);
  const editingInline = Boolean(inlineRecordId && inlineRecordId === recordWindowKey);
  const unsavedInline = Boolean(inlineDraftWindow && selectedId === inlineDraftWindow.id);
  // The note already on screen in the entry, so the side window's picker can leave it out.
  const sideOpenNote = !sideOpen || !selectedRecord ? -1
    : selectedRecord.section === "logs" ? noteEntries(selectedRecord.body).length === 1 ? 0 : -1
    : editingInline ? initialContent === "notes" ? inlineNoteIndex(noteEntries(selectedRecord.body), inlineNoteFile) : -1 : readingNote;
  const projectDashboardRecords = useMemo(() => [...recordsBySection.projects]
    .sort((a, b) => projectStatusRank(a.status) - projectStatusRank(b.status) || b.updated.localeCompare(a.updated) || a.priority - b.priority), [recordsBySection.projects]);
  const currentGameDisplay = useMemo(() => steamReady ? resolveCurrentGame(steamSnapshot, recordsBySection.games) : null, [steamReady, steamSnapshot, recordsBySection.games]);
  const currentGame = recordsBySection.games.find((record) => record.id === currentGameDisplay?.recordId);
  const latestLog = useMemo(() => [...recordsBySection.logs].sort(compareLogWritingOrder)[0], [recordsBySection.logs]);
  const activityStream = useMemo(() => recentActivity(archiveRecords, 60), [archiveRecords]);
  const activity = useMemo(() => pocket.condenseActivity(activityStream, 6), [activityStream]);
  const pocketDispatches = useMemo(() => handheld ? pocket.recentDispatches(latestLog?.id, activityStream.slice(0, 6)) : [], [activityStream, handheld, latestLog]);
  const archiveMetrics = useMemo(() => getArchiveMetrics(archiveRecords, currentGame), [archiveRecords, currentGame]);
  const metrics = { ...archiveMetrics, activeGame: currentGameDisplay ? { title: currentGameDisplay.title } : undefined };

  useEffect(() => {
    let active = true;
    const loading = process.env.NODE_ENV === "development"
      ? loadLocalSteamPreview("/api/studio/steam").then((snapshot) => snapshot ?? loadSteamSnapshot("/data/steam-current.json"))
      : loadSteamSnapshot("/data/steam-current.json");
    void loading.then((snapshot) => {
      if (active) { setSteamSnapshot(snapshot); setSteamReady(true); }
    }).catch(() => { if (active) setSteamReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    setArchiveRecords(records);
  }, [records]);

  useEffect(() => {
    const updateClock = () => { if (!document.hidden) { const date = new Date(); appearance.sync(document, date); setNow(date); } };
    updateClock();
    const stopClock = chromeClock.everyMinute(updateClock, window);
    document.addEventListener("visibilitychange", updateClock);
    return () => {
      stopClock();
      document.removeEventListener("visibilitychange", updateClock);
    };
  }, []);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(localMemoryKey) === "granted") {
        setLocalMemory("granted");
        return;
      }
    } catch {
      // Local storage can be blocked by strict browser settings. Gestalt keeps working without it.
    }

    setLocalMemory("prompt");
  }, []);

  useEffect(() => {
    if (localMemory === "checking" || bootComplete) {
      return;
    }

    const done = () => setBootComplete(true);
    if (pocket.isHandheld()) return pocket.runBoot(shellRef.current, done, { mode: pocketBootMode, remember: localMemory === "granted" });
    return scheduleBootCompletion(done, 0, startupMode);
  }, [bootComplete, localMemory, startupMode, pocketBootMode]);

  useEffect(() => {
    const key = searchReturnFocus.current;
    if (!searchOpen || panelOpen || !key) return;
    searchReturnFocus.current = undefined;
    searchRef.current?.querySelector<HTMLButtonElement>(`[data-search-result="${CSS.escape(key)}"]`)?.focus();
  }, [searchOpen, panelOpen]);

  useEffect(() => {
    if (!searchOpen) {
      return;
    }

    const closeSearch = (event: MouseEvent) => {
      const target = event.target;

      if (!(target instanceof Element)) {
        return;
      }

      if (searchRef.current?.contains(target) || target.closest("[data-search-toggle]") || target.closest(".archive-nav-search")) {
        return;
      }

      setSearchOpen(false);
      setSearchQuery("");
    };

    document.addEventListener("mousedown", closeSearch);
    return () => document.removeEventListener("mousedown", closeSearch);
  }, [searchOpen]);

  useEffect(() => {
    const togglePalette = (event: KeyboardEvent) => {
      const target = event.target;
      const isInputTarget = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || (target instanceof HTMLElement && (target.isContentEditable || Boolean(target.closest('select, [role="textbox"]'))));
      const isPaletteInput = target instanceof HTMLInputElement && target.id === "archive-search";

      if (!bootComplete || localMemory === "prompt" || localMemory === "checking" || (inlineRecordId && panelOpen) || event.repeat || event.isComposing || (isInputTarget && !isPaletteInput)) {
        return;
      }

      if (desktopNavigation.paletteKey(event) || (event.key === "Escape" && searchOpen && !event.metaKey && !event.ctrlKey && !event.altKey)) {
        event.preventDefault();
        event.stopPropagation();
        setSearchOpen(!searchOpen);
        if (searchOpen) {
          setSearchQuery("");
          const record = panelOpen && shellRef.current?.querySelector<HTMLElement>(".record-window:not([hidden]):not([inert])");
          if (record) record.focus({ preventScroll: true });
          else {
            for (const control of shellRef.current?.querySelectorAll<HTMLButtonElement>("[data-search-toggle], .archive-menu-toggle") || []) {
              if (control.getClientRects().length && !control.closest("[inert]")) { control.focus({ preventScroll: true }); break; }
            }
          }
        }
      }
    };

    document.addEventListener("keydown", togglePalette);
    return () => document.removeEventListener("keydown", togglePalette);
  }, [bootComplete, localMemory, inlineRecordId, panelOpen, searchOpen]);

  useEffect(() => {
    const open = (event: KeyboardEvent) => {
      if (!workspaceTools.shouldOpenSearch(event, webSearchState.current, document)) return;
      event.preventDefault();
      event.stopPropagation();
      setWebSearchOpen(true);
    };
    document.addEventListener("keydown", open);
    return () => document.removeEventListener("keydown", open);
  }, []);

  useEffect(() => {
    if (!navOpen) {
      return;
    }

    const closeNavigation = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setNavOpen(false);
      }
    };

    document.addEventListener("keydown", closeNavigation);
    return () => document.removeEventListener("keydown", closeNavigation);
  }, [navOpen]);

  useEffect(() => {
    if (inlineDraftWindow?.id === selectedId) return;
    if (!archiveRecords.some((record) => record.id === selectedId) && archiveRecords[0]) {
      setSelectedId(archiveRecords[0].id);
    }
  }, [archiveRecords, selectedId, setSelectedId, inlineDraftWindow]);

  const dismissRecordView = () => {
    memoryState.record("record.close");
    setInlineRecordId(null);
    setInlineDraftWindow(null);
    setDashboardNoteReader(false);
    setPanelOpen(false);
    setPanelMinimized(false);
    stopRecordAccess();
    const priorSearch = recordSearchReturn.current;
    if (priorSearch) {
      setSearchQuery(priorSearch.query);
      searchReturnFocus.current = priorSearch.key;
      setSearchOpen(true);
    }
    recordSearchReturn.current = null;
  };

  const closeRecord = () => {
    const node = shellRef.current?.querySelector<HTMLElement>(".record-window");
    if (inlineBusy || !panelOpen || !node || node.hidden) return;
    const controller = recordMotionRef.current ??= recordMotion.createController();
    controller.close({
      node,
      enabled: !pocket.isHandheld() && entryAccessModeRef.current !== "off",
      onComplete: () => {
        dismissRecordView();
        if (publicReader) recordLinks.close(window);
      }
    });
  };

  const minimizeRecord = () => {
    const node = shellRef.current?.querySelector<HTMLElement>(".record-window");
    if (inlineBusy || !panelOpen || !node || node.hidden) return;
    const controller = recordMotionRef.current ??= recordMotion.createController();
    controller.minimize({
      node,
      target: shellRef.current?.querySelector<HTMLElement>(".reopen-control"),
      enabled: entryAccessModeRef.current !== "off",
      onComplete: () => {
        memoryState.record("record.minimize");
        stopRecordAccess();
        setRecordAccessComplete(true);
        setPanelOpen(false);
        setPanelMinimized(true);
      }
    });
  };

  const openRecord = (record: RecordEntry, content: ContentKey = "overview", noteIndex?: number, noteId?: string, searchKey?: string, options: { editSetupTool?: boolean; dashboardNote?: boolean } = {}) => {
    if (inlineBusy) return;
    if (!(panelOpen && selectedId === record.id)) sound.play("clack");
    if (publicReader && record.section !== "system") recordLinks.open(window, record.id, noteId);
    if (record.section !== "system") archiveSearch.rememberRecent(record.id);
    // The side window belongs to its entry, and never covers what was just opened.
    if (selectedId !== record.id || shellRef.current?.querySelector(".side-window[data-over]:not([data-closing])")) setSide(null);
    setLinkedNoteId(noteId);
    setRecordLinkMissing(false);
    recordSearchReturn.current = searchOpen && (searchKey || handheld) ? { query: searchQuery, key: searchKey } : null;
    memoryState.record("record.open", { section: record.section });
    setDashboardNoteReader(Boolean(options.dashboardNote));
    setInlineRecordId(options.editSetupTool ? record.id : null);
    setInlineDraftWindow(null);
    if (options.editSetupTool) {
      stopRecordAccess();
      setRecordAccessComplete(true);
    } else startRecordAccess(record.section === "logs");
    setSelectedId(record.id);
    setInitialContent(pocket.readingView(record.section, content));
    setInitialNoteIndex(noteIndex);
    setPanelOpen(true);
    setPanelMinimized(false);
    setPanelMaximized(false);
    setSearchOpen(false);
    setSearchQuery("");
    setTimelineOpen(false);
    setRoadmapOpen(false);
    setNavOpen(false);
  };

  const openDashboardNote = (record: RecordEntry, index: number) => {
    const note = noteEntries(record.body)[index];
    if (note?.body.trim()) openRecord(record, "notes", index, note.id, undefined, { dashboardNote: record.section !== "logs" });
    else openRecord(record);
  };

  const openAddressedRecord = (record: RecordEntry, noteId?: string, searchKey?: string) => {
    const index = noteId ? noteInline.noteIndexById(record.section === "setup" ? setupNarrativeNotes(record) : noteEntries(record.body), noteId) : -1;
    openRecord(record, index >= 0 ? "notes" : "overview", index >= 0 ? index : undefined, noteId, searchKey);
  };

  const syncRecordLocation = useEffectEvent(() => {
    const hash = window.location.hash;
    const target = recordLinks.target(hash);
    const record = archiveRecords.find((entry) => entry.id === target?.recordId && entry.section !== "system");
    if (record && panelOpen && selectedId === record.id && linkedNoteId === target?.noteId) return;
    if (record || panelOpen || panelMinimized) recordMotionRef.current?.cancel();
    if (record) openAddressedRecord(record, target?.noteId);
    else {
      if (panelOpen || panelMinimized) dismissRecordView();
      setRecordLinkMissing(recordLinks.isRecordLink(hash));
    }
  });

  useEffect(() => {
    if (!publicReader || !bootComplete || localMemory === "prompt" || localMemory === "checking") return;
    const onPopState = () => syncRecordLocation();
    onPopState();
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [bootComplete, localMemory]);

  const openLocalEditor = (recordId: string, content: ContentKey = "overview", file: InlineNoteFile | null = null) => {
    if (inlineBusy) return;
    if (panelOpen && recordId === selectedRecord?.id && supportsInlineEditing(selectedRecord.section)) {
      stopRecordAccess();
      setRecordAccessComplete(true);
      if (editingInline) finishInlineEditing();
      else {
        setInitialContent(content);
        setInitialNoteIndex(undefined);
        setInlineNoteFile(file);
        setInlineRecordId(recordWindowKey!);
      }
      setSearchOpen(false);
    }
  };

  const finishInlineEditing = () => {
    if (inlineBusy) return;
    if (selectedRecord && ["games", "logs", "projects"].includes(selectedRecord.section)) {
      const index = initialContent === "notes" ? inlineNoteIndex(noteEntries(selectedRecord.body), inlineNoteFile) : -1;
      setInitialNoteIndex(index >= 0 ? index : undefined);
      if (index < 0) setDashboardNoteReader(false);
    }
    setInlineNoteFile(null);
    setInlineRecordId(null);
    if (unsavedInline) {
      setPanelOpen(false);
      setPanelMinimized(false);
      setInlineDraftWindow(null);
    }
  };

  const createLocalRecord = (section: InlineSection, setupGroup?: SetupGroupId, steamGame?: SteamRecordSeed) => {
    if (inlineBusy) return;
    setStudioSteamGame(steamGame);
    {
      const draft = newInlineRecord(section, steamGame, undefined, setupGroup);
      setSide(null);
      stopRecordAccess();
      setRecordAccessComplete(true);
      setInlineDraftWindow(draft);
      setSelectedId(draft.id);
      setDashboardNoteReader(false);
      setInlineNoteFile(null);
      setInlineRecordId(draft.id);
      setInitialContent(section === "logs" ? "notes" : "overview");
      setInitialNoteIndex(undefined);
      setPanelOpen(true);
      setPanelMinimized(false);
      setPanelMaximized(false);
      setSearchOpen(false);
      setTimelineOpen(false);
      setRoadmapOpen(false);
      setNavOpen(false);
    }
  };

  const createCurrentGameRecord = () => {
    const seed = steamRecordSeed(currentGameDisplay);
    if (!seed) return;
    const existing = recordsBySection.games.find((record) => Number(record.meta.steamAppId) === Number(seed.steamAppId));
    if (existing) {
      openRecord(existing);
      return;
    }
    createLocalRecord("games", undefined, seed);
  };

  const openSection = (section: RecordSection) => {
    if (inlineBusy) return;
    setTimelineBehind(false);
    if (publicReader) recordLinks.close(window);
    setRecordLinkMissing(false);
    setInlineRecordId(null);
    setInlineDraftWindow(null);
    const sectionChanged = activeSection !== section;
    if (sectionChanged) memoryState.record("section.enter", { section });
    if (sectionChanged) pendingSweep.current = sectionMotion.prepareSectionTransition(document.querySelector(".archive-shell > .workspace"), { mode: sectionTransition, from: activeSection, to: section }, window);

    setActiveSection(section);
    stopRecordAccess();
    setHeadlineAnimating(sectionChanged);
    setPanelOpen(false);
    setPanelMinimized(false);
    setSearchOpen(false);
    setSearchQuery("");
    setTimelineOpen(false);
    setRoadmapOpen(false);
    setNavOpen(false);
  };

  const openTimeline = () => {
    if (inlineBusy) return;
    setTimelineBehind(false);
    if (publicReader) recordLinks.close(window);
    setInlineRecordId(null);
    setInlineDraftWindow(null);
    stopRecordAccess();
    setPanelOpen(false);
    setPanelMinimized(false);
    setSearchOpen(false);
    setSearchQuery("");
    setTimelineOpen(true);
    setRoadmapOpen(false);
    setNavOpen(false);
  };

  const openRoadmap = () => {
    if (inlineBusy) return;
    setTimelineBehind(false);
    if (publicReader) recordLinks.close(window);
    setInlineRecordId(null);
    setInlineDraftWindow(null);
    stopRecordAccess();
    setPanelOpen(false);
    setPanelMinimized(false);
    setSearchOpen(false);
    setSearchQuery("");
    setTimelineOpen(false);
    setNavOpen(false);
    setRoadmapOpen(true);
  };

  const openHome = () => {
    if (inlineBusy) return;
    setTimelineBehind(false);
    if (publicReader) recordLinks.close(window);
    setRecordLinkMissing(false);
    setInlineRecordId(null);
    setInlineDraftWindow(null);
    const sectionChanged = activeSection !== "system";
    if (sectionChanged) memoryState.record("section.enter", { section: "system" });
    if (sectionChanged) pendingSweep.current = sectionMotion.prepareSectionTransition(document.querySelector(".archive-shell > .workspace"), { mode: sectionTransition, from: activeSection, to: "system" }, window);

    stopRecordAccess();
    setActiveSection("system");
    setHeadlineAnimating(sectionChanged);
    setPanelOpen(false);
    setPanelMinimized(false);
    setPanelMaximized(false);
    setSearchOpen(false);
    setSearchQuery("");
    setTimelineOpen(false);
    setRoadmapOpen(false);
    setNavOpen(false);
    if (handheld && window.scrollY) window.scrollTo({ top: 0, behavior: "instant" });
  };

  const openSearchFromNavigation = () => {
    setNavOpen(false);
    setSearchOpen(true);
  };

  const updateSearchFromNavigation = (query: string) => {
    setSearchQuery(query);
    const hasQuery = query.trim().length > 0;
    setSearchOpen(hasQuery);
    if (hasQuery) setNavOpen(false);
  };

  const openSearchResult = (result: SearchResult, searchKey?: string) => {
    if (result.kind === "note") {
      openAddressedRecord(result.record, result.noteId, searchKey);
      return;
    }

    if (result.kind === "record") {
      openRecord(result.record, undefined, undefined, undefined, searchKey);
      return;
    }

    if (result.action === "timeline") {
      openTimeline();
      return;
    }

    if (result.action === "roadmap") {
      openRoadmap();
      return;
    }

    if (result.action === "behaviour") {
      if (inlineBusy) return;
      setSearchOpen(false);
      setSearchQuery("");
      setNavOpen(false);
      setOsBehaviourOpen(true);
      return;
    }

    if (result.action === "connections") {
      if (inlineBusy) return;
      setSearchOpen(false);
      setSearchQuery("");
      setNavOpen(false);
      setConnectionsOpen(true);
      return;
    }

    if (result.record) {
      openRecord(result.record, result.content ?? "overview", undefined, undefined, searchKey);
      return;
    }

    if (result.section) {
      openSection(result.section);
    }
  };

  const searchResults = useMemo(() => searchOpen ? getSearchResults(archiveRecords, searchQuery, currentGame, latestLog) : [], [searchOpen, archiveRecords, searchQuery, currentGame, latestLog]);
  const applyStudioRecords = (updatedRecords: RecordEntry[], currentId?: string | null) => {
    setInitialNoteIndex(undefined);
    setArchiveRecords((current) => [...current.filter((record) => record.section === "system"), ...updatedRecords]);
    if (currentId) {
      setSelectedId(currentId);
    } else if (currentId === null) {
      setPanelOpen(false);
      setPanelMinimized(false);
      stopRecordAccess();
    }
  };
  // Built while the Timeline is open or waiting behind an entry, so it comes back with its signals.
  const timelineItems = timelineOpen || timelineBehind ? getTimelineItems(archiveRecords) : [];

  const activeSectionConfig = sections.find((section) => section.id === activeSection) ?? sections[0];
  const routeTitle = activeSection === "system" ? "DASHBOARD" : activeSectionConfig.code;
  // One name per section: the instrument name. The sidebar keeps the short descriptions.
  const headline = activeSection === "system" ? getGreeting(now, seasonalMode) : sectionRegistryLabels[activeSection] ?? activeSectionConfig.label;
  const sectionIndex = activeSectionConfig.code.slice(0, 2);
  const saying = dailyLatinSaying(now);
  const subtext = activeSection === "system" ? (
    <span className="latin-tooltip" tabIndex={0}>
      {saying.latin}
      <span role="tooltip">
        <b>{saying.english}</b>
        <small>{saying.meaning}</small>
      </span>
    </span>
  ) : activeSection === "games" || activeSection === "projects" || activeSection === "logs" ? null : "Browse the records filed under this archive.";
  const hasFocusWindow = panelOpen || timelineOpen || roadmapOpen || osBehaviourOpen;
  const changeOsPreference = (key: PreferenceKey, value: string) => {
    if (key === "pocketBoot") {
      const mode = pocket.normalizeBootMode(value);
      if (localMemory === "granted" && !pocket.saveBootMode(mode)) return false;
      setPocketBootMode(mode);
    }
    if (key === "palette") {
      const mode = behaviour.applyPalette(value, document);
      setPaletteMode(mode);
      if (localMemory === "granted") behaviour.savePalette(mode);
    }
    if (key === "cursor") {
      const mode = behaviour.applyCursor(value, document);
      setCursorMode(mode);
      if (localMemory === "granted") behaviour.saveCursor(mode);
    }
    if (key === "transition") {
      const mode = sectionMotion.normalizeTransition(value);
      setSectionTransition(mode);
      if (localMemory === "granted") sectionMotion.saveTransition(mode);
    }
    if (key === "memory") {
      const mode = memoryState.normalizeMode(value);
      setMemoryMode(mode);
      if (localMemory === "granted") memoryState.saveMode(mode);
    }
    if (key === "appearance") setAppearanceMode(appearance.setMode(value, localMemory === "granted"));
    if (key === "entry") changeEntryAccessMode(normalizeEntryAccessMode(value));
    if (key === "startup") {
      const mode = behaviour.normalizeStartupMode(value);
      if (!behaviour.saveStartupMode(mode)) return false;
      setStartupMode(mode);
    }
    if (key === "seasonal") {
      const mode = value === "off" ? "off" : "auto";
      setSeasonalMode(mode);
      if (localMemory === "granted") seasonal.saveMode(mode);
    }
    if (key === "sound") {
      const mode = sound.setMode(value);
      setSoundMode(mode);
      if (localMemory === "granted") sound.saveMode(mode);
      if (mode === "on") sound.play("hum");
    }
    if (key === "living") {
      const mode = ambience.normalizeMode(value);
      setLivingMode(mode);
      if (localMemory === "granted") ambience.saveMode(mode);
    }
    if (key === "navigation") {
      const mode = desktopNavigation.normalizeMode(value);
      setDesktopNavigationMode(mode);
      if (localMemory === "granted") desktopNavigation.saveMode(mode);
    }
  };
  const grantLocalMemory = () => {
    try {
      window.localStorage.setItem(localMemoryKey, "granted");
      if (pocket.isHandheld()) pocket.markBootSeen();
      setLocalMemory("granted");
    } catch {
      setLocalMemory("session");
    }
  };

  const continueOnce = () => {
    setBootComplete(true);
    setLocalMemory("session");
  };
  const showBoot = !bootComplete;
  const deskReady = bootComplete && (localMemory === "granted" || localMemory === "session");
  // A minimized editor keeps its draft but no longer holds the desk: T and S work while it waits in the tray.
  const deskBusy = hasFocusWindow || webSearchOpen || connectionsOpen || navOpen || Boolean(inlineRecordId && panelOpen);
  useDesktopNavigation(shellRef, desktopNavigationMode, deskReady, deskBusy, searchOpen, localMemory === "granted");
  // The first-landing tour: once on a first desktop visit when the desk settles, and again from
  // Settings ("Take the tour").
  const firstTour = useRef<ReturnType<typeof tour.createTour> | null>(null);
  const goHomeRef = useRef(openHome);
  useEffect(() => { goHomeRef.current = openHome; });
  useEffect(() => {
    firstTour.current = tour.createTour(window, { openSettings: () => { setSearchOpen(false); setNavOpen(false); setOsBehaviourOpen(true); }, goHome: () => goHomeRef.current() });
    const replay = (event: MouseEvent) => {
      if ((event.target as Element | null)?.closest?.("[data-palette-open]")) {
        event.preventDefault();
        document.querySelector<HTMLButtonElement>("[data-system-notices-close]")?.click();
        setNavOpen(false);
        setSearchOpen(true);
        return;
      }
    };
    document.addEventListener("click", replay);
    return () => { document.removeEventListener("click", replay); firstTour.current?.destroy(); };
  }, []);
  useEffect(() => { firstTour.current?.maybeStart(deskReady && !deskBusy && !searchOpen); }, [deskReady, deskBusy, searchOpen]);

  return (
    <main ref={shellRef} data-search-open={searchOpen ? "" : undefined} className={`archive-shell${hasFocusWindow ? " has-record" : ""}${showBoot ? " is-booting" : ""}${showBoot && startupMode === "quick" ? " is-quick-boot" : ""}`} inert={showBoot} aria-busy={showBoot}>
      <DesktopNavigationChrome records={archiveRecords} filedLogs={fieldLogs.archived} activeSection={activeSection} lastSession={lastSession} onOpenSection={openSection} />
      {showBoot ? <BootScreen startupMode={startupMode} readiness={{ records: archiveRecords.length, appearance: appearance.resolveMode(appearanceMode), steam: steamReady ? (steamSnapshot ? "ready" : "offline") : "reading", lastSession }} /> : null}
      {showBoot ? <PocketBoot /> : null}
      {process.env.NODE_ENV === "development" ? <LocalChangeReview busy={inlineBusy} onReviewNotebook={openRoadmap} onReview={(id) => {
        const record = archiveRecords.find((entry) => entry.id === id);
        if (!record || inlineBusy) return false;
        openRecord(record, record.section === "setup" ? "overview" : "notes");
        return true;
      }} /> : null}
      {roadmapOpen ? <RoadmapWindow onClose={() => setRoadmapOpen(false)} /> : null}
      {webSearchOpen || connectionsOpen ? <WorkspaceToolWindow mode={connectionsOpen ? "connections" : "search"} remember={localMemory === "granted"} onClose={() => { setWebSearchOpen(false); setConnectionsOpen(false); }} /> : null}
      {osBehaviourOpen ? <OsBehaviourWindow values={{ entry: entryAccessMode, startup: startupMode, pocketBoot: pocketBootMode, seasonal: seasonalMode, living: livingMode, sound: soundMode, navigation: desktopNavigationMode, appearance: appearanceMode, memory: memoryMode, transition: sectionTransition, cursor: cursorMode, palette: paletteMode }} remember={localMemory === "granted"} onChange={changeOsPreference} onClose={() => setOsBehaviourOpen(false)} /> : null}
      {localMemory === "prompt" && bootComplete ? <LocalMemoryPrompt onAllow={grantLocalMemory} onContinue={continueOnce} /> : null}
      <div className="grain-layer" />
      <div className="scanline-layer" />
      <Sidebar
        activeSection={activeSection}
        metrics={metrics}
        navOpen={navOpen}
        now={now}
        onHome={openHome}
        onOpenSection={openSection}
        onToggleNav={() => setNavOpen((current) => !current)}
        localReview={process.env.NODE_ENV === "development" ? <LocalReviewButton /> : undefined}
      />

      <AnimatePresence>
        {navOpen ? (
          <ArchiveNavigationMenu
            activeSection={activeSection}
            currentGame={currentGame}
            onClose={() => setNavOpen(false)}
            onOpenCurrent={() => currentGame && openRecord(currentGame, "notes")}
            onOpenSearch={openSearchFromNavigation}
            onOpenSection={openSection}
            onOpenTimeline={openTimeline}
            onSearchQueryChange={updateSearchFromNavigation}
            searchQuery={searchQuery}
            searchOpen={searchOpen}
          />
        ) : null}
      </AnimatePresence>

      <PocketHeader searchOpen={searchOpen} onHome={openHome} onSearch={() => setSearchOpen((current) => !current)} onSettings={() => {
        setSearchOpen(false);
        setSearchQuery("");
        setOsBehaviourOpen(true);
      }} localReview={process.env.NODE_ENV === "development" ? <LocalReviewButton /> : undefined} />
      <section className={hasFocusWindow ? "workspace has-record" : "workspace"} data-pocket-section={activeSection} aria-label={handheld ? "Gestalt Pocket Index" : "Gestalt dashboard"}>
        {publicReader ? <p className="record-link-notice" role="status">{recordLinkMissing ? "This record is not available in the archive." : ""}</p> : null}
        <PocketIndex records={archiveRecords} latest={latestLog} dispatches={pocketDispatches} onSearch={() => setSearchOpen((current) => !current)} onSettings={() => { setSearchOpen(false); setSearchQuery(""); setOsBehaviourOpen(true); }} onSection={openSection} onBack={openHome} onRead={(record, dispatch) => {
          if (dispatch?.noteId) openAddressedRecord(record, dispatch.noteId);
          else openRecord(record, dispatch?.content, dispatch?.noteIndex);
        }} />
        <header className="workspace-header masthead">
          <div className="masthead-title">
            <h1
              aria-label={headline}
              onAnimationEnd={(event) => {
                if (event.animationName === "cipher-ink-lock" && event.target instanceof HTMLElement && event.target.classList.contains("cipher-ink")) setHeadlineAnimating(false);
              }}
              className={`headline-decode-text${activeSection === "system" ? " is-signal-lock" : ""}${headlineAnimating ? " is-resolving" : ""}`}
              key={activeSection}
            >
              <span>{renderCipherLetters(headline)}</span>
              <span
                aria-hidden="true"
                className={headlineAnimating ? "cursor headline-cursor is-delayed" : "cursor headline-cursor"}
                key={`${activeSection}-cursor`}
              >
                _
              </span>
            </h1>
            {activeSection === "system" ? <p className="subtle">{subtext}</p> : <div className="masthead-readout" data-masthead-readout="" />}
          </div>
          <MastheadCounter value={sectionIndex} />
          <div className="masthead-actions" data-masthead-actions="" />
          <div className="time-block" aria-label="Local time">
            <div className="holo-clock" ref={holoClockRef}>
              <span className="holo-time">{now ? chromeClock.timeText(now) : "--:--"}</span>
              <span className="holo-date">{now ? chromeClock.dateLine(now) : "--- · -- --- ----"}</span>
              <span className="holo-sweep" aria-hidden="true" />
            </div>
            {process.env.NODE_ENV === "development" ? <LocalReviewButton /> : null}
            <button
              className={searchOpen ? "icon-button is-active" : "icon-button"}
              type="button"
              aria-label="Search records"
              data-search-toggle
              onClick={() => setSearchOpen((current) => !current)}
            >
              <span className="search-icon" aria-hidden="true" />
            </button>
          </div>
          {searchOpen ? (
            <SearchPanel panelRef={searchRef} query={searchQuery} records={archiveRecords} results={searchResults} onOpenResult={openSearchResult} onQueryChange={setSearchQuery} onClose={() => { setSearchOpen(false); setSearchQuery(""); }} />
          ) : null}
        </header>

        {activeSection === "system" ? !handheld && (
          <ArchiveDashboard
            memoryMode={memoryMode}
            now={now}
            seasonalMode={seasonalMode}
            activity={activity}
            currentGame={currentGame}
            currentGameDisplay={currentGameDisplay}
            currentGameLoading={!steamReady}
            onCreateCurrentGame={process.env.NODE_ENV === "development" && steamRecordSeed(currentGameDisplay) ? createCurrentGameRecord : undefined}
            latestLog={latestLog}
            deskCount={fieldLogs.desk.length}
            panelOpen={panelOpen}
            projectRecords={projectDashboardRecords}
            onOpenRecord={openRecord}
            onOpenNote={openDashboardNote}
            onOpenSection={openSection}
            onOpenTimeline={openTimeline}
          />
        ) : (
          <SectionPage
            handheld={handheld}
            records={activeSection === "archive" ? archivePageRecords : activeSection === "logs" ? fieldLogs.desk : recordsBySection[activeSection]}
            filingDay={filingDay}
            section={activeSectionConfig}
            onBack={openHome}
            onOpenRecord={openRecord}
            filedLogCount={activeSection === "logs" ? fieldLogs.archived.length : undefined}
            currentGame={activeSection === "games" ? { ready: steamReady, display: currentGameDisplay } : undefined}
            onCreateRecord={process.env.NODE_ENV === "development" && supportsInlineEditing(activeSection) ? () => createLocalRecord(activeSection) : undefined}
            onCreateSetupRecord={process.env.NODE_ENV === "development" ? (group) => createLocalRecord("setup", group) : undefined}
            onEditSetupTool={process.env.NODE_ENV === "development" ? (record) => openRecord(record, "overview", undefined, undefined, undefined, { editSetupTool: true }) : undefined}
          />
        )}

        <footer className="workspace-footer">
          <p>// FOOTER</p>
          <FooterMotto ready={deskReady} />
          <button className="waymark-trigger" type="button" aria-label="Waymarks: signs left by those who passed through" title="Waymarks" onClick={() => waymarks.open(window)}>
            <svg viewBox="-3 -3 26 30" width="14" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M10 0L10 24M10 12L0 24M10 12L20 0M0 12L10 12" /></svg>
          </button>
        </footer>

        <AnimatePresence>
          {panelOpen && selectedRecord ? <motion.button
            aria-label="Minimize active record"
            className="record-backdrop"
            type="button"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={minimizeRecord}
          /> : null}
        </AnimatePresence>
        {(panelOpen || panelMinimized) && selectedRecord ? (
          <RecordWindow
            key={recordWindowKey}
            handheld={handheld}
            minimized={!panelOpen}
            accessPending={recordAccessPending}
            accessComplete={recordAccessComplete}
            maximized={panelMaximized}
            initialContent={initialContent}
            initialNoteIndex={initialNoteIndex}
            linkedNoteId={linkedNoteId}
            onOpenFullEntry={dashboardNoteReader ? () => setDashboardNoteReader(false) : undefined}
            record={selectedRecord}
            shareable={publicReader && selectedRecord.section !== "system"}
            onEdit={process.env.NODE_ENV === "development" && selectedRecord.section !== "system" ? (content, file) => openLocalEditor(selectedRecord.id, content, file) : undefined}
            editorBusy={inlineBusy}
            escapeBlocked={searchOpen || navOpen}
            editor={process.env.NODE_ENV === "development" && editingInline ? (
              <LocalStudioEditor embedded inline initialRecordId={unsavedInline ? undefined : selectedRecord.id}
                initialSection={supportsInlineEditing(selectedRecord.section) ? selectedRecord.section : undefined}
                initialSetupGroup={selectedRecord.section === "setup" ? setupGroupFor(selectedRecord) : undefined}
                initialSteamGame={unsavedInline ? studioSteamGame : undefined}
                initialContent={initialContent === "changelog" || initialContent === "hardware" ? "overview" : initialContent}
                noteFile={inlineNoteFile} onNoteFileChange={setInlineNoteFile}
                records={archiveRecords.filter((record) => record.section !== "system")}
                onBusyChange={setInlineBusy} onContentChange={(content) => setInitialContent(content)}
                onExit={finishInlineEditing} onRecordsChange={applyStudioRecords} />
            ) : undefined}
            onClose={closeRecord}
            onMinimize={minimizeRecord}
            onMaximize={() => {
              const next = !panelMaximized;
              setPanelMaximized(next);
              memoryState.record("record.resize", { state: next ? "maximized" : "normal" });
            }}
            sideOpen={sideOpen}
            onToggleSide={selectedRecord.section !== "system" ? toggleSide : undefined}
            recommendationOpen={recommendationOpen}
            onToggleRecommendation={selectedRecord.section === "games" ? toggleRecommendation : undefined}
            onNoteChange={setReadingNote}
          />
        ) : null}
        {side && (panelOpen || panelMinimized) && selectedRecord ? (
          <SideWindow view={side} onView={setSide} records={archiveRecords} main={selectedRecord} openNote={sideOpenNote} handheld={handheld} minimized={!panelOpen} onClose={toggleSide} />
        ) : null}

        <div className="workspace-window-tray">
          <DesktopTerminalRestore />
          <button
            className="reopen-control"
            type="button"
            hidden={panelOpen || !panelMinimized}
            onClick={() => {
              memoryState.record("record.restore");
              setPanelOpen(true);
              setPanelMinimized(false);
            }}
          >
            <Square size={13} />
            Restore active record
          </button>
          <SystemTipsButton />
        </div>

        {/* Only the backdrop fades out; the window itself goes at once, before the blur lifts. */}
        <AnimatePresence>
          {timelineOpen || timelineBehind ? (
            <motion.button
              key="timeline-backdrop"
              aria-label="Close timeline"
              className="record-backdrop"
              type="button"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              data-behind={timelineBehind && panelOpen ? "" : undefined}
              inert={timelineBehind && panelOpen}
              onClick={() => setTimelineOpen(false)}
            />
          ) : null}
        </AnimatePresence>
        {timelineOpen || timelineBehind ? (
          <TimelineWindow
            items={timelineItems}
            onClose={() => setTimelineOpen(false)}
            behind={timelineBehind && panelOpen}
            onOpenRecord={(record, content) => {
              setTimelineBehind(true);
              openRecord(record, content);
            }}
          />
        ) : null}
      </section>
    </main>
  );
}

// The footer line recalls itself once per page: letters fill in out of order after the boot.
const footerMottoText = "All memories are fragments. We build, thus we are.";
function FooterMotto({ ready }: { ready: boolean }) {
  const [recalled, setRecalled] = useState(false);
  useEffect(() => { if (!ready) return; const timer = window.setTimeout(() => setRecalled(true), 2600); return () => window.clearTimeout(timer); }, [ready]);
  if (recalled) return <span className="footer-motto">{footerMottoText}</span>;
  return <span className="footer-motto is-recalling"><span className="footer-motto-text">{footerMottoText}</span><span className="footer-motto-recall" aria-hidden="true">
    {chromeClock.recallLetters(footerMottoText).map(({ char, delay }, index) => delay === null ? char : <span key={index} style={{ "--recall-delay": `${delay}ms` } as CSSProperties}>{char}</span>)}
  </span></span>;
}

function LocalMemoryPrompt({ onAllow, onContinue }: { onAllow: () => void; onContinue: () => void }) {
  return (
    <div className="local-memory-consent" role="dialog" aria-modal="true" aria-labelledby="local-memory-title">
      <div>
        <p>// LOCAL MEMORY REQUEST</p>
        <h2 id="local-memory-title">Remember this terminal?</h2>
        <span>
          Gestalt can remember this choice in your browser so this prompt stays out of the way on repeat visits. No
          account, tracking, analytics, or personal data.
        </span>
        <div>
          <button type="button" onClick={onAllow}>
            Allow local memory
          </button>
          <button type="button" onClick={onContinue}>
            Continue once
          </button>
        </div>
      </div>
    </div>
  );
}

function getGreeting(date: Date | null, seasonalMode: SeasonalMode = "auto"): string {
  if (!date) {
    return "Opening archive.";
  }
  const season = seasonal.greeting(date, seasonalMode);
  if (season) return season;

  const hour = date.getHours();

  if (hour < 12) {
    return "Good morning.";
  }

  if (hour < 18) {
    return "Good afternoon.";
  }

  return "Good evening.";
}

function dailyLatinSaying(date: Date | null) {
  const source = date ?? new Date();
  const seed = source.getFullYear() * 372 + (source.getMonth() + 1) * 31 + source.getDate();

  return latinSayings[seed % latinSayings.length];
}

// The section number rolls like a mechanical counter when you move between sections.
function MastheadCounter({ value }: { value: string }) {
  return <span className="masthead-index" aria-hidden="true">
    {[...value].map((digit, index) => <span className="masthead-digit" key={index} style={{ "--digit": Number(digit) || 0 } as CSSProperties}>
      <i>{"0123456789".split("").map((face) => <b key={face}>{face}</b>)}</i>
    </span>)}
  </span>;
}
