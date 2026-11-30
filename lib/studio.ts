import type { NextRequest } from "next/server";

export const studioSections = ["projects", "games", "broadcasts", "logs", "setup", "archive"] as const;

export type StudioSection = (typeof studioSections)[number];

export function isLocalStudioRequest(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== "development") {
    return false;
  }

  const hostHeader = request.headers.get("host")?.toLowerCase() ?? "";
  let expectedOrigin: string;
  try {
    const protocol = new URL(request.url).protocol;
    const host = new URL(`${protocol}//${hostHeader}`);
    if (!["http:", "https:"].includes(protocol) || !isLocalHost(host.hostname) || host.username || host.password || host.pathname !== "/" || host.search || host.hash) return false;
    expectedOrigin = host.origin;
  } catch { return false; }

  const origin = request.headers.get("origin");

  if (!origin || !isLocalHeaderUrl(origin, expectedOrigin)) {
    return false;
  }

  return isLocalHeaderUrl(request.headers.get("referer"), expectedOrigin);
}

function isLocalHost(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "[::1]";
}

function isLocalHeaderUrl(value: string | null, expectedOrigin: string): boolean {
  if (!value) {
    return true;
  }

  try {
    const url = new URL(value);
    return url.origin === expectedOrigin && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function sanitizeFilename(value: string): string {
  const parts = value.split(".");
  const extension = parts.length > 1 ? `.${parts.pop()?.toLowerCase().replace(/[^a-z0-9]/g, "")}` : "";
  const base = slugify(parts.join(".") || "media");
  return `${base || "media"}${extension}`;
}

export function escapeFrontmatter(value: string): string {
  return String(value).replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

// Every frontmatter parser reads one field per line, so a raw line break would end the
// value early and let the following text become a field of its own (e.g. `status:`).
export function frontmatterLine(value: string): string {
  return escapeFrontmatter(String(value).replace(/\s*[\r\n\p{Zl}\p{Zp}]\s*/gu, " "));
}

export function isStudioSection(value: unknown): value is StudioSection {
  return typeof value === "string" && studioSections.includes(value as StudioSection);
}
