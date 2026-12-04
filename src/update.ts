/** Baked into each build. The published service worker uses the same id as its cache prefix. */
export const APP_VERSION = "mathprac-v8";

export const UPDATE_CHECKING = "Checking for update…";
export const UPDATE_DONE = "Updated!";
export const UPDATE_LATEST = "You already have the latest version";
export const UPDATE_BANNER = "Update available – tap to refresh";

/** Cache Storage names for this app. Other sites on the same origin are left alone. */
export function appCacheNames(keys: readonly string[]): string[] {
  return keys.filter((key) => key.toLowerCase().includes("mathprac"));
}

/** The cache id written into a generated service worker, if one is there. */
export function publishedVersion(script: string): string | null {
  const match = script.match(/mathprac-v\d+/);
  return match ? match[0] : null;
}

/**
 * A waiting worker or a different published id means the button should
 * drop this app's caches and reload. A matching id means we are current,
 * so saved progress and the offline cache stay put.
 */
export function updateDecision(published: string | null, workerWaiting: boolean): "update" | "latest" {
  if (workerWaiting) return "update";
  if (published && published !== APP_VERSION) return "update";
  return "latest";
}

/** Same page, with a query that bypasses a cached document. */
export function freshUrl(href: string, now: number): string {
  const url = new URL(href);
  url.searchParams.set("fresh", String(now));
  return url.toString();
}
