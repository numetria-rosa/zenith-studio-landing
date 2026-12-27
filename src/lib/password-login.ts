import { headers } from "next/headers";
import type { User } from "@prisma/client";
import { db } from "@/lib/db";
import { tryDecryptPassword } from "@/lib/password";

/* The one password check behind /sign-in and /admin/login, with a limit on wrong guesses. Both pages open the same accounts, so
   a limit on one of them alone would protect nothing. Someone locked out can still use "Forgot password". */
export const LOGIN_LIMITS = { windowMs: 15 * 60_000, sameEmailAndIp: 5, sameIp: 20, sameEmail: 50 };

/** `recent` holds the wrong guesses of the last 15 minutes, this one included. */
export function tooManyGuesses(recent: { email: string; ip: string }[], email: string, ip: string): boolean {
  const n = (f: (r: { email: string; ip: string }) => boolean) => recent.filter(f).length;
  return n((r) => r.email === email && r.ip === ip) > LOGIN_LIMITS.sameEmailAndIp || n((r) => r.ip === ip) > LOGIN_LIMITS.sameIp || n((r) => r.email === email) > LOGIN_LIMITS.sameEmail;
}

export async function passwordLogin(rawEmail: string, password: string): Promise<{ user: User } | { error: "invalid" | "locked" }> {
  const email = rawEmail.trim().toLowerCase().slice(0, 200);
  if (!email || !password) return { error: "invalid" };
  // Vercel sets this header itself, a visitor can't choose it: https://vercel.com/docs/headers/request-headers#x-forwarded-for
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  // Saved before counting, so guesses sent at the same moment all see each other.
  const attempt = await db.loginAttempt.create({ data: { email, ip } });
  const recent = await db.loginAttempt.findMany({ where: { createdAt: { gte: new Date(Date.now() - LOGIN_LIMITS.windowMs) }, OR: [{ email }, { ip }] }, select: { email: true, ip: true } });
  if (tooManyGuesses(recent, email, ip)) {
    // Not kept: the wait runs from the wrong guesses, it doesn't start again each time the person tries.
    await db.loginAttempt.deleteMany({ where: { id: attempt.id } });
    return { error: "locked" };
  }

  const user = await db.user.findUnique({ where: { email } });
  if (!user || tryDecryptPassword(user.passwordEnc) !== password) return { error: "invalid" };
  await db.loginAttempt.deleteMany({ where: { OR: [{ email, ip }, { createdAt: { lt: new Date(Date.now() - 86_400_000) } }] } });
  return { user };
}
