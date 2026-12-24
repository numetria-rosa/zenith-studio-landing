// Builds Zeen's country pages from the UK page: same content, with the country's language, currency and checkout links.
//   node scripts/build-zeen-country-pages.mjs
// Edit public/demos/uk/zeen-travel-advisor.html, run this, and every country follows. It stops if a sentence has no translation yet:
// add it to scripts/zeen-pages/<language>.json (English text -> translation; "£" amounts are converted here).
// None of the translations has been reviewed by a native speaker.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { swap } from "./zeen-pages/text.mjs";
import { COUNTRIES, PRICES } from "./zeen-pages/markets.mjs";

const UK = "public/demos/uk/zeen-travel-advisor.html";
const PATH = "/demo/uk/zeen-travel-advisor";
const json = (f) => JSON.parse(readFileSync(`scripts/zeen-pages/${f}.json`, "utf8"));
const LINKS = json("whop").links;
const UK_CHECKOUTS = { ch_znpSBYfSqqrpBlx: "Starter", ch_JWj6I98xItnZQGz: "Agency Pro", ch_Sgy6U8USfnNyDo7: "Starter yearly", ch_VlDwYX3drBFie06: "Agency Pro yearly" };
const KEEP = new Set(json("keep"));
const DICT = Object.fromEntries(["es", "fr", "it", "de", "sv", "ar"].map((l) => [l, json(l)]));
const EN = { "#departure": "From", "#country": "Country", "#europe": "Europe" };

/* ---------- the country menu ---------- */
const urlOf = (slug) => (slug === "uk" ? PATH : `${PATH}/${slug}`);
const SHORT = { GB: "UK", US: "US", AE: "UAE" };
const regionName = (region, lang) => (lang === "en" && SHORT[region]) || new Intl.DisplayNames([lang], { type: "region" }).of(region);
const MENU = [["uk", "GB", "GBP"], ["us", "US", "USD"], ["ca", "CA", "CAD"], null, ["es", "ES", "EUR"], ["fr", "FR", "EUR"], ["it", "IT", "EUR"], ["de", "DE", "EUR"], ["se", "SE", "SEK"], undefined, ["ae", "AE", "English"], ["ae-ar", "AE", "العربية"], ["sa", "SA", "English"], ["sa-ar", "SA", "العربية"]];
const CODE = { uk: "UK", us: "US", ca: "CA", ae: "UAE", "ae-ar": "UAE", sa: "KSA", "sa-ar": "KSA" };
function menu(slug, lang, d) {
  const items = MENU.map((m) => (m === null ? `<span class="sep">${d["#europe"]}</span>` : m === undefined ? '<span class="sep" style="padding:0" aria-hidden="true"></span>'
    : `<a href="${urlOf(m[0])}"${m[0] === slug ? ' aria-current="page"' : ""}>${regionName(m[1], lang)}<small>${m[2]}</small></a>`)).join("");
  const globe = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z"></path></svg>';
  const chev = '<svg class="chev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>';
  return `<details class="cc" id="cc"><summary aria-label="${d["#country"]}: ${regionName(MENU.find((m) => m?.[0] === slug)[1], lang)}">${globe}${CODE[slug] ?? slug.toUpperCase()}${chev}</summary><nav class="ccp" aria-label="${d["#country"]}">${items}</nav></details>`;
}
const SITE = "https://www.zenith-studio.site";
const hreflang = (slug) => (slug === "uk" ? "en-GB" : `${COUNTRIES[slug].lang}-${COUNTRIES[slug].region}`);
const HEAD = ["uk", ...Object.keys(COUNTRIES)].map((s) => `<link rel="alternate" hreflang="${hreflang(s)}" href="${SITE}${urlOf(s)}">`).join("") + `<link rel="alternate" hreflang="x-default" href="${SITE}${PATH}">`;
const fill = (html, name, value) => {
  const re = new RegExp(`(<!--countries:${name}-->)[\\s\\S]*?(<!--/countries:${name}-->)`);
  if (!re.test(html)) throw new Error(`The UK page has no countries:${name} marker`);
  return html.replace(re, (_, a, b) => a + value + b);
};

/* ---------- money ---------- */
const NBSP = "\u00a0";
const SIGN = { USD: "$", CAD: "$", EUR: "€", AED: "AED", SAR: "SAR", SEK: "kr" };
const number = (n, lang) => n.toLocaleString({ en: "en-GB", ar: "en-GB", fr: "fr-FR", es: "de-DE", it: "de-DE", de: "de-DE", sv: "sv-SE" }[lang]).replace(/\s/g, NBSP);
function money(n, c) {
  if (c.lang === "ar") return `${number(n, "ar")}${NBSP}${c.unit}`;
  if (c.currency === "EUR" || c.currency === "SEK") return `${number(n, c.lang)}${NBSP}${SIGN[c.currency]}`;
  return SIGN[c.currency].length > 1 ? `${SIGN[c.currency]}${NBSP}${number(n, "en")}` : `${SIGN[c.currency]}${number(n, "en")}`;
}
// Our own prices on the UK page -> the same thing in the country's currency. Any other amount belongs to the sample agency.
function ownPrices(currency) {
  const map = { [PRICES.GBP.pack]: PRICES[currency].pack };
  PRICES.GBP.plans.forEach((gbp, i) => { for (const months of [1, 10, 2]) map[gbp * months] = PRICES[currency].plans[i] * months; });
  return map;
}
const convert = (text, c, own) => text.replace(/£(\d{1,3}(?:[,\s]\d{3})+|\d+)/g, (_, raw) => { const n = Number(raw.replace(/[,\s]/g, "")); return money(own[n] ?? n * (c.sample ?? 1), c); }).replaceAll("£", c.lang === "ar" ? c.unit : SIGN[c.currency]);

/* ---------- English, but not British ---------- */
const NORTH_AMERICA = [[/\bmaths\b/g, "math"], [/\b([Ee])nquir/g, (_, e) => (e === "E" ? "Inquir" : "inquir")]];
const AMERICAN = [...NORTH_AMERICA, [/\b([Tt])raveller/g, "$1raveler"], [/\b([Cc])atalogue/g, "$1atalog"], [/\b(\d{1,2}) (June|August|May)\b/g, "$2 $1"]];

/* A page that reads right to left: the drawings, the dashboard screenshots and the chat keep their own direction. */
const RTL = `<style>
html[dir=rtl] body,html[dir=rtl] :is(button,input,select){font-family:'Noto Sans Arabic',var(--sans)}
html[dir=rtl] :is(h1,h2,h3,p,a,b,span,small,li,th,td,dt,dd,legend,label,figcaption,button,summary){letter-spacing:0!important}
html[dir=rtl] :is(.eyebrow,.zt-eyebrow,.ih-eyebrow,.trial-tag,.fact,.providers-label,.lt th,.st .n,.ctrl small,.zt-chip,.zt-inc,.ltag b,.ltag span,.bb .ai){font-family:'Noto Sans Arabic',var(--sans)!important}
html[dir=rtl] :is(h1,h2,h3){line-height:1.35!important}
.stack-fit,.zt-fit,.msgs{direction:ltr}
.ltag div,.msgs .bb:not([dir]),.msgs .sys{direction:rtl}
html[dir=rtl] :is(.st,.cmp thead th:first-child,.cmp tbody th,#tour .zt-chip){text-align:right}
html[dir=rtl] .trial li:not(:last-child)::before{left:auto;right:17px}
html[dir=rtl] .kv2 dd{text-align:left}
html[dir=rtl] .rec{margin-left:0;margin-right:8px}
html[dir=rtl] .st .pb{left:auto;right:0}
html[dir=rtl] #tour .zt-chip .bar i{left:auto;right:0}
html[dir=rtl] .btn-primary svg{transform:scaleX(-1)}
html[dir=rtl] .zword{font-family:"Fraunces",Georgia,serif}
html[dir=rtl] .zb .hp{left:auto;right:-9999px}
</style>`;
// Longer menu words than in English, so the full menu gives way to the short one sooner.
const wideNav = (px) => `<style>#tour .zt-chip{white-space:normal;letter-spacing:0;overflow-wrap:anywhere}.fact{white-space:normal}@media (max-width:${px}px){.nav .pill,.nav .nav-cta{display:none}.menu-btn{display:inline-flex}.mobile-menu{display:flex;flex-direction:column;gap:4px;padding:12px;margin-top:12px;border-radius:22px;background:rgba(12,14,20,.96);border:1px solid var(--line-2)}.mobile-menu a{padding:12px 14px;border-radius:14px;color:var(--frost);text-decoration:none;font-size:16px}.cc{margin-inline-start:auto}}</style>`;

let uk = fill(fill(readFileSync(UK, "utf8"), "head", HEAD), "menu", menu("uk", "en", EN));
if (uk !== readFileSync(UK, "utf8")) writeFileSync(UK, uk);
uk = fill(uk, "menu", ""); // each page gets its own below

mkdirSync("public/demos/uk/zeen-countries", { recursive: true });
for (const [slug, c] of Object.entries(COUNTRIES)) {
  const d = c.lang === "en" ? EN : DICT[c.lang];
  const own = ownPrices(c.currency);
  const missing = new Set();
  const say = (en) => {
    let t = en;
    if (c.lang !== "en") {
      t = d[en] ?? en;
      if (!(en in d) && !KEEP.has(en)) missing.add(en);
      t = t.replaceAll("{COUNTRY}", c.country).replaceAll("{CURRENCY}", c.money).replaceAll("{A}", c.airports[0]).replaceAll("{B}", c.airports[1]);
    } else {
      t = t.replace("London Heathrow", c.airports[0]).replace("Manchester", c.airports[1]).replace("For UK travel agencies", c.who).replace("Priced in pounds", c.priced);
      for (const [a, b] of c.region === "US" ? AMERICAN : c.region === "CA" ? NORTH_AMERICA : []) t = t.replace(a, b);
    }
    if (/\s$/.test(en) && !/\s$/.test(t)) t += " "; // "Answered from: "
    // The German and French sample messages on an Arabic page say "AED 1,000", not the Arabic word.
    return convert(t, KEEP.has(en) && c.lang === "ar" ? { ...c, lang: "en" } : c, own);
  };
  // The hero lists the ten languages by their own names; only the cards further down say "English", "French" in the page's language.
  const own25 = d.English;
  const cut = uk.indexOf('id="languages"');
  const part = (html, names) => { if (own25) { if (names) d.English = own25; else delete d.English; KEEP[names ? "delete" : "add"]("English"); } return convert(swap(html, say), c, own); };
  let html = part(uk.slice(0, cut), false) + part(uk.slice(cut), true);

  const guard = "/^(No match|Fixed safety|Complaint)/.test(t)";
  if (!html.includes(guard)) throw new Error("The demo's knowledge base check has changed");
  if (c.lang !== "en") html = html.replace(guard, JSON.stringify(["No match in your knowledge base", "Fixed safety reply", "Complaint: straight to a person"].map(say)) + ".indexOf(t) > -1");
  html = html.replace(`<dt>${say("From")}</dt>`, `<dt>${d["#departure"]}</dt>`)
    .replace(/<td>([\d,]+)<\/td>/g, (_, n) => `<td>${number(Number(n.replace(/,/g, "")), c.lang)}</td>`)
    .replace('<html lang="en">', `<html lang="${hreflang(slug)}"${c.lang === "ar" ? ' dir="rtl"' : ""}>`)
    .replace(/whop\.com\/checkout\/(ch_\w+)\//g, (_, id) => LINKS[`${slug.replace("-ar", "")} ${UK_CHECKOUTS[id]}`].replace("https://", ""));
  if (["fr", "es", "sv"].includes(c.lang)) html = html.replace('href="/en/privacy"', `href="/${c.lang}/privacy"`);
  html = fill(html, "menu", menu(slug, c.lang, d));
  if (c.lang !== "en") html = html.replace('<header class="nav"', wideNav(1240) + (c.lang === "ar" ? RTL : "") + '\n<header class="nav"');
  // "AED 1,399" is longer than "£299": smaller, so "/ month" stays beside it.
  if (SIGN[c.currency].length > 1) html = html.replace('<header class="nav"', '<style>.plans .pc .amt b{font-size:clamp(32px,2.9vw,40px)}</style>\n<header class="nav"');
  if (missing.size) throw new Error(`${slug}: not translated yet:\n  ${[...missing].join("\n  ")}`);
  if (html.includes("£")) throw new Error(`${slug}: a pound sign is left`);
  writeFileSync(`public/demos/uk/zeen-countries/${slug}.html`, html);
  console.log(slug, c.lang, c.currency, (html.length / 1024).toFixed(0) + " KB");
}
