export interface Embed { site: string; src: string; tall: boolean }

/** A player address for a YouTube, TikTok or Instagram link, or null if it isn't one. */
export function embedFor(link: string): Embed | null {
  let url: URL;
  try { url = new URL(link.trim()); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.replace(/^(www|m)\./, "");
  const id = (v: string | null | undefined) => (v && /^[\w-]{5,40}$/.test(v) ? v : null);
  const part = url.pathname.split("/").filter(Boolean);
  if (host === "youtu.be" || host === "youtube.com") {
    const short = part[0] === "shorts";
    const v = id(host === "youtu.be" ? part[0] : short ? part[1] : url.searchParams.get("v"));
    return !v ? null : { site: "YouTube", src: `https://www.youtube-nocookie.com/embed/${v}`, tall: short };
  }
  if (host === "tiktok.com") {
    const v = id(part[part.indexOf("video") + 1]);
    return v && part.includes("video") && /^\d+$/.test(v) ? { site: "TikTok", src: `https://www.tiktok.com/player/v1/${v}`, tall: true } : null;
  }
  if (host === "instagram.com") {
    const at = part.findIndex((x) => x === "reel" || x === "reels" || x === "p");
    const v = at >= 0 ? id(part[at + 1]) : null;
    return !v ? null : { site: "Instagram", src: `https://www.instagram.com/reel/${v}/embed`, tall: true };
  }
  return null;
}
