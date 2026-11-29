import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const index = read("index.html");
const meta = index.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/);
assert.ok(meta, "The static site declares a content security policy");
assert.ok(index.indexOf(meta[0]) < index.indexOf("<link") && index.indexOf(meta[0]) < index.indexOf("<script"), "The policy comes before anything it governs");
const policy = Object.fromEntries(meta[1].split(";").map((part) => part.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));

assert.deepEqual(policy["script-src"], ["'self'"], "Only the site's own script files run: no inline or third-party scripts");
assert.deepEqual(policy["object-src"], ["'none'"]);
assert.deepEqual(policy["base-uri"], ["'self'"]);
assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(index), "index.html has no inline scripts for the policy to block");
assert.deepEqual(policy["connect-src"].filter((source) => source !== "'self'").sort(), ["https://gestait.goatcounter.com", "https://*.steamstatic.com", "https://api.open-meteo.com", "https://ipapi.co", "https://steamcdn-a.akamaihd.net"].sort(), "Only weather, Steam images and the Waymarks count are contacted");

// Everything the runtime fetches is allowed.
const runtime = [read("static-app.js"), read("public/ambient-motion.js"), read("public/steam-display.mjs")].join("\n");
for (const host of new Set([...runtime.matchAll(/fetch\(\s*"https:\/\/([^/"]+)/g)].map((match) => match[1]))) {
  assert.ok(policy["connect-src"].some((source) => source === `https://${host}` || (source.startsWith("https://*.") && host.endsWith(source.slice(9)))), `connect-src allows ${host}`);
}
console.log("CSP passed: own scripts only, no inline script, weather and Steam as the only outside hosts, policy ahead of every resource.");
