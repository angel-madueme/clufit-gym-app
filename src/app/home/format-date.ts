const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

// Africa/Lagos is UTC+1 year-round with no daylight saving transitions.
const LAGOS_OFFSET_MS = 60 * 60 * 1000;

function toLagosShiftedDate(input: string | Date): Date {
  const raw = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(raw.getTime())) {
    throw new Error(`Invalid date value: ${String(input)}`);
  }
  return new Date(raw.getTime() + LAGOS_OFFSET_MS);
}

/** Formats a date as "15 Jan 2026" using a fixed month list without Intl. */
export function formatClufitDate(input: string | Date): string {
  const shifted = toLagosShiftedDate(input);
  const day = shifted.getUTCDate();
  const month = MONTHS[shifted.getUTCMonth()];
  const year = shifted.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

/** Formats a time on the 24-hour clock as "14:05" in Africa/Lagos without Intl. */
export function formatClufitTime(input: string | Date): string {
  const shifted = toLagosShiftedDate(input);
  const hours = String(shifted.getUTCHours()).padStart(2, "0");
  const minutes = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}
