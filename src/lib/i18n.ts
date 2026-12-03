/** One place for locale-dependent display, so a language/locale setting can be added later without touching every screen. */
export const DEFAULT_LOCALE = "en-GB";

/** Calendar date (YYYY-MM-DD) as "1 Dec 2026". The date has no time zone, so it is formatted in UTC. */
export function formatDate(isoDate: string, locale: string = DEFAULT_LOCALE): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}
