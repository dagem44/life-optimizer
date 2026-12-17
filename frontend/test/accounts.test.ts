import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Weight } from "../../shared/schema.ts";
import { changePassword, createAccount, packAccount, signIn, unpackAccount } from "../src/data/accounts.ts";
import { fillAccount, makeLocalStore, startAccount } from "../src/data/local.ts";

const date = "2026-12-16";
const device = () => {
  const data = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) });
};
beforeEach(device);
const weight: Weight = { kind: "weight", date, lb: 180 };

describe("accounts on one device", () => {
  it("sign in by name or email, and refuse a wrong password", async () => {
    const a = await createAccount("Sam", "sam@example.com", "longenough");
    expect((await signIn("sam", "longenough")).id).toBe(a.id);
    expect((await signIn("SAM@example.com", "longenough")).id).toBe(a.id);
    await expect(signIn("sam", "nope")).rejects.toThrow("Wrong password");
    await expect(createAccount("sam", "other@example.com", "longenough")).rejects.toThrow("taken");
  });
  it("start clean, and never see each other's data or memory", async () => {
    const a = await createAccount("A", "a@example.com", "longenough"), b = await createAccount("B", "b@example.com", "longenough");
    startAccount(a.id, "A");
    startAccount(b.id, "B");
    const [sa, sb] = [makeLocalStore(a.id), makeLocalStore(b.id)];
    await sa.save(weight);
    await sa.save({ kind: "memory", facts: [], core: { about: "Secret.", people: "", now: "", style: "", avoid: "" }, asked: ["SQ"], updatedAt: "" });
    expect(await sb.loadDay(date)).toMatchObject({ weights: [], goals: [], profile: { name: "B", demoFields: [] }, memory: { asked: [] } });
    expect((await sa.loadDay(date)).memory.core.about).toBe("Secret.");
  });
  it("change their password", async () => {
    const a = await createAccount("A", "a@example.com", "password");
    await expect(changePassword(a.id, "wrong", "something-new")).rejects.toThrow("current");
    await changePassword(a.id, "password", "something-new");
    await expect(signIn("a", "password")).rejects.toThrow();
    expect((await signIn("a", "something-new")).id).toBe(a.id);
  });
});

describe("moving to another device", () => {
  it("carries everything over, and still asks for the password there", async () => {
    const a = await createAccount("A", "a@example.com", "longenough");
    startAccount(a.id, "A");
    const store = makeLocalStore(a.id);
    await store.save(weight);
    const file = JSON.parse(JSON.stringify(packAccount(a, store.everything!())));
    expect(JSON.stringify(file)).not.toContain("longenough");

    device();
    const { account, items } = unpackAccount(file);
    fillAccount(account.id, items);
    await expect(signIn("a", "guess")).rejects.toThrow("Wrong password");
    const there = makeLocalStore((await signIn("a", "longenough")).id);
    expect((await there.loadDay(date)).weights).toEqual([weight]);
  });
  it("refuses anything that isn't an account file", () => {
    for (const bad of [null, {}, { app: "life-optimizer" }, "x", { app: "other", account: {}, items: [] }]) expect(() => unpackAccount(bad)).toThrow("account file");
  });
});
