import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { id: string; email: string; ip: string; createdAt: Date };
const h = vi.hoisted(() => ({ rows: [] as Row[], ip: "1.1.1.1", n: 0 }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": h.ip }) }));
vi.mock("@/lib/password", () => ({ tryDecryptPassword: (s: string | null) => s }));
vi.mock("@/lib/db", () => ({
  db: {
    user: { findUnique: async ({ where }: { where: { email: string } }) => (where.email === "a@x.com" ? { id: "u", email: "a@x.com", passwordEnc: "right" } : null) },
    loginAttempt: {
      create: async ({ data }: { data: { email: string; ip: string } }) => {
        const row = { ...data, id: String(++h.n), createdAt: new Date() };
        h.rows.push(row);
        return row;
      },
      findMany: async ({ where }: { where: { createdAt: { gte: Date }; OR: [{ email: string }, { ip: string }] } }) => h.rows.filter((r) => r.createdAt >= where.createdAt.gte && (r.email === where.OR[0].email || r.ip === where.OR[1].ip)),
      deleteMany: async ({ where }: { where: { id?: string; OR?: [{ email: string; ip: string }, unknown] } }) => {
        h.rows = h.rows.filter((r) => (where.id ? r.id !== where.id : !(r.email === where.OR![0].email && r.ip === where.OR![0].ip)));
      },
    },
  },
}));

import { passwordLogin } from "./password-login";

describe("password sign-in", () => {
  beforeEach(() => {
    h.rows = [];
    h.ip = "1.1.1.1";
  });
  it("lets the right password in and forgets the wrong tries before it", async () => {
    await passwordLogin("a@x.com", "wrong");
    expect(await passwordLogin(" A@x.com ", "right")).toMatchObject({ user: { id: "u" } });
    expect(h.rows).toEqual([]);
  });
  it("locks after five wrong tries, even with the right password, but not for someone elsewhere", async () => {
    for (let i = 0; i < 5; i++) expect(await passwordLogin("a@x.com", "wrong")).toEqual({ error: "invalid" });
    expect(await passwordLogin("a@x.com", "right")).toEqual({ error: "locked" });
    expect(h.rows).toHaveLength(5);
    h.ip = "2.2.2.2";
    expect(await passwordLogin("a@x.com", "right")).toMatchObject({ user: { id: "u" } });
  });
  it("opens again after 15 minutes", async () => {
    for (let i = 0; i < 6; i++) await passwordLogin("a@x.com", "wrong");
    for (const r of h.rows) r.createdAt = new Date(Date.now() - 16 * 60_000);
    expect(await passwordLogin("a@x.com", "right")).toMatchObject({ user: { id: "u" } });
  });
  it("stops guesses sent all at once, one address trying many accounts, and many addresses trying one account", async () => {
    const burst = await Promise.all(Array.from({ length: 30 }, () => passwordLogin("a@x.com", "wrong")));
    expect(burst.filter((r) => "error" in r && r.error === "invalid").length).toBeLessThanOrEqual(5);
    h.rows = [];
    for (let i = 0; i < 20; i++) await passwordLogin(`p${i}@x.com`, "wrong");
    expect(await passwordLogin("a@x.com", "right")).toEqual({ error: "locked" });
    h.rows = [];
    for (let i = 0; i < 50; i++) {
      h.ip = `9.9.9.${i}`;
      await passwordLogin("a@x.com", "wrong");
    }
    h.ip = "8.8.8.8";
    expect(await passwordLogin("a@x.com", "right")).toEqual({ error: "locked" });
  });
  it("answers the same for an unknown email as for a wrong password", async () => {
    expect(await passwordLogin("nobody@x.com", "x")).toEqual({ error: "invalid" });
  });
});
