import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const noteInline = require("../public/note-inline.js");
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

// Which media are videos.
for (const source of ["/media/a.mp4", "/media/a.WEBM", "/media/a.mp4?v=2", " /media/a.webm#t=3 "]) assert.equal(noteInline.isVideoSource(source), true, source);
for (const source of ["/media/a.png", "/media/a.gif", "/media/mp4.png", "", null, undefined]) assert.equal(noteInline.isVideoSource(source), false, String(source));

// Videos play by themselves unless Reduced Motion is on.
assert.equal(noteInline.videoAutoplay({ matchMedia: () => ({ matches: false }) }), true);
assert.equal(noteInline.videoAutoplay({ matchMedia: () => ({ matches: true }) }), false, "Reduced Motion: no autoplay");
assert.equal(noteInline.videoAutoplay({}), true);

// Both readers render videos in notes, samples and on the project screen.
const staticApp = read("static-app.js"), content = read("components/archive/record-content.tsx"), sections = read("components/archive/section-page.tsx");
assert.match(staticApp, /function staticVideo\(source, label = "", \{ controls = false, className = "" \} = \{\}\)/);
assert.match(staticApp, /muted loop playsinline preload="metadata"/);
assert.match(staticApp, /note-media--video/);
assert.match(staticApp, /sample-terminal sample-terminal--video/);
assert.match(staticApp, /isVideoSource\?\.\(bench\.screen\) \? staticVideo\(bench\.screen\)/);
assert.match(content, /export function InlineVideo\(/);
assert.match(content, /muted loop playsInline preload="metadata"/);
assert.match(content, /note-media--video/);
assert.match(content, /sample-terminal sample-terminal--video/);
assert.match(sections, /noteInline\.isVideoSource\(bench\.screen\) \? <InlineVideo source=\{bench\.screen\} \/>/);

// Uploads and Pages packaging accept them.
assert.match(read("app/api/studio/media/route.ts"), /"video\/mp4"/);
assert.match(read("scripts/prepare-pages.mjs"), /"\.mp4", "\.webm"/);
console.log("Video media passed: detection, Reduced Motion, notes/samples/project screen in both readers, uploads and packaging.");
