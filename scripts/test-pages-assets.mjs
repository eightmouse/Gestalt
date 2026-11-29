import assert from "node:assert/strict";
import { copyFile, mkdtemp, readFile, rm, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { preparePages } from "./prepare-pages.mjs";
import { validatePagesAssets } from "./validate-pages-assets.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const temporary = await mkdtemp(path.join(os.tmpdir(), "gestalt-assets-test-"));
const destination = path.join(temporary, "site");
const sourceBefore = await readFile(path.join(root, "index.html"), "utf8");
try {
  await preparePages({ root, destination, baseUrl: "https://fixture.github.io/Gestalt", fetchImpl: async () => new Response("missing", { status: 404 }) });
  const checked = await validatePagesAssets(destination);
  for (const file of ["public/images/archive-backdrop.webp", "public/images/archive-backdrop-day.webp", "public/images/eightmouse-avatar.webp", "public/images/seasonal/halloween-hanging.svg", "public/images/seasonal/october-glow.svg", ...["winter-frost", "winter-fir", "winter-pendant", "january-ribbon", "january-seal", "january-star"].map((name) => `public/images/seasonal/${name}.svg`)]) assert.ok(checked.includes(file));
  const index = path.join(destination, "index.html");
  await writeFile(index, sourceBefore.replace('url("../public/images/archive-backdrop.webp")', 'url("public/images/archive-backdrop.webp")'));
  await assert.rejects(validatePagesAssets(destination), /app\/public\/images\/archive-backdrop\.webp/, "The previous stylesheet-relative URL bug must fail the prepared-artifact check");
  await writeFile(index, sourceBefore.replace('data-backdrop-day="public/images/archive-backdrop-day.webp"', 'data-backdrop-day="public/images/archive-backdrop.webp"'));
  await assert.rejects(validatePagesAssets(destination), /day backdrop preload must resolve/, "A Day preload must match the Day image");
  await writeFile(index, sourceBefore.replace('</head>', '<link rel="preload" as="image" href="public/images/archive-backdrop.webp" /></head>'));
  await assert.rejects(validatePagesAssets(destination), /active appearance may preload/, "A hardcoded preload must not fetch the Night image for Day readers");
  await writeFile(index, sourceBefore);
  const bootstrapTag = sourceBefore.match(/<script\b[^>]*src="public\/appearance\.js[^"]*"[^>]*><\/script>/)?.[0];
  const appearanceLink = sourceBefore.match(/<link\b[^>]*href="app\/appearance\.css[^"]*"[^>]*>/)?.[0];
  assert.ok(bootstrapTag && appearanceLink);
  await writeFile(index, sourceBefore.replace(bootstrapTag, ""));
  await assert.rejects(validatePagesAssets(destination), /bootstrap must run before/, "A packaged but unreferenced theme helper is not enough");
  await writeFile(index, sourceBefore.replace(bootstrapTag, "").replace("</head>", `${bootstrapTag}</head>`));
  await assert.rejects(validatePagesAssets(destination), /bootstrap must run before/, "A late theme helper could flash the wrong appearance");
  await writeFile(index, sourceBefore.replace(appearanceLink, ""));
  await assert.rejects(validatePagesAssets(destination), /Day stylesheet must be linked/, "A packaged but unreferenced Day stylesheet must fail deployment");
  await writeFile(index, sourceBefore);
  const ambientTag = sourceBefore.match(/<script\b[^>]*src="public\/ambient-motion\.js[^"]*"[^>]*><\/script>/)?.[0];
  assert.ok(ambientTag);
  await writeFile(index, sourceBefore.replace(ambientTag, ""));
  await assert.rejects(validatePagesAssets(destination), /ambient helper must load before/, "A missing runtime dependency must fail deployment");
  await writeFile(index, sourceBefore.replace(ambientTag, "").replace("</body>", `${ambientTag}</body>`));
  await assert.rejects(validatePagesAssets(destination), /ambient helper must load before/, "A late runtime helper must fail deployment");
  await writeFile(index, sourceBefore);
  for (const file of ["public/data/roadmap.json", "public/appearance.js", "public/ambient-motion.js", "public/memory-state.js", "app/memory-state.css", "app/appearance.css", "public/images/archive-backdrop.webp", "public/images/archive-backdrop-day.webp", "public/images/eightmouse-avatar.webp", "public/images/seasonal/halloween-hanging.svg", "public/images/seasonal/winter-pendant.svg", "public/images/seasonal/january-star.svg", "public/images/ui/notebook-next.svg", "public/images/ui/notebook-index.svg"]) {
    await unlink(path.join(destination, file));
    await assert.rejects(validatePagesAssets(destination), /Missing prepared Pages asset/);
    await copyFile(path.join(root, file), path.join(destination, file));
  }
  await writeFile(index, sourceBefore.replace('url("../public/images/archive-backdrop.webp")', 'url("/images/archive-backdrop.webp")'));
  await assert.rejects(validatePagesAssets(destination), /leaves the project URL scope/, "A localhost-only root path must not pass Pages checks");
  assert.equal(await readFile(path.join(root, "index.html"), "utf8"), sourceBefore, "The smoke test never writes source files");
  console.log("Prepared Pages smoke test passed: real artifact, stylesheet/document URL bases, avatar/seasonal omissions, project scope and unchanged source.");
} finally {
  assert.equal(path.dirname(path.resolve(temporary)), path.resolve(os.tmpdir()));
  assert.ok(path.basename(temporary).startsWith("gestalt-assets-test-"));
  await rm(temporary, { recursive: true, force: true });
}
