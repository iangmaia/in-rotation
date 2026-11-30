/** A copy that hasn't added my-feed.config.ts still shows the reference feed; say so everywhere but the reference site. */
export function showReferenceBanner(usingReference: boolean, origin: string, referenceUrl: string): boolean {
  if (!usingReference || !referenceUrl) return false;
  try { return new URL(referenceUrl).origin !== origin; } catch { return false; }
}
