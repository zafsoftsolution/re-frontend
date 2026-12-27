/** Longest title that still shows (roughly) whole in results. */
const TITLE_MAX = 65;

/** "<core> | Rakib Enterprise"; a long core (part name + number) keeps the
 *  room for itself — Google shows the site name separately anyway. */
export function pageTitle(core: string, siteName: string): string {
  const full = `${core} | ${siteName}`;
  return full.length <= TITLE_MAX || core.length < 40 ? full : core;
}

/** Cut at a word, not mid-word. */
export function clip(text: string, max = 165): string {
  const v = text.replace(/\s+/g, " ").trim();
  if (v.length <= max) return v;
  const cut = v.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 30)).replace(/[\s,;:·—-]+$/, "")}…`;
}
