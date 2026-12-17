import type { Answer, DayState, Item, PhotoSlot } from "../../../shared/schema.ts";

/** Where data lives. `local` is this browser; `remote` is the AWS backend. */
export interface Store {
  mode: "local" | "remote";
  loadDay(date: string): Promise<DayState>;
  save(item: Item): Promise<void>;
  remove(key: string): Promise<void>;
  /** Sends the day to the coach. The reply and tomorrow's plan arrive via loadDay. */
  startDebrief(date: string, answers: Answer[]): Promise<void>;
  makePlan(date: string): Promise<void>;
  /** Stores the image and returns the reference to keep on the profile. */
  uploadPhoto(slot: PhotoSlot, photo: Blob): Promise<string>;
  loadDemo(date: string): Promise<void>;
  clearDemo(date: string): Promise<void>;
  /** Everything he has saved, for moving to another device. Local mode only. */
  everything?(): Item[];
  /** Asks the account for anything another device saved. True when it worked. */
  refresh?(): Promise<boolean>;
}

export const remoteConfig = {
  apiUrl: (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, ""),
  userPoolId: import.meta.env.VITE_USER_POOL_ID as string | undefined,
  userPoolClientId: import.meta.env.VITE_USER_POOL_CLIENT_ID as string | undefined,
};

export const isRemote = Boolean(remoteConfig.apiUrl);
