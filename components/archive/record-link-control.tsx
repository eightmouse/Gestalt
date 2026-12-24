import { Link2, PanelRight } from "lucide-react";
import recordLinks from "@/public/record-links.js";

export function RecordLinkButton({ id, noteId }: { id: string; noteId?: string }) {
  const label = noteId ? "Copy note link" : "Copy record link";
  return <button className="record-link-button" type="button" aria-label={label} title={label} onClick={(event) => void recordLinks.copyFromControl(event.currentTarget, id, noteId)}><Link2 size={16} aria-hidden="true" />{noteId ? <span className="pocket-note-link-label" aria-hidden="true">{label}</span> : null}</button>;
}

// Opens the side window beside this entry, and closes it again. Pressing it must not take the focus
// first: closing hands it back to where it was.
export function SideWindowButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const label = open ? "Close side window" : "Open beside";
  return <button data-side-toggle="" className="record-link-button side-window-button" type="button" aria-pressed={open} aria-label={label} title={label} onMouseDown={(event) => event.preventDefault()} onClick={onToggle}><PanelRight size={16} aria-hidden="true" /></button>;
}

export function RecordLinkFeedback({ note = false, unavailable = false }: { note?: boolean; unavailable?: boolean }) {
  return <div className="record-link-feedback"><span data-record-copy-status role="status">{unavailable ? "This note is not available in the record." : ""}</span><input aria-label={note ? "Note link" : "Record link"} type="url" readOnly hidden /></div>;
}

export function NoteLinkControl({ id, noteId }: { id: string; noteId: string }) {
  return <div className="note-link-tools"><RecordLinkButton id={id} noteId={noteId} /><RecordLinkFeedback note /></div>;
}
