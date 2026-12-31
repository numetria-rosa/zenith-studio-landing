// Builds Zeen's country pages from the UK page: same content, with the country's language, currency and checkout links.
//   node scripts/build-zeen-country-pages.mjs
// Edit public/demos/uk/zeen-travel-advisor.html, run this, and every country follows. It stops if a sentence has no translation yet:
// add it to scripts/zeen-pages/<language>.json (English text -> translation; "£" amounts are converted here).
// None of the translations has been reviewed by a native speaker.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { writeLight } from "./build-zeen-light.mjs";
import { swap } from "./zeen-pages/text.mjs";
import { COUNTRIES, PRICES } from "./zeen-pages/markets.mjs";

const UK = "public/demos/uk/zeen-travel-advisor.html";
const PATH = "/demo/uk/zeen-travel-advisor";
const json = (f) => JSON.parse(readFileSync(`scripts/zeen-pages/${f}.json`, "utf8"));
const LINKS = json("whop").links;
const UK_CHECKOUTS = { ch_znpSBYfSqqrpBlx: "Starter", ch_JWj6I98xItnZQGz: "Agency Pro", ch_Sgy6U8USfnNyDo7: "Starter yearly", ch_VlDwYX3drBFie06: "Agency Pro yearly" };
const KEEP = new Set(json("keep"));
const DICT = Object.fromEntries(["es", "fr", "it", "de", "sv", "ar"].map((l) => [l, json(l)]));
const EN = { "#departure": "From", "#country": "Country", "#europe": "Europe", "#mideast": "Middle East" };

/* ---------- the country menu ---------- */
const urlOf = (slug) => (slug === "uk" ? PATH : `${PATH}/${slug}`);
// The everyday short names: the official ones ("Vereinigte Arabische Emirate") do not fit beside the language switch.
const SHORT = { "en AE": "UAE", "de AE": "VAE", "fr AE": "Émirats", "es AE": "Emiratos", "it AE": "Emirati", "sv AE": "Emiraten", "ar AE": "الإمارات", "ar SA": "السعودية" };
const regionName = (region, lang) => SHORT[`${lang} ${region}`] ?? new Intl.DisplayNames([lang], { type: "region" }).of(region);
// The English page first, then the one in the country's own language: a row with both has a language switch.
const MENU = [["uk", "GB", "GBP"], ["us", "US", "USD"], ["ca", "CA", "CAD"], "#europe", ["es-en", "ES", "EUR", "es"], ["fr-en", "FR", "EUR", "fr"], ["it-en", "IT", "EUR", "it"], ["de-en", "DE", "EUR", "de"], ["se-en", "SE", "SEK", "se"], "#mideast", ["ae", "AE", "AED", "ae-ar"], ["sa", "SA", "SAR", "sa-ar"]];
const CODE = { GB: "UK", AE: "UAE", SA: "KSA" };
const OWN = { es: ["ES", "Español"], fr: ["FR", "Français"], it: ["IT", "Italiano"], de: ["DE", "Deutsch"], sv: ["SV", "Svenska"], ar: ["عربي", "العربية"] };
const FLAGS = {
  GB: '<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#C8102E" stroke-width="1.6"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#C8102E" stroke-width="3.4"/>',
  US: '<rect width="30" height="20" fill="#fff"/><path d="M0 0h30v1.54H0zM0 3.08h30v1.54H0zM0 6.15h30v1.54H0zM0 9.23h30v1.54H0zM0 12.31h30v1.54H0zM0 15.38h30v1.54H0zM0 18.46h30V20H0z" fill="#B22234"/><rect width="13" height="10.77" fill="#3C3B6E"/>',
  ES: '<rect width="30" height="20" fill="#AA151B"/><rect y="5" width="30" height="10" fill="#F1BF00"/>',
  FR: '<rect width="10" height="20" fill="#002654"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#CE1126"/>',
  IT: '<rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#CE2B37"/>',
  DE: '<rect width="30" height="6.67" fill="#000"/><rect y="6.67" width="30" height="6.67" fill="#DD0000"/><rect y="13.33" width="30" height="6.67" fill="#FFCE00"/>',
  SE: '<rect width="30" height="20" fill="#006AA7"/><path d="M10.5 0V20M0 10H30" stroke="#FECC02" stroke-width="4"/>',
  AE: '<rect width="30" height="20" fill="#fff"/><rect width="30" height="6.67" fill="#00732F"/><rect y="13.33" width="30" height="6.67" fill="#000"/><rect width="8" height="20" fill="#FF0000"/>',
  CA: '<rect width="30" height="20" fill="#fff"/><path d="M0 0h7.5v20H0zM22.5 0H30v20h-7.5z" fill="#D52B1E"/><path d="M15 4l1.2 2.2 1.5-.7-.6 3 1.9-1.6.4 1.1 2-.2-.8 1.8.9.6-3 2.4.3 1.2-3.4-.4v2.6h-.8v-2.6l-3.4.4.3-1.2-3-2.4.9-.6-.8-1.8 2 .2.4-1.1 1.9 1.6-.6-3 1.5.7z" fill="#D52B1E"/>',
  SA: '<rect width="30" height="20" fill="#006C35"/><path d="M8.5 6.8h13M9.5 9.4h11" stroke="#fff" stroke-width="1.5" stroke-dasharray="2.6 .7"/><path d="M9 13.4h12" stroke="#fff" stroke-width="1"/>',
};
const flag = (region) => `<svg class="fl" viewBox="0 0 30 20" aria-hidden="true">${FLAGS[region]}</svg>`;
const icon = (cls, size, path) => `<svg class="${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"></path></svg>`;
function menu(slug, lang, d) {
  const items = MENU.map((m) => {
    if (typeof m === "string") return `<span class="sep">${d[m]}</span>`;
    const [id, region, currency, local] = m;
    const here = slug === id || slug === local;
    const name = regionName(region, lang);
    const own = local && COUNTRIES[local].lang; // the row's own language: it stays on when the reader already reads it
    const to = own === lang ? local : id;
    const opt = (s, l, text, full) => `<a href="${urlOf(s)}" hreflang="${l}" lang="${l}" aria-label="${name}, ${full}"${s === to ? ' class="on"' : ""}>${text}</a>`;
    const langs = local ? `<span class="ln">${opt(id, "en", "EN", "English")}${opt(local, own, ...OWN[own])}</span>` : "";
    return `<div class="r${here ? " on" : ""}">${flag(region)}<a class="m" href="${urlOf(to)}"${here ? ' aria-current="page"' : ""}>${name}</a>${langs}<small>${currency}</small>${icon("ck", 16, "M5 12.5l4.5 4.5L19 7.5")}</div>`;
  }).join("");
  const [id, region, currency] = MENU.find((m) => m[0] === slug || m[3] === slug);
  return `<details class="cc" id="cc"><summary aria-label="${d["#country"]}: ${regionName(region, lang)}, ${currency}">${flag(region)}${CODE[region] ?? region}<small>${currency}</small>${icon("chev", 14, "M6 9l6 6 6-6")}</summary><nav class="ccp" aria-label="${d["#country"]}">${items}</nav></details>`;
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
  if (c.lang === "en" && c.currency === "SEK") return `SEK${NBSP}${number(n, "en")}`;
  if (c.lang !== "en" && (c.currency === "EUR" || c.currency === "SEK")) return `${number(n, c.lang)}${NBSP}${SIGN[c.currency]}`;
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
html[dir=rtl] :is(.eyebrow,.zt-eyebrow,.ih-eyebrow,.trial-tag,.fact,.providers-label,.lt th,.st .n,.ctrl small,.zt-chip,.zt-inc,.ltag b,.ltag span,.bb .ai,.rq-m){font-family:'Noto Sans Arabic',var(--sans)!important}
html[dir=rtl] :is(h1,h2,h3){line-height:1.35!important}
.stack-fit,.zt-fit,.msgs{direction:ltr}
.ltag div,.msgs .bb:not([dir]),.msgs .sys{direction:rtl}
html[dir=rtl] :is(.st,.cmp thead th:first-child,.cmp tbody th,#tour .zt-chip){text-align:right}
html[dir=rtl] .trial li:not(:last-child)::before{left:auto;right:17px}
html[dir=rtl] .kv2 dd{text-align:left}
html[dir=rtl] .rec{margin-left:0;margin-right:8px}
html[dir=rtl] .st .pb{left:auto;right:0}
html[dir=rtl] #tour .zt-chip .bar i{left:auto;right:0}
html[dir=rtl] :is(.btn-primary,.rq-bt) svg{transform:scaleX(-1)}
html[dir=rtl] .zword{font-family:"Fraunces",Georgia,serif}
html[dir=rtl] .rq .hp{left:auto;right:-9999px}
</style>`;
// Longer menu words than in English, so the full menu gives way to the short one sooner.
const wideNav = (px) => `<style>#tour .zt-chip{white-space:normal;letter-spacing:0;overflow-wrap:anywhere}.fact{white-space:normal}@media (max-width:${px}px){.nav .pill,.nav .nav-cta{display:none}.menu-btn{display:inline-flex}.mobile-menu{display:flex;flex-direction:column;gap:4px;padding:12px;margin-top:12px;border-radius:22px;background:rgba(12,14,20,.96);border:1px solid var(--line-2)}.mobile-menu a{padding:12px 14px;border-radius:14px;color:var(--frost);text-decoration:none;font-size:16px}.cc{margin-inline-start:auto}}</style>`;

let uk = fill(fill(readFileSync(UK, "utf8"), "head", HEAD), "menu", menu("uk", "en", EN));
if (uk !== readFileSync(UK, "utf8")) writeFileSync(UK, uk);
uk = fill(uk, "menu", ""); // each page gets its own below
const VAT = " Prices are before VAT. If your agency is VAT registered, tick the box for buying as a business at checkout and enter your VAT number, and no VAT is added. If not, 20% UK VAT is added."; // the UK tax: on the UK page only
if (!uk.includes(VAT)) throw new Error("The UK page's VAT sentence has changed");
uk = uk.replace(VAT, "");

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
    // The space before % (and before : ; ! ? in French) must not let the sign fall onto the next line.
    if (c.lang !== "en") t = t.replace(c.lang === "fr" ? / ([:;!?%»])/g : / (%)/g, NBSP + "$1");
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
    .replace(/whop\.com\/checkout\/(ch_\w+)\//g, (_, id) => LINKS[`${slug.slice(0, 2)} ${UK_CHECKOUTS[id]}`].replace("https://", ""));
  if (["fr", "es", "sv"].includes(c.lang)) html = html.replace('href="/en/privacy"', `href="/${c.lang}/privacy"`);
  // The voice is English: the French page shows French subtitles from the start.
  if (c.lang === "fr") {
    const track = '<track kind="captions" srclang="en" label="English" src="/demos/uk/zeen/zeen-walkthrough.vtt">';
    if (!html.includes(track)) throw new Error("The walkthrough's captions have changed");
    html = html.replace(track, `<track kind="subtitles" srclang="fr" label="Français" src="/demos/uk/zeen/zeen-walkthrough-fr.vtt" default>${track}`);
    html = html.replace('<header class="nav"', '<style>.zv-b .btn{bottom:clamp(56px,22%,120px)}</style>\n<header class="nav"'); // the play button above the subtitles, not on them
  }
  html = fill(html, "menu", menu(slug, c.lang, d));
  if (c.lang !== "en") html = html.replace('<header class="nav"', wideNav(1240) + (c.lang === "ar" ? RTL : "") + '\n<header class="nav"');
  // "AED 1,399" is longer than "£299": smaller, so "/ month" stays beside it.
  if (SIGN[c.currency].length > 1) html = html.replace('<header class="nav"', '<style>.plans .pc .amt b{font-size:clamp(32px,2.9vw,40px)}</style>\n<header class="nav"');
  if (missing.size) throw new Error(`${slug}: not translated yet:\n  ${[...missing].join("\n  ")}`);
  if (html.includes("£")) throw new Error(`${slug}: a pound sign is left`);
  writeFileSync(`public/demos/uk/zeen-countries/${slug}.html`, html);
  console.log(slug, c.lang, c.currency, (html.length / 1024).toFixed(0) + " KB");
}
writeLight(); // the light colours follow the UK page too
