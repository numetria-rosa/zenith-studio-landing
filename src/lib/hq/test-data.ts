import { cookies } from "next/headers";

/* Zenith HQ hides the owner's own test clients and agencies (isTest) unless the switch at the bottom of the menu is on. */
const COOKIE = "hq_test_data";

export const showTestData = async () => (await cookies()).get(COOKIE)?.value === "1";

export async function setShowTestData(on: boolean) {
  const jar = await cookies();
  if (on) jar.set(COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/admin", maxAge: 86_400 });
  else jar.delete({ name: COOKIE, path: "/admin" });
}
