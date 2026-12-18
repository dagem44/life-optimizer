// A day ends at 4 a.m., not midnight, so a debrief at 12:30 a.m. still closes the
// day that was just lived.
const DAY_STARTS_AT_HOUR = 4;

const pad = (n: number) => String(n).padStart(2, "0");

export function appToday(now = new Date()): string {
  const d = new Date(now);
  d.setHours(d.getHours() - DAY_STARTS_AT_HOUR);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const clockNow = (now = new Date()) => `${pad(now.getHours())}:${pad(now.getMinutes())}`;

/** Minutes into the app's day, so 00:30 sorts after 22:30. */
export function minutesIntoDay(time: string): number {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return ((h - DAY_STARTS_AT_HOUR + 24) % 24) * 60 + m;
}

const local = (date: string) => new Date(`${date}T12:00:00`);

export const longDate = (date: string) =>
  local(date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
export const shortDate = (date: string) =>
  local(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
export const fullDate = (date: string) =>
  local(date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

/** The same day next year: the horizon an identity statement is written against. */
export const yearOn = (date: string) => {
  const d = local(date);
  d.setFullYear(d.getFullYear() + 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const daysBetween = (from: string, to: string) =>
  Math.round((local(to).getTime() - local(from).getTime()) / 86_400_000);

/** Where today sits in a span, 0 to 1. */
export const through = (from: string, to: string, today: string) => {
  const a = local(from).getTime();
  const b = local(to).getTime();
  if (b <= a) return 1;
  return Math.max(0, Math.min(1, (local(today).getTime() - a) / (b - a)));
};

export const monthYear = (date: string) =>
  local(date).toLocaleDateString("en-US", { month: "long", year: "numeric" });

export function formatTime(time: string): string {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "AM" : "PM"}`;
}

export const formatStamp = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
