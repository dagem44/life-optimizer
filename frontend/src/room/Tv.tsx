import { useState } from "react";
import type { World } from "../../../shared/schema.ts";
import { matters, strength } from "../../../shared/world.ts";
import { findVideos } from "../ai/bridge.ts";
import { cleanQuery } from "../../../shared/mind.ts";
import { Sheet } from "../components/Sheet.tsx";
import { useDay } from "../data/DayContext.tsx";
import { embedFor } from "../lib/video.ts";

type Video = World["videos"][number];

/** Five a day at most, each with a reason, and then it ends. */
export function Tv({ onClose }: { onClose: () => void }) {
  const { day, save } = useDay();
  const [playing, setPlaying] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [resting, setResting] = useState(false);
  const tonight = day.world.videos.filter((v) => v.date === day.date);
  const names = [day.profile?.name ?? "", ...day.people.map((p) => p.name)];
  const keep = (added: Video[]) => save({ ...day.world, videos: [...day.world.videos, ...added].slice(-100) });

  const subjects = [
    ...day.insights.filter(matters).sort((a, b) => strength(b) - strength(a)).map((i) => ({ about: i.topic, reason: `Because you talk about ${i.topic.toLowerCase()}.` })),
    ...day.goals.filter((g) => !g.done && !g.demo).map((g) => ({ about: g.title, reason: `For your goal: ${g.title}.` })),
  ].slice(0, 5);

  async function pick() {
    setBusy(true);
    setStatus("Finding tonight's five…");
    const had = new Set(day.world.videos.map((v) => v.url));
    const added: Video[] = [];
    let open = true;
    for (const s of subjects) {
      if (added.length + tonight.length >= 5) break;
      const found = await findVideos(cleanQuery(s.about, names)).catch(() => ({ available: false, results: [] }));
      open &&= found.available;
      const limit = subjects.length >= 4 ? 1 : 2;
      for (const v of found.results.filter((v) => !had.has(v.url) && embedFor(v.url)).slice(0, limit)) {
        had.add(v.url);
        added.push({ url: v.url, title: v.title.slice(0, 300), reason: s.reason.slice(0, 300), date: day.date });
      }
    }
    if (added.length) await keep(added.slice(0, 5 - tonight.length));
    setStatus(added.length ? "" : open ? "Nothing good enough tonight." : "The free web search is resting, so I can't pick for you right now. These open a search on things you care about. Paste the good ones below.");
    setResting(!open && !added.length);
    setBusy(false);
  }

  async function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const url = String(new FormData(form).get("link")).trim();
    const embed = embedFor(url);
    if (!embed) return setStatus("Paste the full link to a YouTube, TikTok or Instagram video. Shortened share links don't work yet.");
    await keep([{ url, title: `${embed.site} video`, reason: "You saved this one.", date: day.date }]);
    setStatus("");
    form.reset();
  }

  return (
    <Sheet title="Tonight's five" className="tv" onClose={onClose}>
      <ul className="videos">
        {tonight.map((v) => {
          const embed = embedFor(v.url)!;
          return (
            <li key={v.url}>
              {playing === v.url
                ? <iframe src={embed.src} title={v.title} className={embed.tall ? "tall" : ""} allow="accelerometer; encrypted-media; picture-in-picture; fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
                : <button className="video" onClick={() => setPlaying(v.url)}><strong>{v.title}</strong><span className="muted">{embed.site}. {v.reason}</span></button>}
            </li>
          );
        })}
      </ul>
      {tonight.length >= 5 ? <p><strong>That's all for tonight.</strong> It ends on purpose.</p>
        : subjects.length ? <button className="primary" disabled={busy} onClick={() => void pick()}>{tonight.length ? "Find the rest" : "Pick tonight's videos"}</button>
        : <p>Talk to me first. Once I know what you care about, I'll pick videos for you here.</p>}
      <p role="status" className="muted">{status}</p>
      {resting && (
        <ul className="rows">
          {subjects.map((s) => {
            const q = encodeURIComponent(cleanQuery(s.about, names));
            return (
              <li key={s.about}>
                <div className="row-main"><strong>{s.about}</strong><span className="muted">{s.reason}</span></div>
                <a className="quiet" href={`https://www.youtube.com/results?search_query=${q}`} target="_blank" rel="noreferrer">YouTube</a>
                <a className="quiet" href={`https://www.tiktok.com/search?q=${q}`} target="_blank" rel="noreferrer">TikTok</a>
              </li>
            );
          })}
        </ul>
      )}
      <form className="inline-form" onSubmit={add}>
        <label>Add a YouTube, TikTok or Reels link<input name="link" type="url" required placeholder="https://" /></label>
        <button className="quiet">Add</button>
      </form>
    </Sheet>
  );
}
