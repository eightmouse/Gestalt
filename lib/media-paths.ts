// Record images live in the archive's own media folders (no "..", no other origins), except game
// covers seeded from Steam, which may stay on Steam's image hosts.
const steamImageHosts = /^(?:[a-z0-9-]+\.)*(?:steamstatic\.com|steampowered\.com|steamusercontent\.com)$|^steamcdn-a\.akamaihd\.net$/i;
export function validLocalMedia(value: string): boolean {
  return /^\/(?:media|images)\/[\w.\-/]+$/.test(value) && !value.split("/").includes("..") && !value.includes("//");
}
export function validImageSource(value: string): boolean {
  if (validLocalMedia(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && steamImageHosts.test(url.hostname);
  } catch { return false; }
}
