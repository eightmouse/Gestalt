# Gestalt 2.0 audit

Read-only pass done on 29 November 2026 on the `v2` branch, from v1.94.0. Nothing was changed while auditing. Each finding ends with a recommendation; the decisions are yours.

## At a glance

| Area | Today | Why it matters |
| --- | --- | --- |
| First load (static site) | 1.49 MB raw, 589 KB compressed, 25 files | Every visitor pays it before the boot screen settles |
| `app/globals.css` | 11,921 lines, 441 KB (77 KB compressed), 2,700 rules | Largest file on first load; hard to change safely |
| Selectors restated 3+ times | 103 | Later blocks override earlier ones; the game disk rules alone are restated up to 8 times |
| `public/data/records.js` | 275 KB (91 KB compressed) | Every note of every entry loads up front, and it grows with each note |
| Favicon | 218 KB | A favicon is normally 5 to 15 KB |
| Media in the repo | 148 MB, 203 files; 16.7 MB not used by any entry | Pages deploys and clones carry all of it |
| Git history | 591 MB | Mostly media uploaded over time |
| Old Studio | `components/studio-client.tsx`, 3,238 lines | Holds both the old full editor and the in-place editing you use |
| Tests | 44 scripts, about 80 seconds | Healthy; they caught every regression this week |

## 1. Load and speed

1. **Favicon is 218 KB.** It is a large multi-size ICO. A 16/32/48 px set is about 10 KB. *Recommend: replace. Small, safe.*
2. **Avatar is an 81 KB PNG.** Shown on boot. As WebP it would be about 15 KB. *Recommend: convert.*
3. **All notes load up front.** `records.js` carries every note body for every entry (91 KB compressed today), even though the desk only needs titles, dates and summaries until an entry opens. *Recommend: split into a small index loaded at start and note bodies loaded when an entry opens. Medium effort; touches both readers and the search index (notes are searchable, so search would load bodies on first use).* **Decision (29 Nov):** deferred. The desk parses note bodies synchronously in many places (Latest Log, current game, benches, Recent Activity, reading times, terminal previews, search), the saving is about 70 KB compressed and it loads during the boot animation. Revisit if `records.js` passes about 150 KB compressed.
4. **`globals.css` is the biggest file.** See section 2: consolidating it should cut it substantially and make every later change cheaper.
5. **44 always-running CSS animations.** Mostly the Dashboard's ambient pulses (plates breathing, memory sphere, weather pulse, badges). They stop when you leave the Dashboard and pause while the palette is open. *Recommend: also pause them when the tab is hidden and when a window covers the desk, and drop the ones nobody notices. Small.* **Status:** most of this already existed (hidden tab, open entry, dialogs, tools, boot, off-screen Memory State); v2 adds the tour. The terminal and palette keep the desk running on purpose.
6. **Timers are fine.** Two 30-second clock ticks and animation-frame loops that only run while something moves. No polling.

## 2. CSS layering

Most of this week's iterations were appended at the end of `globals.css`, each overriding the last. That is fast while designing, but the result is a file where the real look of the game disks, the palette or the dashboard plates is spread over several blocks that contradict each other.

- 103 selectors are declared three or more times; the disk case, label, window and picture rules account for many of them.
- 131 `@media` blocks, 13 of them for the same `max-height: 850px` range.
- About 30 classes in `globals.css` and 19 in `studio.css` never appear in any markup or script. Some are built at runtime (for example `note-media--${variant}` and `setup-group--${id}`), so each needs checking before removal.

*Recommend: one consolidation pass, component by component (disks, palette, tour, dashboard plates, terminal, settings), merging each component's rules into one place with its media variants beside it, and deleting what no longer applies. Visual result unchanged, checked by screenshots before and after at three sizes. Large but mechanical; best done before the new features so they are built on clean ground.*

## 3. The old Studio

What is still wired to it:

- **`/studio` page** (`app/studio/page.tsx`): the original full editor. Nothing in the archive links to it any more.
- **The archive's "local record editor" window** (`components/archive-os.tsx`): opens the full editor only for a section without in-place editing. All four sections you write in (Logs, Games, Projects and Setup, including new entries) already edit in place, so this path is no longer reached.
- **In-place editing itself** lives inside the same `studio-client.tsx` file (`inline` mode), together with shared pieces: the note editor, media upload, drafts, saving and Steam seeding.
- **The roadmap notebook** (`notebook-editor.tsx`, `/api/studio/notebook`) is separate and still used by the Roadmap window.

*Recommend: retire in three steps. 1) Remove the `/studio` page and the unused editor-window path. 2) Move in-place editing and the shared pieces out of `studio-client.tsx` into small files under `components/studio/`, deleting the old full-editor screens (section pages, setup manager, inspector and similar). 3) Delete the unused `studio.css` rules and update the docs. The save, media, draft and publish APIs stay exactly as they are. Medium effort; the inline-editing tests already cover the paths that must keep working.*

## 4. Media and repository size

1. **16.7 MB of uploads are not used by any entry**, mostly the same picture uploaded twice (NIKKE, MapleStory, a Steam screenshot, the PRISM logo). *Recommend: delete. Safe once listed.*
2. **119 MB are PNG originals.** Notes already show smaller display copies and open the original on demand. *Recommend: keep originals but store them as high-quality WebP or AVIF, roughly a quarter of the size. The Studio can do this on upload from now on.*
3. **Git history is 591 MB.** Shrinking it means rewriting history, which affects every clone and the Pages deployment. *Recommend: leave history alone; stop the growth with point 2.*

## 5. Duplication between the two readers

The public site (`static-app.js`, 233 KB) and the Studio (React components) render the same OS twice, and every visible change has to be made in both. This week shows the cost: each palette and tour change touched both. Shared helpers in `public/*.js` already carry the logic both use, and that pattern works well.

*Recommend for 2.0: keep two readers, but move more shared markup into the shared helpers (as `paletteRow`, `noteIndex` and `machineReadout` already are), starting with whatever the new features need. Merging into a single reader is a much bigger project; worth a discussion after 2.0, not during it.*

## 6. UI and UX redundancy

1. **Two headers on every section:** already resolved in v1.88.0 (one masthead per section); listed here by mistake.
2. **The version appears three times in the sidebar** (under the logo, in a label and as "OS VERSION" in System Status) and again in the terminal title. *Recommend: keep it once in the sidebar and once in the terminal.*
3. **System Status repeats numbers** the terminal's login line and the Dashboard already show (records, media, active projects, last filed). *Recommend: trim to what is unique (user, active game, last filed), or fold it into the new header design.*
4. **Weather says "Nothing is saved by Gestalt"** while the city lookup sends the visitor's IP to ipapi.co (it shows Phoenix or Los Angeles for you). *Recommend: say "Approximate city from your connection; Gestalt keeps nothing", or let visitors type a city.*
5. **Legacy Mode and Terminal are two navigation systems.** Legacy is still needed for short, narrow and touch screens, so it stays; it just needs to keep up with Terminal's look.

## 7. Open items from the 27 November audit

| # | Finding | Status |
| --- | --- | --- |
| 2 | Uploaded photos keep EXIF data (phone model, time taken, time zone) | Done on v2: uploads are stripped on save (lib/media-metadata.mjs; orientation and colour profile kept), and the 21 files that carried metadata were cleaned with scripts/strip-media-metadata.mjs, pixel-identical. |
| 3 | Studio accepts mp4/webm, but nothing plays video | Done on v2: videos play in notes (muted loop, like a GIF), project samples (with controls) and the project screen; Reduced Motion shows controls instead of autoplay. |
| 4 | Weather wording versus the IP lookup | Done on v2: the plate now reads "<city>, approximate: found from your connection by ipapi.co. Gestalt keeps nothing." |
| 5 | No content security policy | Done on v2: index.html allows only its own scripts, Steam images, ipapi.co and Open-Meteo. Add the visitor-sign service when it is chosen. |
| 6 | Banner and header paths not checked; Next version in SECURITY.md | Done on v2: cover, header and icon must be under /media/ or /images/ (no ..) or a Steam image (lib/media-paths.ts); samples and attachments use the same local rule. |

## Suggested order for 2.0

1. **Clean ground:** favicon and avatar, unused media, CSS consolidation, retire the old Studio.
2. **Privacy and safety:** EXIF stripping, video decision, weather wording, CSP, path checks.
3. **Speed:** split notes from the record index, pause ambient animations when hidden or covered.
4. **Design together, then build:** Dashboard clock and decode, section transitions, Gestalt cursor, visitor sign, Movies and Anime.
5. **Handheld catch-up**, once the desktop has settled.
6. **Release 2.0.0** with one note.
