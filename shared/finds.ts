// Things that are only true this week: a museum with a free evening, something on at a
// venue nearby, a place hiring. His map was built from what exists; this is about what's
// happening. A map that knows the difference is worth opening on a Tuesday.
//
// These come from the web, so each one carries the page it came from and the app shows
// that link. A find he can't check is a rumour.
import type { Item, Memory, PlaceType, Section } from "./schema.ts";
import { placeTypes } from "./schema.ts";

/** Few on purpose: three real things beat ten plausible ones. */
export const MOST_FINDS = 3;

export interface Looking {
  date: string;
  where: string;
  notes: Memory["core"];
  sections: Pick<Section, "id" | "name" | "intent">[];
  already: string[];
}

export function findsPrompt(l: Looking): string {
  return [
    `Today is ${l.date}. You're looking for things happening near ${l.where} in the next seven days that would genuinely suit one person.`,
    l.notes.about ? `Who they are: ${l.notes.about}` : "",
    l.notes.now ? `What's going on with them: ${l.notes.now}` : "",
    l.notes.avoid ? `What they've turned down, and why: ${l.notes.avoid}` : "",
    `What their map is for:\n${l.sections.map((s) => `- ${s.id} (${s.name})${s.intent ? `: ${s.intent}` : ""}`).join("\n")}`,
    l.already.length ? `Already on their map, so don't repeat these: ${l.already.join("; ")}` : "",
    "",
    "Search the web and find things that are actually true this week: a free museum evening, something on at a venue, an open day, somewhere hiring. Real and dated, not the general existence of a place.",
    `Answer with JSON only, no other words: {"finds":[{"title":"","reason":"","section":"","wants":"","url":"","startsAt":""}]}`,
    `At most ${MOST_FINDS}, and fewer is better. An empty list is a good answer when nothing real turned up: do not pad it with places that merely exist.`,
    "title: under eight words, starting with a verb. reason: one sentence to them about why this one. section: an id from the list above. wants: the kind of place, or empty.",
    "url: the page you found it on, which they will be shown and can check. Never a search page and never a guess. A find without a real url is not a find, so leave it out.",
    "startsAt: the date and time it happens, as 2026-12-20T19:00, or empty if it runs all week.",
    "Nothing they've turned down. Nothing that costs real money. Nothing that needs travel.",
  ].filter(Boolean).join("\n");
}

interface Found { title?: unknown; reason?: unknown; section?: unknown; wants?: unknown; url?: unknown; startsAt?: unknown }

/** The model answers in prose around its JSON often enough that this digs it out. */
export function readFinds(said: string, l: Looking, today: string): Item[] {
  const start = said.indexOf("{");
  const end = said.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let body: { finds?: Found[] };
  try { body = JSON.parse(said.slice(start, end + 1)) as { finds?: Found[] }; } catch { return []; }

  const sections = new Set(l.sections.map((s) => s.id));
  const kinds = new Set<string>(placeTypes);
  const seen = new Set(l.already.map((t) => t.trim().toLowerCase()));
  const out: Item[] = [];
  for (const one of (body.finds ?? []).slice(0, MOST_FINDS * 2)) {
    if (out.length >= MOST_FINDS) break;
    const title = text(one.title, 80);
    const reason = text(one.reason, 300);
    const section = text(one.section, 40);
    const url = text(one.url, 500);
    // No link, no find. He has to be able to check it, and a search page proves nothing.
    if (!title || !reason || !sections.has(section)) continue;
    if (!/^https:\/\/[^\s]+\.[^\s]+/.test(url) || /\/search\?|[?&]q=/.test(url)) continue;
    if (seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    const wants = text(one.wants, 40).toLowerCase();
    const startsAt = text(one.startsAt, 40);
    out.push({
      kind: "mission",
      id: `find-${today}-${out.length}`,
      title, reason, section, url,
      ...(kinds.has(wants) ? { wants: wants as PlaceType } : {}),
      ...(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(startsAt) ? { startsAt } : {}),
      state: "open", pinned: false, created: today, touched: today,
    });
  }
  return out;
}

const text = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
