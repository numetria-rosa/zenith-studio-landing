import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/admin";
import { OWN_BROWSER_COOKIE } from "@/lib/static-html";

/* Remembers a signed-in admin's browser, so its visits to the public pages are not counted, on a VPN or not.
   Called by the admin menu; 400 days is the longest a browser keeps a cookie, and every admin visit renews it. */
export async function POST() {
  if (!(await requireAdmin())) return new Response("not found", { status: 404 });
  (await cookies()).set(OWN_BROWSER_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 400 * 86_400 });
  return new Response(null, { status: 204 });
}
