import { serveStaticHtml } from "@/lib/static-html";
import { COUNTRIES } from "../../../../../../scripts/zeen-pages/markets.mjs";

/* /demo/uk/zeen-travel-advisor/<market>: Zeen's page for one country (fr, us, ae-ar...), with its language, currency and
   checkout links. The files are built from the UK page by scripts/build-zeen-country-pages.mjs. */
export async function GET(request: Request, { params }: { params: Promise<{ slug: string; serviceName: string; market: string }> }) {
  const { slug, serviceName, market } = await params;
  if (slug !== "uk" || serviceName !== "zeen-travel-advisor" || !Object.hasOwn(COUNTRIES, market)) return new Response("Not found", { status: 404 });
  return serveStaticHtml(request, `demos/uk/zeen-countries/${market}.html`);
}
