/**
 * Regular US equity session: 9:30–16:00 America/New_York, Monday–Friday.
 * Exchange holidays are not modelled here; when a live provider is
 * configured its own `is_market_open` flag takes precedence.
 */
const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  weekday: "short",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export type NyClock = {
  date: string; // YYYY-MM-DD in New York
  weekday: number; // 0 = Sunday
  minutes: number; // minutes since midnight, New York
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function nyClock(now = new Date()): NyClock {
  const parts = Object.fromEntries(fmt.formatToParts(now).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: WEEKDAYS.indexOf(parts.weekday),
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export const OPEN_MINUTE = 9 * 60 + 30;
export const CLOSE_MINUTE = 16 * 60;

export function isUsMarketOpen(now = new Date()): boolean {
  const c = nyClock(now);
  return c.weekday >= 1 && c.weekday <= 5 && c.minutes >= OPEN_MINUTE && c.minutes < CLOSE_MINUTE;
}
