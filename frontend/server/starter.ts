// Hands over an account prepared on this Mac, to the person it belongs to, in this app only.
// The file sits in private/, which git ignores, and the hosted site has no way to ask for it.
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function findStarter(root: string, who: string): Promise<unknown> {
  try {
    const file = JSON.parse(await readFile(join(root, "..", "private", "starter.json"), "utf8")) as { account?: { email?: string; username?: string } };
    const names = [file.account?.email, file.account?.username].map((n) => n?.toLowerCase());
    return who && names.includes(who.trim().toLowerCase()) ? file : null;
  } catch {
    return null;
  }
}
