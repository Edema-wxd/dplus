import { TIME_ZONE } from "./config";

/** Dates as readers see them, always in the site's time zone. Pure. */

const long = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: TIME_ZONE,
});

const parts = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: TIME_ZONE,
});

const withTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: TIME_ZONE,
});

/** "10 November 2026" */
export function longDate(iso: string): string {
  return long.format(new Date(iso));
}

/** "10 Nov 2026, 14:05" */
export function dateTime(iso: string): string {
  return withTime.format(new Date(iso));
}

/** The board's "10 NOV", with the year only when it is not this year. */
export function boardDate(iso: string, now: Date = new Date()): { day: string; month: string; year: string | null } {
  const get = (d: Date) => Object.fromEntries(parts.formatToParts(d).map((p) => [p.type, p.value]));
  const date = get(new Date(iso));
  const today = get(now);
  return {
    day: date.day,
    month: date.month.slice(0, 3).toUpperCase(),
    year: date.year === today.year ? null : date.year,
  };
}

/** RFC 822, for RSS. */
export function rfc822(iso: string): string {
  return new Date(iso).toUTCString();
}
