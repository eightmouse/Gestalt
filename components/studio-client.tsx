"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { parseMilestones } from "@/lib/milestones";
import { ArrowLeft, Bold, Check, ChevronDown, Code, Heading1, Heading2, Heading3, ImagePlus, Italic, Link, List, Plus, Quote, Trash2, Type, X } from "lucide-react";
import "@/app/studio/studio.css";
import { recordDisplaySummary } from "@/components/archive/record-utils";
import { NoteFileSearch, RecordNoteFiles } from "@/components/archive/record-content";
import { gameActivityValue, gameLogPlacement } from "@/lib/game-state";
import { formatNoteSelection, insertNoteLink, type NoteFormat } from "@/lib/note-formatting";
import noteInline, { type ArchiveNote } from "@/public/note-inline.js";
import broadcasts from "@/public/broadcasts.js";
import type { RecordEntry, RecordSection } from "@/lib/types";
import type { SteamRecordSeed } from "@/public/steam-display.mjs";
import imageFraming, { type HeaderFrame, type ImageFrame } from "@/public/image-framing.js";
import { ArtworkFraming } from "@/components/studio/artwork-framing";
import { HeaderFraming } from "@/components/studio/header-framing";
import { InlineRecordLayout, type InlinePicture } from "@/components/studio/inline-record-layout";
import { InlineSetupLayout } from "@/components/studio/inline-setup-layout";
import type { SaveState } from "@/components/studio/save-state";
import { inlineNoteIndex, supportsInlineEditing, type InlineNoteFile } from "@/lib/inline-editing";
import { setupSpecDraft, validSetupShortcut } from "@/lib/setup-editing";
import { setupGroupFor } from "@/components/archive/setup-utils";
import { readStudioResponse, StudioRequestError } from "@/lib/studio-client-api";
import { useStudioPublishing } from "@/components/studio/publishing-store";

type StudioSection = Exclude<RecordSection, "system">;
type StudioContentKey = "overview" | "technical" | "notes" | "samples" | "recommendation" | "hardware" | "attachments";
type SetupGroupId = "systems" | "tools" | "peripherals" | "notes";

type StudioForm = ImageFrame & HeaderFrame & {
  originalId: string;
  id: string;
  title: string;
  section: StudioSection;
  type: string;
  status: string;
  started: string;
  updated: string;
  writtenAt?: string;
  writtenOrder?: number;
  summary: string;
  banner: string;
  headerImage: string;
  iconImage: string;
  externalUrl: string;
  setupGroup: string;
  samples: string;
  attachments: string;
  progress: number;
  priority: number;
  milestones: string;
  hardware: string;
  technicalStack: string;
  recommendation: string;
  gamePlacement: "session" | "past" | "";
  gameActivity: "active" | "inactive" | "";
  steamAppId: string;
  steamDraftAppId?: string;
  playtime: string;
  lastPlayed: string;
  achievementCount: string;
  broadcastKind: "feature" | "serial" | "";
  year: string;
  season: string;
  episodes: string;
  rating: string;
  body: string;
};

type StudioClientProps = {
  records: RecordEntry[];
  embedded?: boolean;
  initialRecordId?: string;
  initialSection?: StudioSection;
  initialSetupGroup?: SetupGroupId;
  initialSteamGame?: SteamRecordSeed;
  inline?: boolean;
  initialContent?: StudioContentKey;
  noteFile?: InlineNoteFile | null;
  onNoteFileChange?: (file: InlineNoteFile | null) => void;
  onContentChange?: (content: StudioContentKey) => void;
  onBusyChange?: (busy: boolean) => void;
  onExit?: () => void;
  onRecordsChange?: (records: RecordEntry[], selectedRecordId?: string | null, options?: { keepEditorOpen?: boolean }) => void;
};

type MediaTarget = "body" | "banner" | "headerImage" | "iconImage" | "samples" | "attachments";
type ImportedMedia = {
  displayPath?: string;
  fullPath?: string;
  markdown: string;
  path: string;
};
type MediaImportOptions = {
  noteDisplayThumbnails?: boolean;
};
type StudioUpdate = <Key extends keyof StudioForm>(key: Key, value: StudioForm[Key]) => void;
type UpdateArtworkFrame = (frame: ImageFrame | HeaderFrame) => void;
type RetainBufferedDraft = (field: "hardware" | "recommendation", value: string) => void;
type StudioDraft = {
  body: string;
  form: StudioForm;
  updatedAt: number;
  // The saved entry this draft started from (its date and a hash of its text). A draft whose entry has
  // changed on disk since is stale: restoring it would overwrite newer work.
  base?: string;
};
type StudioDraftMap = Record<string, StudioDraft>;

const studioDraftStorageKey = "gestalt-studio-drafts-v1";
const noteDisplayMaxWidth = 1600;
const noteDisplayMinBytes = 900 * 1024;
const setupManagerGroups: Array<{
  id: SetupGroupId;
  action: string;
  code: string;
  description: string;
  label: string;
}> = [
  {
    id: "systems",
    action: "+ System",
    code: "SYS",
    description: "Operating systems, machines, and terminal-style profiles.",
    label: "Systems"
  },
  {
    id: "tools",
    action: "+ Tool",
    code: "APP",
    description: "Shortcut icons with an optional public link.",
    label: "Tools"
  },
  {
    id: "peripherals",
    action: "+ Peripheral",
    code: "DEV",
    description: "Device photos with an optional public description.",
    label: "Peripherals"
  },
  {
    id: "notes",
    action: "+ Note",
    code: "TXT",
    description: "Setup notes that behave like the rest of the archive notes.",
    label: "Notes"
  }
];
const setupGroupIds = setupManagerGroups.map((group) => group.id);

export function StudioClient({ embedded = false, inline = false, initialContent = "overview", noteFile = null, onNoteFileChange, onContentChange, onBusyChange, initialRecordId, initialSection, initialSetupGroup, initialSteamGame, onExit, onRecordsChange, records }: StudioClientProps) {
  const firstRecord = initialRecordId
    ? records.find((record) => record.id === initialRecordId)
    : embedded && initialSection
      ? undefined
      : records[0];
  const initialForm = firstRecord ? fromRecord(firstRecord, !inline) : emptyForm(initialSection ?? "projects", initialSetupGroup ?? "");
  if (!firstRecord && initialSection === "games" && initialSteamGame) {
    Object.assign(initialForm, initialSteamGame, { id: `steam-${initialSteamGame.steamAppId}`, steamDraftAppId: initialSteamGame.steamAppId, summary: "", status: "Playing" });
  }
  if (inline && !firstRecord) {
    initialForm.title = initialSteamGame?.title || "";
    initialForm.summary = "";
    initialForm.body = initialForm.body.replace(/Write the first (?:setup )?note here\./, "");
  }
  const [studioRecords, setStudioRecords] = useState<RecordEntry[]>(records);
  const studioRecordsRef = useRef(studioRecords);
  useEffect(() => { studioRecordsRef.current = studioRecords; }, [studioRecords]);
  const [selectedId, setSelectedId] = useState(firstRecord?.id ?? "__new");
  const [activeSection, setActiveSection] = useState<StudioSection>(initialForm.section);
  const [form, setForm] = useState<StudioForm>(() => initialForm);
  const [savedSnapshot, setSavedSnapshot] = useState<StudioForm | null>(() => firstRecord ? { ...initialForm } : null);
  const [bufferedDirty, setBufferedDirty] = useState(false);
  const [activeContent, setActiveContent] = useState<StudioContentKey>(initialContent);
  const [noteSearchOpen, setNoteSearchOpen] = useState(false);
  const [noteSearchQuery, setNoteSearchQuery] = useState("");
  const noteSearchInput = useRef<HTMLInputElement>(null);
  const noteSearchButton = useRef<HTMLButtonElement>(null);
  const [message, setMessage] = useState(
    embedded && firstRecord
      ? `Editing ${firstRecord.title}. Changes stay local until saved.`
      : embedded && initialSection
        ? `New ${initialSection === "setup" ? initialSetupGroup ?? "systems" : initialSection} record. Changes stay local until saved.`
        : "Studio edit mode. Changes stay local until you save."
  );
  const [localSaving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { setPublishState, archiveRefreshRequired, setArchiveRefreshRequired,
    refreshPendingChanges, publishing, refreshArchive: refreshSavedArchive } = useStudioPublishing();
  const saving = localSaving || publishing;
  const [drafts, setDrafts] = useState<StudioDraftMap>(() => readStudioDrafts());
  const bodyDraftRef = useRef(form.body);
  const activeSectionRef = useRef(activeSection);
  const draftsRef = useRef(drafts);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fileTargetRef = useRef<MediaTarget>("body");
  const formRef = useRef(form);
  const selectedIdRef = useRef(selectedId);
  const embeddedDraftRestoredRef = useRef(false);

  const closeNoteSearch = useCallback((restoreFocus = false) => {
    setNoteSearchOpen(false);
    setNoteSearchQuery("");
    if (restoreFocus) noteSearchButton.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => { onBusyChange?.(saving || uploading); }, [onBusyChange, saving, uploading]);

  const contents = useMemo(() => getStudioContents(form.section, form.setupGroup), [form.section, form.setupGroup]);
  const activeRecord = useMemo(() => toRecordPreview(form, bodyDraftRef.current), [form]);
  const suggestedTitle = useMemo(() => suggestedLogTitle(form), [form.section, form.originalId, form.title, form.body]);
  const hasUnsavedChanges = bufferedDirty || studioHasUnsavedChanges(form, savedSnapshot);
  const saveState: SaveState = localSaving ? "saving" : !form.originalId ? "new" : hasUnsavedChanges ? "unsaved" : "saved";
  const editorMessage = hasUnsavedChanges && /^Saved \d+ records? locally\./.test(message) ? "Unsaved changes since the last local save." : message;

  useEffect(() => {
    setStudioRecords(records);
  }, [records]);

  useEffect(() => {
    void refreshPendingChanges();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") void refreshPendingChanges();
    };

    const refreshOnFocus = () => { void refreshPendingChanges(); };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshPendingChanges]);

  useEffect(() => {
    if (!embedded || (!initialRecordId && !initialSection) || embeddedDraftRestoredRef.current) {
      return;
    }

    embeddedDraftRestoredRef.current = true;
    const draftKey = initialRecordId
      ? studioRecordDraftKey(initialRecordId)
      : studioDraftKey(initialForm, "__new", initialSection ?? "projects");
    const draft = !initialRecordId && initialSection === "setup"
      ? setupDraftForGroup(drafts, normalizeSetupGroup(initialForm.setupGroup))
      : drafts[draftKey];

    // Only a draft of this very version of the entry comes back. Older drafts (made before the entry was
    // saved again elsewhere) are set aside; drafts from before this check carry no base, so their date
    // has to match the entry's.
    if (draft && firstRecord && !draftMatchesRecord(draft, firstRecord)) {
      const next = { ...draftsRef.current };
      delete next[draftKey];
      draftsRef.current = next;
      writeStudioDrafts(next);
      setDrafts(next);
      setMessage(`An older unsaved draft for ${firstRecord.title} was set aside: the entry changed since it was written.`);
      return;
    }

    if (draft) {
      bodyDraftRef.current = draft.body;
      formRef.current = draft.form;
      selectedIdRef.current = initialRecordId ?? "__new";
      setForm(draft.form);
      setActiveSection(draft.form.section);
      setMessage(draft.form.title.trim() ? `Restored unsaved draft for ${draft.form.title}.` : "Restored unsaved draft.");
    }
  }, [drafts, embedded, initialRecordId, initialSection]);

  useEffect(() => {
    if (!embedded || !onExit) {
      return;
    }

    const returnToRecord = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving && !uploading && !event.defaultPrevented) {
        if (noteSearchOpen) {
          event.preventDefault();
          closeNoteSearch(true);
        } else onExit();
      }
    };

    document.addEventListener("keydown", returnToRecord);
    return () => document.removeEventListener("keydown", returnToRecord);
  }, [closeNoteSearch, embedded, noteSearchOpen, onExit, saving, uploading]);

  useEffect(() => {
    if (!contents.some((item) => item.key === activeContent)) {
      setActiveContent(contents[0]?.key ?? "overview");
    }
  }, [activeContent, contents]);

  useEffect(() => {
    activeSectionRef.current = activeSection;
  }, [activeSection]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  const storeDrafts = useCallback((change: (current: StudioDraftMap) => StudioDraftMap) => {
    const next = change(draftsRef.current);
    // Closing can unmount the editor before its next effect: retain the draft now.
    draftsRef.current = next;
    writeStudioDrafts(next);
    setDrafts(next);
  }, []);

  const cacheDraft = useCallback((nextForm: StudioForm, nextBody = bodyDraftRef.current, id = selectedIdRef.current) => {
    const key = studioDraftKey(nextForm, id, activeSectionRef.current);

    const savedId = nextForm.originalId || (id !== "__new" ? id : "");
    const saved = savedId ? studioRecordsRef.current.find((record) => record.id === savedId) : undefined;
    storeDrafts((current) => ({
      ...current,
      [key]: {
        body: nextBody,
        form: { ...nextForm, body: nextBody },
        updatedAt: Date.now(),
        base: current[key]?.base ?? (saved ? studioDraftBase(saved) : undefined)
      }
    }));
  }, [storeDrafts]);

  const update = useCallback(<Key extends keyof StudioForm>(key: Key, value: StudioForm[Key]) => {
    let next = { ...formRef.current, [key]: value };
    let nextBody = key === "body" && typeof value === "string" ? value : bodyDraftRef.current;

    if (key === "body" && typeof value === "string") {
      bodyDraftRef.current = value;
    }

    if (
      key === "setupGroup" &&
      typeof value === "string" &&
      formRef.current.section === "setup" &&
      isGeneratedSetupBody(bodyDraftRef.current)
    ) {
      nextBody = defaultStudioBody("setup", value);
      next = { ...next, body: nextBody };
      bodyDraftRef.current = nextBody;
    }

    formRef.current = next;
    setForm(next);
    cacheDraft(next, nextBody);
  }, [cacheDraft]);

  const updateArtworkFrame = useCallback<UpdateArtworkFrame>((frame) => {
    const next = { ...formRef.current, ...frame };
    formRef.current = next;
    setForm(next);
    cacheDraft(next);
  }, [cacheDraft]);

  const writeRecord = async (recordForm: StudioForm, recordBody: string) => {
    const response = await fetch("/api/studio/entry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...recordForm,
        body: recordBody
      })
    });
    const data = await readStudioResponse(response);

    if (!response.ok) {
      throw new StudioRequestError(data.error || "Save failed.", data.output);
    }

    if (!data.id || !data.path) {
      throw new StudioRequestError("Save response was missing record details.", data.output);
    }

    return { id: String(data.id), path: String(data.path), writtenAt: data.writtenAt, writtenOrder: data.writtenOrder, staticExported: data.staticExported !== false, warning: data.warning };
  };

  const save = async () => {
    if (saving || uploading) return;
    if ((inline || (formRef.current.section === "logs" && !formRef.current.originalId)) && !formRef.current.title.trim()) {
      setMessage("Give this entry a title before saving.");
      return;
    }
    if (inline && formRef.current.section === "setup") {
      if (formRef.current.setupGroup === "tools" && !validSetupShortcut(formRef.current.externalUrl)) {
        setMessage("Use a valid public HTTP or HTTPS link without login details.");
        return;
      }
      if (formRef.current.setupGroup === "systems" && setupSpecDraft(formRef.current.hardware, bodyDraftRef.current).rows.some(({ label, value }) => label.trim().length < 2 || !value.trim())) {
        setMessage("Complete or remove the unfinished spec before saving.");
        return;
      }
    }
    setSaving(true);
    setMessage("Writing record...");
    setPublishState({
      phase: "running",
      title: "Saving record",
      detail: "Writing MDX and refreshing static archive data."
    });

    let savedCount = 0;
    try {
      const currentForm = { ...formRef.current };
      const currentBody = bodyDraftRef.current;
      const currentKey = studioDraftKey(currentForm, selectedIdRef.current, activeSectionRef.current);
      const pendingDrafts = (inline ? [] : Object.entries(draftsRef.current))
        .filter(([key, draft]) => key.startsWith("record:") && key !== currentKey && draft.form.originalId)
        .map(([key, draft]) => ({ key, draft }));
      const writes = [{ key: currentKey, draft: { form: currentForm, body: currentBody }, current: true },
        ...pendingDrafts.map((item) => ({ ...item, current: false }))];
      let nextRecords = studioRecords;
      let exportRequired = false;

      for (const item of writes) {
        const body = noteInline.addNoteIds(item.draft.body, newNoteId);
        const data = await writeRecord(item.draft.form, body);
        const savedForm = { ...item.draft.form, body, id: data.id, originalId: data.id, writtenAt: data.writtenAt, writtenOrder: data.writtenOrder };
        savedCount += 1;
        exportRequired = !data.staticExported;
        setArchiveRefreshRequired(exportRequired);

        if (item.current) {
          formRef.current = savedForm;
          bodyDraftRef.current = body;
          selectedIdRef.current = data.id;
          setSelectedId(data.id);
          setForm(savedForm);
          setSavedSnapshot(savedForm);
          setBufferedDirty(false);
        }

        nextRecords = upsertStudioRecord(nextRecords, toRecordPreview(savedForm, body), item.draft.form.originalId || item.draft.form.id);
        setStudioRecords(nextRecords);
        onRecordsChange?.(nextRecords, selectedIdRef.current, { keepEditorOpen: inline });
        storeDrafts((current) => {
          const next = { ...current };
          delete next[item.key];
          delete next[studioRecordDraftKey(data.id)];
          const legacySetup = next["new:setup"];
          if (item.draft.form.section === "setup" && !item.draft.form.originalId && legacySetup &&
              normalizeSetupGroup(legacySetup.form.setupGroup) === item.draft.form.setupGroup) delete next["new:setup"];
          return next;
        });
      }
      setMessage(exportRequired ? "Records saved locally. Refresh the archive before publishing." : `Saved ${savedCount} record${savedCount === 1 ? "" : "s"} locally. Review pending changes when you're ready.`);
      setPublishState({
        phase: exportRequired ? "error" : "success",
        title: exportRequired ? "Saved locally; archive refresh needed" : "Records saved locally",
        detail: exportRequired ? "Your MDX changes are on disk. Use Refresh archive to retry the export without saving again." : "MDX and static archive data were refreshed. Review the pending list before publishing."
      });
    } catch (error) {
      const failure = error instanceof Error ? error.message : "Save failed.";
      const detail = savedCount ? `${savedCount} record${savedCount === 1 ? " was" : "s were"} saved. Remaining drafts are retained. ${failure}` : failure;
      setMessage(detail);
      setPublishState({
        phase: "error",
        title: savedCount ? "Some records saved" : "Save failed",
        detail,
        output: error instanceof StudioRequestError ? error.output : undefined
      });
    } finally {
      await refreshPendingChanges(true);
      setSaving(false);
    }
  };

  const deleteRecord = async () => {
    if (saving || uploading) return;
    if (!form.originalId || selectedId === "__new") {
      setMessage("Nothing saved yet, so there is no record file to delete.");
      return;
    }

    const confirmed = window.confirm(`This will delete "${form.title}" ${form.type.toLowerCase()} from Gestalt. Are you sure?`);

    if (!confirmed) {
      return;
    }

    setSaving(true);
    setMessage("Deleting record...");

    try {
      const response = await fetch("/api/studio/entry", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: form.originalId })
      });
      const data = await readStudioResponse(response);

      if (!response.ok) {
        throw new StudioRequestError(data.error || "Delete failed.", data.output);
      }

      const next = emptyForm(activeSection);
      bodyDraftRef.current = next.body;
      formRef.current = next;
      setSelectedId("__new");
      setForm(next);
      setSavedSnapshot(null);
      setBufferedDirty(false);
      setStudioRecords((current) => current.filter((record) => record.id !== form.originalId));
      const nextRecords = studioRecords.filter((record) => record.id !== form.originalId);
      const exportRequired = data.staticExported === false;
      onRecordsChange?.(nextRecords, null, { keepEditorOpen: exportRequired });
      storeDrafts((current) => {
        const updated = { ...current };
        delete updated[studioRecordDraftKey(form.originalId)];
        return updated;
      });
      setMessage(`Deleted ${data.id}. Review pending changes when you're ready.`);
      setArchiveRefreshRequired(exportRequired);
      setPublishState({
        phase: exportRequired ? "error" : "success",
        title: exportRequired ? "Deleted locally; archive refresh needed" : "Record deleted locally",
        detail: exportRequired ? "The record was removed from disk. Use Refresh archive to update the public preview without deleting again." : "The record file and static archive data were refreshed. Review the pending list before publishing."
      });
      await refreshPendingChanges(true);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Delete failed.";
      setMessage(detail);
      setPublishState({
        phase: "error",
        title: "Delete failed",
        detail,
        output: error instanceof StudioRequestError ? error.output : undefined
      });
    } finally {
      setSaving(false);
    }
  };

  const refreshArchive = async () => {
    setSaving(true);
    try {
      await refreshSavedArchive();
      setMessage(useStudioPublishing.getState().publishState?.detail || "Archive refresh finished.");
    } finally { setSaving(false); }
  };

  const chooseFiles = (target: MediaTarget) => {
    fileTargetRef.current = target;
    const input = fileInputRef.current;
    if (!input) return;
    const setupArtwork = formRef.current.section === "setup" && (target === "headerImage" || target === "iconImage");
    input.multiple = !setupArtwork;
    input.accept = setupArtwork ? "image/png,image/jpeg,image/webp,image/gif" : "image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm";
    input.click();
  };

  const uploadMediaFile = async (file: File) => {
    const payload = new FormData();
    payload.set("recordId", form.id || form.title || "draft");
    payload.set("file", file);

    const response = await fetch("/api/studio/media", {
      method: "POST",
      body: payload
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || `Upload failed for ${file.name}.`);
    }

    return {
      markdown: typeof data.markdown === "string" ? data.markdown : noteMediaMarkdown(String(data.path ?? "")),
      path: String(data.path ?? "")
    };
  };

  const importMediaFiles = async (files: FileList | File[], options: MediaImportOptions = {}) => {
    const list = Array.from(files);

    if (list.length === 0) {
      return [];
    }

    const imported: ImportedMedia[] = [];

    for (const file of list) {
      const original = await uploadMediaFile(file);

      if (options.noteDisplayThumbnails) {
        const displayFile = await createDisplayThumbnail(file);

        if (displayFile) {
          const display = await uploadMediaFile(displayFile);
          imported.push({
            displayPath: display.path,
            fullPath: original.path,
            markdown: noteMediaMarkdown(display.path, original.path),
            path: display.path
          });
          continue;
        }
      }

      imported.push(original);
    }

    return imported;
  };

  const uploadFiles = async (files: FileList | File[], target = fileTargetRef.current) => {
    const setupArtwork = formRef.current.section === "setup" && (target === "headerImage" || target === "iconImage");
    const list = Array.from(files);
    if (setupArtwork && list.length > 1) list.length = 1;

    if (list.length === 0) {
      return;
    }
    if (setupArtwork && !/\.(png|jpe?g|webp|gif)$/i.test(list[0].name)) {
      setMessage("Select a PNG, JPEG, WebP, or GIF image.");
      return;
    }

    setUploading(true);
    setMessage(`Importing ${list.length} media file${list.length === 1 ? "" : "s"}...`);

    try {
      const imported = await importMediaFiles(list, { noteDisplayThumbnails: target === "body" });
      const snippets = imported.map((item) => item.markdown);
      const firstPath = imported[0]?.path ?? "";

      if (target === "banner") {
        update("banner", firstPath);
      } else if (target === "headerImage") {
        update("headerImage", firstPath);
      } else if (target === "iconImage") {
        update("iconImage", firstPath);
      } else if (target === "samples" || target === "attachments") {
        const current = mediaListFromText(form[target]);
        const next = [...current, ...imported.map((item) => item.path)];
        update(target, mediaListToText(next));
      } else {
        const nextBody = `${bodyDraftRef.current.trim()}\n\n${snippets.join("\n")}\n`;
        bodyDraftRef.current = nextBody;
        update("body", nextBody);
      }

      setMessage(target === "body" ? "Media inserted into the body draft." : "Media assigned.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const uploadNoteMedia = async (files: FileList | File[]): Promise<string[]> => {
    const list = Array.from(files);

    if (list.length === 0) {
      return [];
    }

    setUploading(true);
    setMessage(`Importing ${list.length} note image${list.length === 1 ? "" : "s"}...`);

    try {
      const imported = await importMediaFiles(list, { noteDisplayThumbnails: true });
      setMessage("Media inserted into the note.");
      return imported.map((item) => item.markdown);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
      return [];
    } finally {
      setUploading(false);
    }
  };

  const optimizeNoteMedia = async (markdown: string): Promise<string> => {
    setUploading(true);
    setMessage("Generating display thumbnails...");

    try {
      const previousFullCount = countFullImageTokens(markdown);
      const nextMarkdown = await optimizeExistingNoteImages(markdown, uploadMediaFile);
      const generatedCount = Math.max(0, countFullImageTokens(nextMarkdown) - previousFullCount);

      setMessage(
        nextMarkdown === markdown
          ? "No large note images needed thumbnails."
          : `Generated ${generatedCount || 1} display thumbnail${generatedCount === 1 ? "" : "s"}.`
      );
      return nextMarkdown;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Thumbnail generation failed.");
      return markdown;
    } finally {
      setUploading(false);
    }
  };

  const retainBufferedDraft: RetainBufferedDraft = (field, value) => {
    cacheDraft({ ...form, [field]: value }, form.body, selectedId);
  };
  const headerFraming = form.headerImage && (form.section === "projects" || form.section === "games")
    ? <HeaderFraming frame={imageFraming.normalizeHeaderFrame(form)} onChange={updateArtworkFrame} /> : null;
  const titleAction = suggestedTitle ? (
    <button className="studio-use-note-title" type="button" disabled={saving || uploading} onClick={(event) => {
      const title = suggestedLogTitle({ ...formRef.current, body: bodyDraftRef.current });
      if (!title) return;
      const titleControl = event.currentTarget.closest(".record-heading, .studio-heading-content")?.querySelector<HTMLElement>(".inline-record-title, .studio-title-edit");
      update("title", title);
      titleControl?.focus({ preventScroll: true });
    }}>
      <Type size={16} aria-hidden="true" /><span>Use note title: <strong>{suggestedTitle}</strong></span>
    </button>
  ) : null;

  if (inline) {
    if (!supportsInlineEditing(form.section)) return null;
    const noteFiles = onNoteFileChange ? {
      record: activeRecord, file: noteFile, query: noteSearchQuery,
      onFileChange: (file: InlineNoteFile | null) => {
        if (file) closeNoteSearch();
        onNoteFileChange(file);
      }
    } : undefined;
    if (form.section === "setup") {
      const group = normalizeSetupGroup(form.setupGroup);
      const notes = <NoteStackEditor value={form.body} directory={group === "notes" && noteFiles ? { ...noteFiles, direct: true } : undefined}
        onCommit={(value) => update("body", value)} onMediaUpload={uploadNoteMedia} onOptimizeMedia={optimizeNoteMedia} />;
      return <>
        <input ref={fileInputRef} hidden type="file" onChange={(event) => event.target.files && uploadFiles(event.target.files)} onClick={(event) => { event.currentTarget.value = ""; }} />
        <InlineSetupLayout group={group} fields={form} image={group === "tools" ? form.iconImage || form.headerImage || form.banner : form.headerImage || form.banner}
          assignedImage={Boolean(group === "tools" ? form.iconImage : form.headerImage)} titleHint={`New ${defaultSetupType(group)}`}
          notes={group === "systems" ? <details><summary>Setup notes</summary>{notes}</details> : notes}
          busy={saving || uploading} isNew={!form.originalId} exportRequired={archiveRefreshRequired} message={editorMessage} saveState={saveState}
          onUpdate={update} onPick={chooseFiles} onDrop={uploadFiles} onClear={(field) => update(field, "")}
          onMove={(nextGroup) => {
            const previousType = formRef.current.type;
            onNoteFileChange?.(null);
            update("setupGroup", nextGroup);
            if (isDefaultSetupType(previousType)) update("type", defaultSetupType(nextGroup));
          }} onDelete={deleteRecord} onSave={save} onRead={() => onExit?.()} onRefresh={refreshArchive} onMessage={setMessage} />
      </>;
    }
    const parsedNotes = noteFiles ? parseStudioNotes(form.body) : [];
    const noteCount = parsedNotes.length;
    const directNote = form.section === "logs" && noteCount <= 1;
    const inlineContents = (form.section === "projects" ? [
      { key: "overview", label: "Overview" },
      { key: "notes", label: "Notes" },
      { key: "technical", label: "Technical Stack" },
      { key: "samples", label: "Samples" }
    ] : form.section === "logs" ? [
      { key: "notes", label: directNote ? "Note" : "Notes" },
      { key: "overview", label: "Details" },
      { key: "attachments", label: "Attachments" }
    ] : getStudioContents(form.section)) as Array<{ key: "overview" | "notes" | "attachments" | "technical" | "samples" | "recommendation"; label: string }>;
    const inlineContent = inlineContents.find((item) => item.key === activeContent)?.key ?? "overview";
    // Every picture the entry uses, in one strip: the header behind the title for every kind, a
    // game's cover, and a project's overview art (which the reader shows only without a header).
    const inlinePictures: InlinePicture[] = [
      { key: "header", label: "Header", hint: "Behind the entry title", image: form.headerImage,
        onPick: () => chooseFiles("headerImage"), onClear: () => update("headerImage", ""), framing: headerFraming },
      ...(form.section === "games" ? [{ key: "cover", label: "Cover", hint: form.steamAppId ? "Empty: Steam art is used" : "Dashboard, disk and overview art", image: form.banner,
        onPick: () => chooseFiles("banner"), onClear: () => update("banner", ""),
        framing: <ArtworkFraming banner={form.banner} frame={imageFraming.normalizeImageFrame(form)} onChange={updateArtworkFrame} /> }] : []),
      ...(form.section === "projects" ? [{ key: "art", label: "Overview art", hint: form.headerImage ? "Hidden while a header is set" : "Beside the overview", image: form.banner,
        onPick: () => chooseFiles("banner"), onClear: () => update("banner", ""),
        framing: form.headerImage ? undefined : <ArtworkFraming banner={form.banner} frame={imageFraming.normalizeImageFrame(form)} onChange={updateArtworkFrame} /> }] : [])
    ];
    const editingNotes = noteFiles && inlineContent === "notes" ? { ...noteFiles, direct: form.section === "logs" } : undefined;
    const writingNote = Boolean(editingNotes && (directNote || inlineNoteIndex(parsedNotes, noteFile) >= 0));
    const noteSearch = !writingNote && noteFiles && noteCount > 1
      ? <NoteFileSearch expanded={noteSearchOpen} query={noteSearchQuery} inputRef={noteSearchInput} buttonRef={noteSearchButton}
          onQueryChange={setNoteSearchQuery} onToggle={(open) => {
            if (!open) { closeNoteSearch(true); return; }
            setActiveContent("notes");
            onContentChange?.("notes");
            setNoteSearchOpen(true);
            window.requestAnimationFrame(() => noteSearchInput.current?.focus());
          }} />
      : undefined;
    return <>
      <input ref={fileInputRef} hidden type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
        onChange={(event) => event.target.files && uploadFiles(event.target.files)} onClick={(event) => { event.currentTarget.value = ""; }} />
      <InlineRecordLayout record={activeRecord} activeContent={inlineContent} contents={inlineContents} isNew={!form.originalId} busy={saving || uploading} message={editorMessage} titleAction={titleAction} saveState={saveState}
        writingNote={writingNote} noteSearch={noteSearch}
        pictures={inlinePictures}
        details={<InlineOverviewDetails form={form} record={activeRecord} onUpdate={update} />}
        exportRequired={archiveRefreshRequired} onUpdate={update}
        onContentChange={(key) => {
          onNoteFileChange?.(null);
          if (key !== "notes") closeNoteSearch();
          setActiveContent(key);
          onContentChange?.(key);
        }} onSave={save} onRefresh={refreshArchive}
        content={editingNotes ? <NoteStackEditor value={form.body} directory={editingNotes} onCommit={(value) => update("body", value)} onMediaUpload={uploadNoteMedia} onOptimizeMedia={optimizeNoteMedia} />
          : <StudioContent activeContent={inlineContent} form={form} record={activeRecord} uploading={uploading}
          onBodyCommit={(value) => update("body", value)} onFileDrop={uploadFiles} onFilePick={chooseFiles}
          onNoteMediaUpload={uploadNoteMedia} onOptimizeNoteMedia={optimizeNoteMedia} onDraftChange={setBufferedDirty} onRetainDraft={retainBufferedDraft} onFrameChange={updateArtworkFrame} onUpdate={update} />} />
    </>;
  }

  // Only in-place editing remains; the standalone Studio screens are retired.
  return null;
}

function noteMediaMarkdown(displayPath: string, fullPath = ""): string {
  if (!displayPath) {
    return "";
  }

  return fullPath && fullPath !== displayPath ? `![full=${fullPath}](${displayPath})` : `![](${displayPath})`;
}

function countFullImageTokens(markdown: string): number {
  return markdown.match(/\bfull=(?:\/|public\/)(?:media|images)\//g)?.length ?? 0;
}

function canThumbnailFile(file: File): boolean {
  return file.type.startsWith("image/") && !/image\/gif/i.test(file.type) && !/\.(gif|svg)$/i.test(file.name);
}

async function createDisplayThumbnail(file: File): Promise<File | null> {
  if (!canThumbnailFile(file)) {
    return null;
  }

  const image = await loadCanvasImage(file);

  if (!image.width || image.width <= noteDisplayMaxWidth && file.size <= noteDisplayMinBytes) {
    return null;
  }

  const scale = Math.min(1, noteDisplayMaxWidth / image.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));

  const context = canvas.getContext("2d", { alpha: true });

  if (!context) {
    return null;
  }

  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const webpBlob = await canvasToBlob(canvas, "image/webp", 0.82);
  const blob = webpBlob ?? await canvasToBlob(canvas, "image/jpeg", 0.84);

  if (!blob) {
    return null;
  }

  const extension = blob.type === "image/webp" ? "webp" : "jpg";
  const baseName = file.name.replace(/\.[^.]+$/, "");

  return new File([blob], `${baseName}-display.${extension}`, { type: blob.type, lastModified: Date.now() });
}

async function loadCanvasImage(file: File): Promise<HTMLImageElement> {
  const imageUrl = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.decoding = "async";
    image.src = imageUrl;

    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    });

    return image;
  } finally {
    URL.revokeObjectURL(imageUrl);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

async function optimizeExistingNoteImages(
  markdown: string,
  uploadMediaFile: (file: File) => Promise<{ markdown: string; path: string }>
): Promise<string> {
  const matches = [...markdown.matchAll(/!\[(.*?)]\((.*?)\)/g)].filter((match) => {
    const alt = match[1];
    const src = match[2];

    return !/\|\s*full=/i.test(`|${alt}`) && !/\.(gif|svg|mp4|webm)$/i.test(src);
  });

  if (!matches.length) {
    return markdown;
  }

  let nextMarkdown = markdown;
  let offset = 0;

  for (const match of matches) {
    const source = match[2];

    try {
      const response = await fetch(mediaFetchUrl(source));

      if (!response.ok) {
        continue;
      }

      const blob = await response.blob();
      const filename = source.split("/").at(-1) || "note-image";
      const file = new File([blob], filename, { type: blob.type || "image/jpeg" });
      const displayFile = await createDisplayThumbnail(file);

      if (!displayFile) {
        continue;
      }

      const display = await uploadMediaFile(displayFile);
      const rawAlt = match[1];
      const parts = rawAlt.split("|").map((part) => part.trim()).filter(Boolean);
      const captionOffset = parts[0] && !isStudioMediaToken(parts[0]) ? 1 : 0;
      const nextParts = [
        ...parts.slice(0, captionOffset),
        `full=${normalizeStudioFullSource(source)}`,
        ...parts.slice(captionOffset)
      ];
      const replacement = `![${nextParts.join(" | ")}](${display.path})`;
      const start = (match.index ?? 0) + offset;
      const end = start + match[0].length;

      nextMarkdown = `${nextMarkdown.slice(0, start)}${replacement}${nextMarkdown.slice(end)}`;
      offset += replacement.length - match[0].length;
    } catch {
      // Keep the original image syntax when a local media item cannot be read.
    }
  }

  return nextMarkdown;
}

function mediaFetchUrl(source: string): string {
  if (/^(?:https?:|data:|blob:|\/)/i.test(source)) {
    return source;
  }

  if (source.startsWith("public/")) {
    return `/${source.slice("public/".length)}`;
  }

  return source;
}

function normalizeStudioFullSource(source: string): string {
  if (source.startsWith("public/media/")) {
    return `/${source.slice("public/".length)}`;
  }

  if (source.startsWith("public/images/")) {
    return `/${source.slice("public/".length)}`;
  }

  return source;
}

function StudioContent({
  activeContent,
  form,
  onBodyCommit,
  onDraftChange,
  onRetainDraft,
  onFrameChange,
  onFileDrop,
  onFilePick,
  onNoteMediaUpload,
  onOptimizeNoteMedia,
  onUpdate,
  record,
  uploading
}: {
  activeContent: StudioContentKey;
  form: StudioForm;
  onBodyCommit: (value: string) => void;
  onDraftChange: (dirty: boolean) => void;
  onRetainDraft: RetainBufferedDraft;
  onFrameChange: UpdateArtworkFrame;
  onFileDrop: (files: FileList | File[], target?: MediaTarget) => void;
  onFilePick: (target: MediaTarget) => void;
  onNoteMediaUpload: (files: FileList | File[]) => Promise<string[]>;
  onOptimizeNoteMedia: (markdown: string) => Promise<string>;
  onUpdate: <Key extends keyof StudioForm>(key: Key, value: StudioForm[Key]) => void;
  record: RecordEntry;
  uploading: boolean;
}) {
  if (activeContent === "samples" || activeContent === "attachments") {
    const target = activeContent;
    const paths = mediaListFromText(form[target]);

    return (
      <section className="studio-content-terminal">
        <div className="terminal-title">// {activeContent === "samples" ? "SAMPLES" : "ATTACHMENTS"}</div>
        <DropZone
          description="Images and videos are copied into public/media/records and appended to this media list."
          uploading={uploading}
          onDrop={(files) => onFileDrop(files, target)}
          onPick={() => onFilePick(target)}
        />
        <MediaPathList
          paths={paths}
          onRemove={(pathToRemove) => onUpdate(target, mediaListToText(paths.filter((path) => path !== pathToRemove)))}
        />
      </section>
    );
  }

  if (activeContent === "technical") {
    return (
      <section className="studio-content-terminal">
        <div className="terminal-title">// TECHNICAL STACK</div>
        <StackEditor value={form.technicalStack} onChange={(value) => onUpdate("technicalStack", value)} />
      </section>
    );
  }

  if (activeContent === "hardware") {
    const detailLabel = setupDetailsLabel(form.setupGroup);

    return (
      <section className="studio-content-terminal">
        <div className="terminal-title">// {detailLabel.toUpperCase()}</div>
        <BufferedBodyEditor key={`${form.originalId || form.section}:hardware`} label={detailLabel} value={form.hardware} onDraftChange={onDraftChange} onRetainDraft={(value) => onRetainDraft("hardware", value)} onCommit={(value) => onUpdate("hardware", value)} />
      </section>
    );
  }

  if (activeContent === "recommendation") {
    return (
      <section className="studio-content-terminal">
        <div className="terminal-title">// RECOMMENDATION</div>
        <div className="studio-inline-grid">
          <InlineField label="Status" value={form.status} onChange={(value) => onUpdate("status", value)} />
          <InlineField label="Completion" type="number" value={String(form.progress)} onChange={(value) => onUpdate("progress", Number(value))} />
        </div>
        <div className="status-grid">
          <div className="status-cell"><span>STATUS</span><strong>{form.status}</strong></div>
          <div className="status-cell"><span>PROGRESS</span><strong>{form.progress}%</strong></div>
        </div>
        <BufferedBodyEditor key={`${form.originalId || form.section}:recommendation`} label="Recommendation Text" value={form.recommendation} onDraftChange={onDraftChange} onRetainDraft={(value) => onRetainDraft("recommendation", value)} onCommit={(value) => onUpdate("recommendation", value)} />
      </section>
    );
  }

  if (activeContent === "notes") {
    return (
      <section className="studio-content-terminal">
        <div className="terminal-title">// NOTES</div>
        <NoteStackEditor value={form.body} onCommit={onBodyCommit} onMediaUpload={onNoteMediaUpload} onOptimizeMedia={onOptimizeNoteMedia} />
      </section>
    );
  }

  if (form.section === "setup") {
    return (
      <SetupOverviewEditor
        form={form}
        uploading={uploading}
        onFileDrop={onFileDrop}
        onFilePick={onFilePick}
        onUpdate={onUpdate}
      />
    );
  }

  return (
    <section className="studio-content-terminal">
      <div className="terminal-title">// OVERVIEW</div>
      {form.section === "projects" && !form.headerImage ? <button className="studio-artwork-reset" type="button" onClick={() => onFilePick("banner")}><ImagePlus size={15} aria-hidden="true" />{form.banner ? "Change overview image" : "Add overview image"}</button> : null}
      {form.section === "games" || (form.section === "projects" && !form.headerImage) ? <ArtworkFraming banner={form.banner} frame={imageFraming.normalizeImageFrame(form)} onChange={onFrameChange} /> : null}
      {form.section === "logs" ? (
        <>
          <div className="studio-generated-overview">
            <span>GENERATED FROM LATEST NOTE</span>
            <p>{recordDisplaySummary(record)}</p>
            <small>A manual summary of 22 or more words replaces this excerpt.</small>
          </div>
          <details className="studio-manual-overview">
            <summary>Manual overview (optional)</summary>
            <label className="studio-textarea-field">
              Summary
              <textarea value={form.summary.toLowerCase() === "no summary recorded." ? "" : form.summary} onChange={(event) => onUpdate("summary", event.target.value || "No summary recorded.")} />
            </label>
          </details>
        </>
      ) : (
        <>
          <label className="studio-textarea-field">
            Summary
            <textarea value={form.summary} onChange={(event) => onUpdate("summary", event.target.value)} />
          </label>
          <div className="studio-progress-edit">
            <span>Current Progress</span>
            <input type="range" min="0" max="100" value={form.progress} onChange={(event) => onUpdate("progress", Number(event.target.value))} />
            <strong>{record.progress}%</strong>
          </div>
          <MilestoneEditor key={`${form.originalId || form.section}:milestones`} value={form.milestones} onChange={(value) => onUpdate("milestones", value)} />
        </>
      )}
    </section>
  );
}

function SetupOverviewEditor({
  form,
  onFileDrop,
  onFilePick,
  onUpdate,
  uploading
}: {
  form: StudioForm;
  onFileDrop: (files: FileList | File[], target?: MediaTarget) => void;
  onFilePick: (target: MediaTarget) => void;
  onUpdate: <Key extends keyof StudioForm>(key: Key, value: StudioForm[Key]) => void;
  uploading: boolean;
}) {
  const setupGroup = normalizeSetupGroup(form.setupGroup);
  const mediaTarget: Extract<MediaTarget, "headerImage" | "iconImage"> | null = setupGroup === "tools" ? "iconImage" : setupGroup === "peripherals" ? "headerImage" : null;
  const mediaPath = mediaTarget === "iconImage" ? form.iconImage : mediaTarget === "headerImage" ? form.headerImage : "";
  const mediaLabel = setupGroup === "tools" ? "Shortcut Icon" : setupGroup === "peripherals" ? "Peripheral Photo" : "";
  const mediaDescription = setupGroup === "tools"
    ? "Drop the app icon here. This is what appears in the Tools desktop grid."
    : "Drop the main device photo here. This becomes the expandable peripheral thumbnail.";

  return (
    <section className="studio-content-terminal studio-setup-overview">
      <div className="terminal-title">// SETUP OVERVIEW</div>
      <label className="studio-textarea-field">
        Summary
        <textarea value={form.summary} onChange={(event) => onUpdate("summary", event.target.value)} />
      </label>
      {mediaTarget ? (
        <div className="studio-setup-media-field">
          <div className="studio-setup-media-head">
            <span>{mediaLabel}</span>
            {mediaPath ? <button type="button" onClick={() => onUpdate(mediaTarget, "")}>Clear</button> : null}
          </div>
          <DropZone
            description={mediaDescription}
            uploading={uploading}
            onDrop={(files) => onFileDrop(files, mediaTarget)}
            onPick={() => onFilePick(mediaTarget)}
          />
          {mediaPath ? (
            <MediaPathList paths={[mediaPath]} onRemove={() => onUpdate(mediaTarget, "")} />
          ) : null}
        </div>
      ) : (
        <p className="studio-setup-note">Systems use Hardware for specs. Notes use the Notes page. No extra media is required here.</p>
      )}
    </section>
  );
}

// The part of the in-place Overview that belongs to the kind of entry: a project's summary and
// progress, a game's shelf, Steam ID, summary and progress, or a log's generated summary.
function InlineOverviewDetails({ form, record, onUpdate }: { form: StudioForm; record: RecordEntry; onUpdate: StudioUpdate }) {
  const label = form.section === "games" ? "Game" : form.section === "logs" ? "Log" : "Project";
  if (form.section === "logs") {
    return <section className="inline-editor-block inline-details" aria-label={label}>
      <header className="inline-editor-block-head"><span>{label}</span></header>
      <div className="studio-generated-overview">
        <span>GENERATED FROM LATEST NOTE</span>
        <p>{recordDisplaySummary(record)}</p>
        <small>A manual summary of 22 or more words replaces this excerpt.</small>
      </div>
      <details className="studio-manual-overview">
        <summary>Manual overview (optional)</summary>
        <label className="studio-textarea-field">
          Summary
          <textarea value={form.summary.toLowerCase() === "no summary recorded." ? "" : form.summary} onChange={(event) => onUpdate("summary", event.target.value || "No summary recorded.")} />
        </label>
      </details>
    </section>;
  }
  if (form.section === "broadcasts") return <section className="inline-editor-block inline-details" aria-label={label}>
    <header className="inline-editor-block-head"><span>{label}</span></header>
    <BroadcastControls form={form} onUpdate={onUpdate} />
    <label className="studio-textarea-field">
      Summary
      <textarea value={form.summary} onChange={(event) => onUpdate("summary", event.target.value)} />
    </label>
  </section>;
  return <section className="inline-editor-block inline-details" aria-label={label}>
    <header className="inline-editor-block-head"><span>{label}</span></header>
    {form.section === "games" ? <GameShelfControls form={form} onUpdate={onUpdate} /> : null}
    <label className="studio-textarea-field">
      Summary
      <textarea value={form.summary} onChange={(event) => onUpdate("summary", event.target.value)} />
    </label>
    <div className="studio-progress-edit">
      <span>Current Progress</span>
      <input type="range" min="0" max="100" value={form.progress} onChange={(event) => onUpdate("progress", Number(event.target.value))} />
      <strong>{form.progress}%</strong>
    </div>
    <MilestoneEditor key={`${form.originalId || form.section}:milestones`} value={form.milestones} onChange={(value) => onUpdate("milestones", value)} />
  </section>;
}

// A broadcast's signal: its band (which also sets the record type), origin year, episodes for a
// serial (seen / total, or just seen), and the signal quality out of 10, kept for when it is recovered.
function BroadcastControls({ form, onUpdate }: { form: StudioForm; onUpdate: StudioUpdate }) {
  const kind = form.broadcastKind === "serial" ? "serial" : "feature";
  const receiving = broadcasts.stateOf({ status: form.status }) === "receiving";
  return <div className="inline-game-shelf inline-broadcast-fields">
    <label className="studio-placement-field">Band
      <span className="studio-select-control">
        <select aria-label="Band" value={kind} onChange={(event) => {
          const next = event.target.value === "serial" ? "serial" : "feature";
          onUpdate("broadcastKind", next);
          onUpdate("type", next === "serial" ? "Serial" : "Feature");
        }}>
          <option value="feature">Features · film</option>
          <option value="serial">Serials · series</option>
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </span>
    </label>
    <InlineField label="Origin year" placeholder="2004" value={form.year} onChange={(value) => onUpdate("year", value.replace(/\D/g, "").slice(0, 4))} />
    {kind === "serial" ? <InlineField label="Season or arc" placeholder="2, or Egghead" value={form.season} onChange={(value) => onUpdate("season", value.replace(/[\u0000-\u001f"<>]/g, "").slice(0, 40))} /> : null}
    {kind === "serial" ? <InlineField label="Episodes (seen / total)" placeholder="12 / 24" value={form.episodes} onChange={(value) => onUpdate("episodes", value)} /> : null}
    <InlineField label={receiving ? "Signal quality / 10 (shows once off Receiving)" : "Signal quality / 10"} placeholder={receiving ? "pending" : "8"} value={form.rating} onChange={(value) => onUpdate("rating", value.replace(/[^\d.]/g, "").slice(0, 4))} />
  </div>;
}

// A game's shelf as one choice, so where it is filed and whether it counts as active can't disagree:
// Session Logs (active, inactive or following its status) or Past Logs.
function GameShelfControls({ form, onUpdate }: { form: StudioForm; onUpdate: StudioUpdate }) {
  const placement = gameLogPlacement(form);
  const shelf = placement === "past" ? "past" : form.gameActivity || "status";
  return <div className="inline-game-shelf">
    <label className="studio-placement-field">Shelf
      <span className="studio-select-control">
        <select aria-label="Shelf" value={shelf} onChange={(event) => {
          const next = event.target.value;
          onUpdate("gamePlacement", next === "past" ? "past" : "session");
          onUpdate("gameActivity", next === "active" ? "active" : next === "inactive" ? "inactive" : "");
        }}>
          <option value="active">Session Logs · active</option>
          <option value="inactive">Session Logs · inactive</option>
          <option value="status">Session Logs · from status ({form.status})</option>
          <option value="past">Past Logs</option>
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </span>
    </label>
    <InlineField label="Steam App ID" value={form.steamAppId} onChange={(value) => onUpdate("steamAppId", value)} />
  </div>;
}

function StackEditor({ onChange, value }: { onChange: (value: string) => void; value: string }) {
  return (
    <label className="studio-textarea-field">
      Stack Items
      <textarea
        value={value}
        placeholder={"Next.js App Router\nTypeScript\nMDX records"}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function NoteStackEditor({
  onCommit,
  onMediaUpload,
  onOptimizeMedia,
  directory,
  value
}: {
  onCommit: (value: string) => void;
  onMediaUpload: (files: FileList | File[]) => Promise<string[]>;
  onOptimizeMedia?: (markdown: string) => Promise<string>;
  directory?: { record: RecordEntry; file: InlineNoteFile | null; query: string; direct?: boolean; onFileChange: (file: InlineNoteFile | null) => void };
  value: string;
}) {
  const initialParts = useMemo(() => splitStudioUpdateIndex(value), [value]);
  const [storedNotes, setNotes] = useState<StudioNote[]>(() => parseStudioNotes(value));
  const [updateIndex, setUpdateIndex] = useState(initialParts.updateIndex);
  const [openIndex, setOpenIndex] = useState(0);
  const direct = directory?.direct && storedNotes.length <= 1;
  const notes = direct && storedNotes.length === 0 ? [{ title: "", body: "" }] : storedNotes;
  const focusedIndex = direct ? 0 : directory ? inlineNoteIndex(notes, directory.file) : -1;
  const directoryRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const returnToFileRef = useRef(-1);
  const [optimizingIndex, setOptimizingIndex] = useState<number | null>(null);
  const lastSerializedRef = useRef("");
  const noteSelectionsRef = useRef<Record<number, { end: number; start: number }>>({});
  const noteInputsRef = useRef<Record<number, HTMLTextAreaElement | null>>({});
  const pendingFormatRef = useRef<{ index: number; start: number; end: number; scrollTop: number } | null>(null);
  const [formatMessage, setFormatMessage] = useState<{ index: number; text: string } | null>(null);
  const [linkDraft, setLinkDraft] = useState<{ index: number; start: number; end: number; url: string; body: string } | null>(null);

  useLayoutEffect(() => {
    if (focusedIndex >= 0) {
      const input = titleInputRef.current;
      const layout = input?.closest<HTMLElement>(".record-layout");
      if (layout) layout.scrollTop = 0;
      input?.focus({ preventScroll: true });
    } else if (returnToFileRef.current >= 0) {
      directoryRef.current?.querySelector<HTMLElement>(`[data-note-file-index="${returnToFileRef.current}"]`)?.focus();
      returnToFileRef.current = -1;
    }
  }, [focusedIndex]);

  useLayoutEffect(() => {
    const pending = pendingFormatRef.current;
    if (!pending) return;
    pendingFormatRef.current = null;
    const input = noteInputsRef.current[pending.index];
    if (!input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(pending.start, pending.end);
    input.scrollTop = pending.scrollTop;
    noteSelectionsRef.current[pending.index] = { start: pending.start, end: pending.end };
  }, [notes]);

  useEffect(() => {
    if (value === lastSerializedRef.current) {
      return;
    }

    const parts = splitStudioUpdateIndex(value);
    setNotes(parseStudioNotes(value));
    setUpdateIndex(parts.updateIndex);
    setOpenIndex(0);
    setLinkDraft(null);
    setFormatMessage(null);
  }, [value]);

  const commitNotes = (nextNotes: StudioNote[]) => {
    const identifiedNotes = nextNotes.map((note) => note.id ? note : { ...note, id: newNoteId() });
    const serialized = serializeStudioNotes(directory
      ? identifiedNotes.map((note) => note.title.trim() ? note : { ...note, title: "Untitled note" })
      : identifiedNotes, updateIndex);

    lastSerializedRef.current = serialized;
    setNotes(identifiedNotes);
    onCommit(serialized);
  };

  const addNote = () => {
    setLinkDraft(null);
    const title = new Date().toLocaleDateString("en-GB").replaceAll("/", " / ") + " - New Note";
    const note = { title, body: "", id: newNoteId() };
    commitNotes([note, ...storedNotes]);
    directory?.onFileChange({ index: 0, id: note.id, title });
    setOpenIndex(0);
    if (direct) window.requestAnimationFrame(() => titleInputRef.current?.focus());
  };

  const updateNote = (index: number, key: "title" | "body", nextValue: string) => {
    const nextNotes = [...notes];
    const note = nextNotes[index];
    const id = directory ? note.id ?? newNoteId() : note.id;
    nextNotes[index] = { ...note, [key]: nextValue, id };
    const file = directory?.file;
    if (file && !file.id) directory?.onFileChange({ index, id, title: file.title });
    commitNotes(nextNotes);
  };

  const insertIntoNote = (index: number, markdown: string, cursorPosition: number) => {
    const note = notes[index];
    const insert = `\n\n${markdown.trim()}\n\n`;
    const nextBody = `${note.body.slice(0, cursorPosition)}${insert}${note.body.slice(cursorPosition)}`.replace(/\n{5,}/g, "\n\n\n");

    updateNote(index, "body", nextBody.trim());
    setOpenIndex(index);
  };

  const formatNote = (index: number, format: NoteFormat) => {
    const input = noteInputsRef.current[index];
    if (!input) return;
    const result = formatNoteSelection(notes[index].body, input.selectionStart, input.selectionEnd, format);
    setFormatMessage("error" in result && result.error ? { index, text: result.error } : null);
    if ("error" in result && result.error) return;
    if (result.body === notes[index].body) return;
    pendingFormatRef.current = { index, start: result.start, end: result.end, scrollTop: input.scrollTop };
    updateNote(index, "body", result.body);
  };

  const addLink = () => {
    if (!linkDraft) return;
    const { index, start, end, url } = linkDraft;
    const input = noteInputsRef.current[index];
    if (!input) return;
    if (notes[index]?.body !== linkDraft.body) {
      setFormatMessage({ index, text: "The note changed while adding this link. Cancel and select the text again." });
      return;
    }
    const result = insertNoteLink(notes[index].body, start, end, url);
    if (result.error) {
      setFormatMessage({ index, text: result.error });
      return;
    }
    setFormatMessage(null);
    setLinkDraft(null);
    pendingFormatRef.current = { index, start: result.start, end: result.end, scrollTop: input.scrollTop };
    updateNote(index, "body", result.body);
  };

  const addMediaIntoNote = async (files: FileList | File[], index: number, cursorPosition: number) => {
    if (!files.length) return;
    const snippets = await onMediaUpload(files);

    if (snippets.length > 0) {
      insertIntoNote(index, snippets.join("\n"), cursorPosition);
    }
  };

  const applyMediaToken = (index: number, token: string) => {
    const note = notes[index];
    const matches = [...note.body.matchAll(/!\[(.*?)]\((.*?)\)/g)];
    const selection = noteSelectionsRef.current[index] ?? { start: note.body.length, end: note.body.length };
    const selectedMatch = matches.find((match) => {
      const start = match.index ?? -1;
      const end = start + match[0].length;

      if (selection.start === selection.end) {
        return selection.start >= start && selection.start <= end;
      }

      return selection.start < end && selection.end > start;
    });
    const previousMatch = matches.filter((match) => (match.index ?? 0) <= selection.start).at(-1);
    const targetMatch = selectedMatch ?? previousMatch ?? matches.at(-1);

    if (!targetMatch || targetMatch.index === undefined) {
      return;
    }

    const [fullMatch, rawAlt, src] = targetMatch;
    const parts = rawAlt.split("|").map((part) => part.trim()).filter(Boolean);
    const normalized = token.toLowerCase();
    const nextParts = mediaPartsWithToken(parts, normalized);
    const nextMarkdown = `![${nextParts.join(" | ")}](${src})`;
    const nextBody = `${note.body.slice(0, targetMatch.index)}${nextMarkdown}${note.body.slice(targetMatch.index + fullMatch.length)}`;

    updateNote(index, "body", nextBody);
  };

  const optimizeMedia = async (index: number) => {
    if (!onOptimizeMedia) {
      return;
    }

    setOptimizingIndex(index);
    const nextBody = await onOptimizeMedia(notes[index].body);
    setOptimizingIndex(null);

    if (nextBody !== notes[index].body) {
      updateNote(index, "body", nextBody);
      setOpenIndex(index);
    }
  };

  const removeNote = (index: number) => {
    if (directory && !window.confirm("Remove this note from the draft? This becomes permanent when you save the record.")) return;
    setLinkDraft(null);
    setFormatMessage(null);
    const nextNotes = notes.filter((_, noteIndex) => noteIndex !== index);
    commitNotes(nextNotes);
    directory?.onFileChange(null);
    setOpenIndex(Math.max(0, Math.min(openIndex, nextNotes.length - 1)));
  };

  if (directory && focusedIndex < 0) return <div className="inline-note-files" ref={directoryRef}>
    <RecordNoteFiles record={directory.record} query={directory.query} notes={notes} onOpen={(index) => {
      setLinkDraft(null);
      setFormatMessage(null);
      directory.onFileChange({ index, id: notes[index].id, title: notes[index].title });
    }} action={<button type="button" className="inline-note-tool inline-new-note" onClick={addNote}><Plus size={16} aria-hidden="true" />New Note</button>} />
  </div>;

  const visibleIndices = directory ? [focusedIndex] : notes.map((_, index) => index);
  return (
    <div className={directory ? "studio-note-editor inline-note-writer" : "studio-note-editor"}>
      {directory ? <div className="inline-note-writer-tools">
        {direct ? <button type="button" className="inline-note-tool" onClick={addNote}><Plus size={16} aria-hidden="true" />New Note</button> : <button type="button" className="inline-note-tool" onClick={() => {
          returnToFileRef.current = focusedIndex;
          directory.onFileChange(null);
        }}><ArrowLeft size={16} aria-hidden="true" />Notes</button>}
        {storedNotes.length ? <button type="button" className="inline-note-tool" aria-label="Remove note" title="Remove note" onClick={() => removeNote(focusedIndex)}><Trash2 size={16} aria-hidden="true" /></button> : null}
      </div> : <div className="studio-note-editor-head">
        <span>{notes.length} {notes.length === 1 ? "note" : "notes"}</span>
        <button type="button" onClick={addNote}>+ Note</button>
      </div>}
      {notes.length > 0 ? (
        visibleIndices.map((index) => {
          const note = notes[index];
          return <article className={directory ? "studio-content-terminal studio-note-edit inline-note-panel" : openIndex === index ? "studio-note-edit is-open" : "studio-note-edit"} key={`note-${index}`}>
            {directory ? <>
              <input ref={titleInputRef} className="inline-note-title" aria-label="Note title" placeholder="Untitled note" value={note.title} onChange={(event) => updateNote(index, "title", event.target.value)} />
              <input ref={mediaInputRef} hidden type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm" onChange={(event) => {
                const files = Array.from(event.target.files ?? []);
                event.target.value = "";
                void addMediaIntoNote(files, index, noteInputsRef.current[index]?.selectionStart ?? note.body.length);
              }} />
            </> : <div className="studio-note-row">
              <button
                className="studio-note-toggle"
                type="button"
                aria-expanded={openIndex === index}
                onClick={() => setOpenIndex(openIndex === index ? -1 : index)}
              >
                {openIndex === index ? "Collapse" : "Open"}
              </button>
              <input aria-label="Note title" value={note.title} onChange={(event) => updateNote(index, "title", event.target.value)} />
              <button type="button" onClick={() => removeNote(index)}>Remove</button>
            </div>}
            {directory || openIndex === index ? (
              <>
                {!directory ? <p className="studio-note-hint">Drop screenshots inside the note body to insert them at the cursor.</p> : null}
                <div className="studio-note-format-tools" role="group" aria-label="Note formatting">
                  {([
                    { format: "bold", label: "Bold", Icon: Bold },
                    { format: "italic", label: "Italic", Icon: Italic },
                    { format: "code", label: "Inline code", Icon: Code },
                    { format: "heading1", label: "Heading 1", Icon: Heading1 },
                    { format: "heading", label: "Heading 2", Icon: Heading2 },
                    { format: "subheading", label: "Heading 3", Icon: Heading3 },
                    { format: "list", label: "Bullet list", Icon: List },
                    { format: "quote", label: "Quote", Icon: Quote }
                  ] as const).map(({ format, label, Icon }) => (
                    <button type="button" key={format} aria-label={label} title={label} onMouseDown={(event) => event.preventDefault()} onClick={() => formatNote(index, format)}>
                      <Icon size={17} aria-hidden="true" />
                    </button>
                  ))}
                  <button type="button" aria-label="Add link" title="Add link" onMouseDown={(event) => event.preventDefault()} onClick={() => {
                    const input = noteInputsRef.current[index];
                    if (!input) return;
                    setFormatMessage(null);
                    setLinkDraft({ index, start: input.selectionStart, end: input.selectionEnd, url: "", body: notes[index].body });
                  }}><Link size={17} aria-hidden="true" /></button>
                  {directory ? <button type="button" aria-label="Add media" title="Add media" onClick={() => mediaInputRef.current?.click()}><ImagePlus size={17} aria-hidden="true" /></button> : null}
                </div>
                {linkDraft?.index === index ? (
                  <div className="studio-note-link-editor">
                    <input autoFocus type="url" aria-label="Link destination" placeholder="https://" value={linkDraft.url} onChange={(event) => setLinkDraft({ ...linkDraft, url: event.target.value })} onKeyDown={(event) => {
                      if (event.key === "Enter") { event.preventDefault(); addLink(); }
                      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setLinkDraft(null); noteInputsRef.current[index]?.focus({ preventScroll: true }); }
                    }} />
                    <button type="button" aria-label="Insert link" title="Insert link" onClick={addLink}><Check size={17} aria-hidden="true" /></button>
                    <button type="button" aria-label="Cancel link" title="Cancel link" onClick={() => { setLinkDraft(null); setFormatMessage(null); noteInputsRef.current[index]?.focus({ preventScroll: true }); }}><X size={17} aria-hidden="true" /></button>
                  </div>
                ) : null}
                {formatMessage?.index === index ? <p className="studio-note-format-message" role="status">{formatMessage.text}</p> : null}
                {!directory || note.body.includes("![") ? <div className="studio-note-media-tools" aria-label="Apply style to the last image in this note">
                  {["wide", "banner", "small", "top", "bottom", "contain", "no-caption"].map((token) => (
                    <button
                      type="button"
                      key={token}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => applyMediaToken(index, token)}
                    >
                      {token}
                    </button>
                  ))}
                  {onOptimizeMedia ? (
                    <button type="button" disabled={optimizingIndex === index} onMouseDown={(event) => event.preventDefault()} onClick={() => optimizeMedia(index)}>
                      {optimizingIndex === index ? "working" : "display thumbs"}
                    </button>
                  ) : null}
                </div> : null}
                <textarea
                  ref={(element) => { noteInputsRef.current[index] = element; }}
                  aria-label={directory ? "Note body" : `${note.title} body`}
                  value={note.body}
                  onChange={(event) => updateNote(index, "body", event.target.value)}
                  onSelect={(event) => {
                    noteSelectionsRef.current[index] = {
                      end: event.currentTarget.selectionEnd,
                      start: event.currentTarget.selectionStart
                    };
                  }}
                  onKeyDown={(event) => {
                    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
                    const key = event.key.toLowerCase();
                    if (key === "b" || key === "i") {
                      event.preventDefault();
                      event.stopPropagation();
                      formatNote(index, key === "b" ? "bold" : "italic");
                    }
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    void addMediaIntoNote(event.dataTransfer.files, index, event.currentTarget.selectionStart);
                  }}
                />
              </>
            ) : null}
          </article>;
        })
      ) : (
        <p className="studio-empty-note">No notes yet.</p>
      )}
    </div>
  );
}

function isStudioMediaToken(value: string): boolean {
  const normalized = value.toLowerCase();

  return normalized.startsWith("full=") || ["wide", "banner", "small", "left", "right", "center", "top", "bottom", "crop", "contain", "no-caption"].includes(normalized);
}

function mediaPartsWithToken(parts: string[], token: string): string[] {
  const tokenGroups = [
    ["wide", "banner", "small"],
    ["left", "right", "center"],
    ["top", "bottom"],
    ["crop", "contain"]
  ];
  const tokenGroup = tokenGroups.find((group) => group.includes(token)) ?? [token];
  const existing = parts.filter((part) => {
    const normalized = part.toLowerCase();

    if (token === "no-caption") {
      return normalized !== "no-caption" && isStudioMediaToken(part);
    }

    return !tokenGroup.includes(normalized) && normalized !== token;
  });

  if (token === "no-caption") {
    return ["no-caption", ...existing];
  }

  return [...existing, token];
}

function MilestoneEditor({ onChange, value }: { onChange: (value: string) => void; value: string }) {
  const lastSerializedRef = useRef<string | null>(null);
  const [rows, setRows] = useState<MilestoneDraft[]>(() => {
    const parsed = parseMilestoneDraft(value);
    return parsed.length > 0 ? parsed : [emptyMilestoneDraft()];
  });

  useEffect(() => {
    if (value === lastSerializedRef.current) return;
    const parsed = parseMilestoneDraft(value);
    setRows(parsed.length > 0 ? parsed : [emptyMilestoneDraft()]);
  }, [value]);

  const commitRows = (nextRows: MilestoneDraft[]) => {
    const serialized = serializeMilestones(nextRows);
    lastSerializedRef.current = serialized;
    setRows(nextRows);
    onChange(serialized);
  };

  const updateRow = (index: number, key: keyof MilestoneDraft, nextValue: string | number) => {
    const nextRows = [...rows];
    nextRows[index] = { ...nextRows[index], [key]: nextValue };
    commitRows(nextRows);
  };

  const addRow = () => {
    commitRows([...rows, emptyMilestoneDraft()]);
  };

  const removeRow = (index: number) => {
    const nextRows = rows.filter((_, rowIndex) => rowIndex !== index);
    commitRows(nextRows.length > 0 ? nextRows : [emptyMilestoneDraft()]);
  };

  return (
    <div className="studio-milestone-editor">
      <div className="studio-milestone-head">
        <span>Progress Rows</span>
        <button type="button" onClick={addRow}>+ Row</button>
      </div>
      {rows.map((row, index) => (
        <div className="studio-milestone-row" key={index}>
          <input aria-label="Progress label" value={row.label} placeholder="Label" onChange={(event) => updateRow(index, "label", event.target.value)} />
          <input aria-label="Progress value" type="number" min="0" max="100" value={row.progress} onChange={(event) => updateRow(index, "progress", Number(event.target.value))} />
          <input aria-label="Progress status" value={row.status} placeholder="Status" onChange={(event) => updateRow(index, "status", event.target.value)} />
          <button type="button" aria-label="Remove progress row" onClick={() => removeRow(index)}>x</button>
        </div>
      ))}
    </div>
  );
}

function InlineField({
  className = "",
  label,
  onChange,
  placeholder = "",
  type = "text",
  value
}: {
  className?: string;
  label: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  value: string;
}) {
  return (
    <label className={`studio-inline-field ${className}`}>
      <span>{label}</span>
      <input type={type} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function BufferedBodyEditor({ label, onCommit, onDraftChange, onRetainDraft, value }: { label: string; onCommit: (value: string) => void; onDraftChange: (dirty: boolean) => void; onRetainDraft: (value: string) => void; value: string }) {
  const [draft, setDraft] = useState(value);
  const pendingRef = useRef({ draft: value, committed: value, onRetainDraft });

  useLayoutEffect(() => { pendingRef.current.onRetainDraft = onRetainDraft; }, [onRetainDraft]);

  useEffect(() => {
    setDraft(value);
    pendingRef.current.draft = value;
    pendingRef.current.committed = value;
    onDraftChange(false);
  }, [value, onDraftChange]);
  useEffect(() => () => {
    const pending = pendingRef.current;
    if (pending.draft !== pending.committed) pending.onRetainDraft(pending.draft);
    onDraftChange(false);
  }, [onDraftChange]);

  return (
    <label className="studio-textarea-field">
      {label}
      <textarea
        value={draft}
        onBlur={() => { pendingRef.current.committed = draft; onCommit(draft); onDraftChange(false); }}
        onChange={(event) => { pendingRef.current.draft = event.target.value; setDraft(event.target.value); onDraftChange(event.target.value !== value); }}
      />
    </label>
  );
}

function DropZone({
  description = "Images and videos are copied into public/media/records and inserted into the current body draft.",
  onDrop,
  onPick,
  uploading
}: {
  description?: string;
  onDrop: (files: FileList) => void;
  onPick: () => void;
  uploading: boolean;
}) {
  return (
    <div
      className="studio-dropzone"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        onDrop(event.dataTransfer.files);
      }}
    >
      <strong>{uploading ? "Importing..." : "Drop media here"}</strong>
      <span>{description}</span>
      <button type="button" onClick={onPick}>Choose Files</button>
    </div>
  );
}

function MediaPathList({
  onRemove,
  paths
}: {
  onRemove: (path: string) => void;
  paths: string[];
}) {
  if (paths.length === 0) {
    return (
      <div className="studio-sample-preview">
        <span>NO MEDIA ASSIGNED</span>
      </div>
    );
  }

  return (
    <div className="studio-media-list">
      {paths.map((path) => (
        <article key={path}>
          <div className="studio-media-preview-frame">
            {isVideoPath(path) ? (
              <video src={path} muted playsInline preload="metadata" />
            ) : (
              <img src={path} alt="" decoding="async" loading="lazy" />
            )}
          </div>
          <span>{path.split("/").at(-1)}</span>
          <button type="button" onClick={() => onRemove(path)}>Remove</button>
        </article>
      ))}
    </div>
  );
}

function mediaListFromText(value: string): string[] {
  return value
    .split(/\r?\n|,/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function mediaListToText(value: string[]): string {
  return [...new Set(value)].join("\n");
}

function isVideoPath(value: string): boolean {
  return /\.(mp4|webm)$/i.test(value);
}

function emptyForm(section: StudioSection = "logs", setupGroup: SetupGroupId | "" = ""): StudioForm {
  const today = new Date().toISOString().slice(0, 10);
  const normalizedSetupGroup = section === "setup" ? normalizeSetupGroup(setupGroup) : "";

  return {
    originalId: "",
    id: "",
    title: section === "logs" ? "" : "Untitled Record",
    section,
    type: section === "setup" ? defaultSetupType(normalizedSetupGroup) : defaultType(section),
    status: "Draft",
    started: today,
    updated: today,
    summary: defaultSummary(section, normalizedSetupGroup),
    banner: "",
    ...imageFraming.normalizeImageFrame(null),
    ...imageFraming.normalizeHeaderFrame(null),
    headerImage: "",
    iconImage: "",
    externalUrl: "",
    setupGroup: normalizedSetupGroup,
    samples: "",
    attachments: "",
    progress: 0,
    priority: 50,
    milestones: "",
    hardware: "",
    technicalStack: "",
    recommendation: "",
    gamePlacement: section === "games" ? "session" : "",
    gameActivity: section === "games" ? "active" : "",
    steamAppId: "",
    playtime: "",
    lastPlayed: "",
    achievementCount: "",
    broadcastKind: section === "broadcasts" ? "feature" : "",
    year: "",
    season: "",
    episodes: "",
    rating: "",
    body: defaultStudioBody(section, normalizedSetupGroup)
  };
}

function defaultStudioBody(section: StudioSection, setupGroup = ""): string {
  if (section !== "setup") {
    const noteTitle = new Date().toLocaleDateString("en-GB").replaceAll("/", " / ") + " - New Note";

    return `:::note ${noteTitle}\nWrite the first note here.\n:::`;
  }

  const group = normalizeSetupGroup(setupGroup);

  if (group === "tools") {
    return "Shortcut registered.";
  }

  if (group === "peripherals") {
    return "Device capture registered.";
  }

  if (group === "notes") {
    const noteTitle = new Date().toLocaleDateString("en-GB").replaceAll("/", " / ") + " - New Note";

    return `:::note ${noteTitle}\nWrite the first setup note here.\n:::`;
  }

  return "System profile pending.";
}

function isGeneratedSetupBody(value: string): boolean {
  return (
    /^:::note\s+\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}\s+-\s+New Note(?: \{#n-[a-f0-9]{32}\})?\s*\r?\nWrite the first (setup )?note here\.\s*\r?\n:::\s*$/i.test(value.trim()) ||
    ["System profile pending.", "Shortcut registered.", "Device capture registered."].includes(value.trim())
  );
}

function fromRecord(record?: RecordEntry, legacySetupEditor = true): StudioForm {
  if (!record || record.section === "system") {
    return emptyForm();
  }

  return {
    originalId: record.id,
    id: record.id,
    title: record.title,
    section: record.section,
    type: record.type,
    status: record.status,
    started: record.started ?? "",
    updated: record.updated,
    writtenAt: record.writtenAt,
    writtenOrder: record.writtenOrder,
    summary: record.summary,
    banner: record.banner ?? "",
    ...imageFraming.normalizeImageFrame(record.meta),
    ...imageFraming.normalizeHeaderFrame(record.meta),
    headerImage: typeof record.meta.headerImage === "string" ? record.meta.headerImage : "",
    iconImage: typeof record.meta.iconImage === "string" ? record.meta.iconImage : "",
    externalUrl: typeof record.meta.externalUrl === "string" ? record.meta.externalUrl : "",
    setupGroup: record.section === "setup" ? setupGroupForRecord(record) : "",
    samples: metaMediaList(record.meta.samples),
    attachments: metaMediaList(record.meta.attachments),
    progress: record.progress,
    priority: record.priority,
    milestones: typeof record.meta.milestones === "string" ? record.meta.milestones : "",
    hardware: metaTextBlock(record.meta.hardware) || (legacySetupEditor && record.section === "setup" ? setupHardwareFallback(record.body) : ""),
    technicalStack: metaTextBlock(record.meta.technicalStack),
    recommendation: metaTextBlock(record.meta.recommendation),
    gamePlacement: record.section === "games" ? gameLogPlacement(record) : "",
    gameActivity: gameActivityValue(record),
    steamAppId: typeof record.meta.steamAppId === "number" || typeof record.meta.steamAppId === "string" ? String(record.meta.steamAppId) : "",
    playtime: typeof record.meta.playtime === "string" ? record.meta.playtime : "",
    lastPlayed: typeof record.meta.lastPlayed === "string" ? record.meta.lastPlayed : "",
    achievementCount: typeof record.meta.achievementCount === "string" ? record.meta.achievementCount : "",
    broadcastKind: record.section === "broadcasts" ? (broadcasts.kindOf(record) === "serials" ? "serial" : "feature") : "",
    year: record.meta.year === undefined ? "" : String(record.meta.year),
    season: record.meta.season === undefined ? "" : String(record.meta.season),
    episodes: record.meta.episodes === undefined ? "" : String(record.meta.episodes),
    rating: record.meta.rating === undefined ? "" : String(record.meta.rating),
    body: record.body
  };
}

function upsertStudioRecord(records: RecordEntry[], nextRecord: RecordEntry, previousId = ""): RecordEntry[] {
  const filtered = records.filter((record) => record.id !== nextRecord.id && (!previousId || record.id !== previousId));

  return [...filtered, nextRecord];
}

function readStudioDrafts(): StudioDraftMap {
  if (typeof window === "undefined") {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(studioDraftStorageKey);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return Object.fromEntries(Object.entries(parsed as StudioDraftMap)
      .filter(([, draft]) => draft && draft.form && typeof draft.form.status === "string")
      .map(([key, draft]) => [key, { ...draft, form: {
        ...draft.form,
        ...imageFraming.normalizeImageFrame(draft.form),
        ...imageFraming.normalizeHeaderFrame(draft.form),
        gamePlacement: draft.form.section === "games" ? gameLogPlacement(draft.form) : "",
        gameActivity: gameActivityValue(draft.form)
      } }]));
  } catch {
    return {};
  }
}

function writeStudioDrafts(drafts: StudioDraftMap) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    const keys = Object.keys(drafts);

    if (!keys.length) {
      window.localStorage.removeItem(studioDraftStorageKey);
      return;
    }

    window.localStorage.setItem(studioDraftStorageKey, JSON.stringify(drafts));
  } catch {
    // Local drafts are a convenience cache; failing to persist them should not block editing.
  }
}

// A short fingerprint of a saved entry: its date and a hash of its text.
export function studioDraftBase(record: { updated: string; body: string }) {
  let hash = 5381;
  for (let index = 0; index < record.body.length; index++) hash = ((hash << 5) + hash + record.body.charCodeAt(index)) | 0;
  return `${record.updated}|${record.body.length}|${(hash >>> 0).toString(36)}`;
}

export function draftMatchesRecord(draft: { base?: string; form: { updated: string } }, record: { updated: string; body: string }) {
  return draft.base ? draft.base === studioDraftBase(record) : draft.form.updated === record.updated;
}

function studioRecordDraftKey(id: string) {
  return `record:${id}`;
}

function studioNewDraftKey(section: StudioSection) {
  return `new:${section}`;
}

function studioSetupDraftKey(group: string) {
  return `new:setup:${group}`;
}

function setupDraftForGroup(drafts: StudioDraftMap, group: SetupGroupId) {
  const legacy = drafts["new:setup"];
  return drafts[studioSetupDraftKey(group)] ?? (legacy && normalizeSetupGroup(legacy.form.setupGroup) === group ? legacy : undefined);
}

function studioDraftKey(form: StudioForm, selectedId: string, fallbackSection: StudioSection) {
  if (form.originalId) {
    return studioRecordDraftKey(form.originalId);
  }

  if (selectedId && selectedId !== "__new") {
    return studioRecordDraftKey(selectedId);
  }

  if (form.section === "games" && /^\d+$/.test(form.steamDraftAppId ?? "")) {
    return `new:games:steam:${form.steamDraftAppId}`;
  }
  if (form.section === "setup" && form.setupGroup) return studioSetupDraftKey(form.setupGroup);

  return studioNewDraftKey(form.section || fallbackSection);
}

function defaultType(section: StudioSection): string {
  return {
    projects: "Project Log",
    games: "Play Log",
    broadcasts: "Feature",
    logs: "Field Note",
    setup: "Setup Note",
    archive: "Archive Record"
  }[section];
}

function defaultSummary(section: StudioSection, setupGroup = ""): string {
  if (section !== "setup") {
    return "No summary recorded.";
  }

  return {
    systems: "System profile pending.",
    tools: "Shortcut registered.",
    peripherals: "Device capture registered.",
    notes: "Setup note pending."
  }[normalizeSetupGroup(setupGroup)];
}

function normalizeSetupGroup(value: string): SetupGroupId {
  return setupGroupIds.includes(value as SetupGroupId) ? value as SetupGroupId : "systems";
}

function setupDetailsLabel(setupGroup: string): string {
  return {
    systems: "Hardware Notes",
    tools: "Shortcut Details",
    peripherals: "Device Details",
    notes: "Note Details"
  }[normalizeSetupGroup(setupGroup)] ?? "Details";
}

function setupGroupForRecord(record: RecordEntry): SetupGroupId {
  return setupGroupFor(record);
}

function defaultSetupType(setupGroup: string): string {
  return {
    systems: "System Profile",
    tools: "Tool Shortcut",
    peripherals: "Peripheral",
    notes: "Setup Note"
  }[normalizeSetupGroup(setupGroup)];
}

function isDefaultSetupType(value: string): boolean {
  return ["Setup Note", "Setup", "System Profile", "Tool Shortcut", "Peripheral"].includes(value);
}

type MilestoneDraft = {
  label: string;
  progress: number;
  status: string;
};

type StudioNote = ArchiveNote;

function newNoteId(): string {
  return `n-${crypto.randomUUID().replaceAll("-", "")}`;
}

function suggestedLogTitle(form: Pick<StudioForm, "section" | "originalId" | "title" | "body">): string | null {
  if (form.section !== "logs" || form.originalId || form.title.trim()) return null;
  const notes = parseStudioNotes(form.body);
  if (notes.length !== 1) return null;
  const title = notes[0].title
    .replace(/^\d{1,2}\s*\/\s*\d{1,2}\s*\/\s*\d{4}(?:\s*[-:\u2013\u2014]\s*|\s*$)/, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!title || /^(?:new note|untitled note|current note|untitled record)$/i.test(title)) return null;
  return title;
}

function studioHasUnsavedChanges(form: StudioForm, saved: StudioForm | null): boolean {
  if (!saved) return true;
  return ([...new Set([...Object.keys(saved), ...Object.keys(form)])] as Array<keyof StudioForm>).some((key) =>
    key !== "originalId" && key !== "writtenAt" && key !== "writtenOrder" && key !== "steamDraftAppId" && form[key] !== saved[key]);
}

function parseStudioNotes(value: string): StudioNote[] {
  const { mainBody } = splitStudioUpdateIndex(value);
  return noteInline.parseNotes(mainBody);
}

function setupHardwareFallback(body: string): string {
  const notes = parseStudioNotes(body);

  if (!notes.length) {
    return body;
  }

  return notes.map((note) => note.body).filter(Boolean).join("\n\n") || body;
}

function serializeStudioNotes(notes: StudioNote[], updateIndex = ""): string {
  const serializedNotes = notes
    .filter((note) => note.title.trim() || note.body.trim())
    .map((note) => `:::note ${note.title.trim() || "Untitled note"}${note.id ? ` {#${note.id}}` : ""}\n${note.body.trim()}\n:::`)
    .join("\n\n");
  const preservedIndex = updateIndex.trim();

  return [serializedNotes, preservedIndex].filter(Boolean).join("\n\n");
}

function splitStudioUpdateIndex(value: string): { mainBody: string; updateIndex: string } {
  const lines = value.split(/\r?\n/);
  const startIndex = lines.findIndex((line) => line.trim() === "## Update Index");

  if (startIndex === -1) {
    return { mainBody: value, updateIndex: "" };
  }

  return {
    mainBody: lines.slice(0, startIndex).join("\n").trim(),
    updateIndex: lines.slice(startIndex).join("\n").trim()
  };
}

function emptyMilestoneDraft(): MilestoneDraft {
  return { label: "", progress: 0, status: "Pending" };
}

function parseMilestoneDraft(value: string): MilestoneDraft[] {
  return value
    .split(";")
    .map((entry) => {
      const [label = "", progress = "0", status = "Pending"] = entry.split("|").map((part) => part.trim());
      return {
        label,
        progress: Math.max(0, Math.min(100, Number(progress) || 0)),
        status
      };
    })
    .filter((entry) => entry.label || entry.status || entry.progress > 0);
}

function serializeMilestones(rows: MilestoneDraft[]): string {
  return rows
    .map((row) => ({
      label: row.label.trim(),
      progress: Math.max(0, Math.min(100, Number(row.progress) || 0)),
      status: row.status.trim() || "Pending"
    }))
    .filter((row) => row.label)
    .map((row) => `${row.label}|${row.progress}|${row.status}`)
    .join("; ");
}

function metaTextBlock(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).join("\n");
  }

  if (typeof value === "string") {
    return value.replace(/\\+n/g, "\n");
  }

  return "";
}

function metaMediaList(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((item) => String(item)).filter(Boolean).join("\n");
  }

  return typeof value === "string" ? value.replace(/\\+n/g, "\n") : "";
}

function getStudioContents(section: StudioSection, setupGroup = ""): Array<{ key: StudioContentKey; label: string }> {
  if (section === "projects") {
    return [
      { key: "technical", label: "Technical Stack" },
      { key: "overview", label: "Overview" },
      { key: "notes", label: "Notes" },
      { key: "samples", label: "Samples" }
    ];
  }

  if (section === "games") {
    return [
      { key: "overview", label: "Overview" },
      { key: "notes", label: "Notes" },
      { key: "recommendation", label: "Recommendation" }
    ];
  }

  if (section === "setup") {
    const group = normalizeSetupGroup(setupGroup);

    if (group === "tools" || group === "peripherals") {
      return [
        { key: "overview", label: "Overview" }
      ];
    }

    if (group === "notes") {
      return [
        { key: "overview", label: "Overview" },
        { key: "notes", label: "Notes" }
      ];
    }

    return [
      { key: "overview", label: "Overview" },
      { key: "hardware", label: setupDetailsLabel(setupGroup).replace(" Notes", "") },
      { key: "notes", label: "Notes" },
    ];
  }

  return [
    { key: "overview", label: "Overview" },
    { key: "notes", label: "Notes" },
    { key: "attachments", label: "Attachments" }
  ];
}

function toRecordPreview(form: StudioForm, body: string): RecordEntry {
  return {
    id: form.id || "draft",
    title: form.title,
    section: form.section,
    type: form.type,
    status: form.status,
    started: form.started,
    updated: form.updated,
    writtenAt: form.writtenAt,
    writtenOrder: form.writtenOrder,
    summary: form.summary,
    banner: form.banner,
    progress: form.progress,
    priority: form.priority,
    meta: {
      ...imageFraming.imageFrameFields(form),
      ...imageFraming.headerFrameFields(form),
      headerImage: form.headerImage,
      iconImage: form.iconImage,
      externalUrl: form.externalUrl,
      setupGroup: form.section === "setup" ? normalizeSetupGroup(form.setupGroup) : "",
      samples: mediaListFromText(form.samples),
      attachments: mediaListFromText(form.attachments),
      gamePlacement: form.gamePlacement || (form.section === "games" ? gameLogPlacement(form) : ""),
      gameActivity: form.gameActivity || "",
      hardware: form.hardware,
      technicalStack: form.technicalStack,
      recommendation: form.recommendation,
      steamAppId: form.steamAppId,
      playtime: form.playtime,
      lastPlayed: form.lastPlayed,
      achievementCount: form.achievementCount,
      broadcastKind: form.section === "broadcasts" ? form.broadcastKind || "feature" : "",
      year: form.year,
      season: form.season,
      episodes: form.episodes,
      rating: form.rating,
      milestones: form.milestones
    },
    milestones: parseMilestones(form.milestones),
    body
  };
}
