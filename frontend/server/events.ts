// Reads Temple University's public events pages. Anything without a date or a street
// address (online sessions, mostly) is left out, because it can't go on a map.
export interface CampusEvent {
  title: string;
  url: string;
  venue: string;
  address: string;
  startsAt: string;
  endsAt: string;
  about: string;
  lat?: number;
  lon?: number;
}

const strip = (html: string) =>
  html.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#47;/g, "/")
    .replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;|&#8217;/g, "’").replace(/&quot;|&ldquo;|&rdquo;/g, '"').replace(/\s+/g, " ").trim();

export const parseEventList = (html: string): string[] =>
  [...new Set([...html.matchAll(/href="(\/events\/\d{4}-\d{2}-\d{2}\/[a-z0-9-]+)"/g)].map((m) => m[1]!))];

/** A clock time in Philadelphia as a real moment, whatever the season. */
export function philadelphia(date: string, hour: number, minute: number): string {
  const guess = Date.parse(`${date}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`);
  const shown = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23", day: "numeric" }).formatToParts(guess);
  const h = Number(shown.find((p) => p.type === "hour")!.value);
  const offset = (((hour - h) % 24) + 24) % 24;
  return new Date(guess + offset * 3600_000).toISOString();
}

export function parseEventPage(html: string, url: string): CampusEvent | null {
  const title = strip(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").replace(/\s*[|].*$/, "");
  const when = strip(/page__calendar-event__recur-date[\s\S]*?<time[^>]*>([\s\S]*?)<\/time>/.exec(html)?.[1] ?? "");
  const where = strip(/page__calendar-event__location"?>([\s\S]*?)<span>See Map/.exec(html)?.[1] ?? "");
  const parts = where.split(/\s*\/\s*\/\s*/).filter(Boolean);
  const street = parts.findIndex((p) => /^\d+\s+\S/.test(p));
  const time = /([A-Z][a-z]+) (\d{1,2}), (\d{4})\s+(\d{1,2}):(\d{2}) ([ap])m(?:\s*\/\/\s*(\d{1,2}):(\d{2}) ([ap])m)?/i.exec(when);
  if (!title || street < 0 || !time) return null;
  const month = "january february march april may june july august september october november december".split(" ").indexOf(time[1]!.toLowerCase()) + 1;
  if (!month) return null;
  const date = `${time[3]}-${String(month).padStart(2, "0")}-${time[2]!.padStart(2, "0")}`;
  const h24 = (h: string, half: string) => (Number(h) % 12) + (half.toLowerCase() === "p" ? 12 : 0);
  const startsAt = philadelphia(date, h24(time[4]!, time[6]!), Number(time[5]));
  const endsAt = time[7] ? philadelphia(date, h24(time[7], time[9]!), Number(time[8])) : new Date(Date.parse(startsAt) + 2 * 3600_000).toISOString();
  const about = strip(/<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? "").slice(0, 280);
  return { title, url, venue: parts[0]!, address: parts.slice(street).join(", "), startsAt, endsAt, about };
}
