// Makes the light colours of Zeen's pages from the dark ones: every colour in the UK page's styles keeps its hue and gets the opposite
// lightness. Writes public/brand/zeen-light.css, used by the UK page and every country page (same styles).
//   node scripts/build-zeen-light.mjs          (build-zeen-country-pages.mjs runs it too)
import { readFileSync, writeFileSync } from "node:fs";
import postcss from "postcss";

const LIGHT = 'html[data-theme="light"]';
const COLOURED = /^(--.*|color|background(-.*)?|border(-(top|right|bottom|left|inline-start|inline-end|color))?(-color)?|box-shadow|text-shadow|fill|stroke|outline(-color)?|caret-color|accent-color)$/;
const KEEP = /\.island|phone|bezel|\.fl\b|\.zv|#zv|video|::backdrop/i; // the phone's black frame, flags and the video window stay as they are

/** The same colour with the opposite lightness, dark enough to read on white. */
export function flip(r, g, b, a = 1) {
  const [R, G, B] = [r, g, b].map((v) => v / 255), hi = Math.max(R, G, B), lo = Math.min(R, G, B), d = hi - lo, l = (hi + lo) / 2;
  if (d < 0.13) { // greys: near-black turns white, white turns our navy ink, and small grey print goes darker than its mirror to stay readable
    const t = (1 - l) * (l > 0.4 && l < 0.7 && a === 1 ? 0.65 : 1), ink = [18, 20, 43], out = ink.map((i) => Math.round(i + (255 - i) * Math.min(1, t * 1.03)));
    return a === 1 ? `rgb(${out})` : `rgba(${out},${a})`;
  }
  const s = d / (1 - Math.abs(2 * l - 1)), h = 60 * (hi === R ? ((G - B) / d + 6) % 6 : hi === G ? (B - R) / d + 2 : (R - G) / d + 4);
  const L = l > 0.35 ? Math.min(0.27, 1 - l) : 1 - l * 0.45;
  return `hsla(${Math.round(h)},${Math.round(Math.min(s, 0.85) * 100)}%,${Math.round(L * 100)}%,${a})`;
}
const hex = (h) => (h.length < 6 ? [...h].map((c) => c + c).join("") : h).match(/../g).map((x) => parseInt(x, 16));
/** One colour as written in the CSS: #hex, rgb() or rgba(). */
export function flipOne(c) {
  if (c.startsWith("#")) { const [r, g, b, a = 255] = hex(c.slice(1)); return flip(r, g, b, +(a / 255).toFixed(2)); }
  const n = c.match(/[\d.]+/g).map(Number);
  return flip(n[0], n[1], n[2], n[3] ?? 1);
}
/** Soft coloured glows look muddy when darkened, so gradients keep their hues as they are. */
const isHue = (c) => { const n = c.startsWith("#") ? hex(c.slice(1)) : c.match(/[\d.]+/g).map(Number); return Math.max(n[0], n[1], n[2]) - Math.min(n[0], n[1], n[2]) > 60; };
/** Shadows stay dark, only softer. */
const shadow = (v) => v.replace(/rgba\(0,\s*0,\s*0,\s*([\d.]+)\)/g, (_, a) => `rgba(18,20,43,${(a * 0.35).toFixed(2)})`);

export function lightCss(html) {
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n"), root = postcss.parse(css);
  root.walkAtRules(/keyframes|font-face|import/, (a) => a.remove());
  root.walkComments((c) => c.remove());
  root.walkDecls((d) => {
    if (!COLOURED.test(d.prop) || (d.prop.startsWith("--") && !/#|rgb/.test(d.value))) return void d.remove();
    d.value = d.value.split(/(rgba?\([^)]*\)|#[0-9a-f]{3,8}\b)/i).map((p, i) => (i % 2 ? (/gradient/.test(d.value) && isHue(p) ? p : /shadow/.test(d.prop) && /^rgba\(0,\s*0,\s*0/.test(p) ? shadow(p) : flipOne(p)) : p)).join("");
  });
  root.walkRules((r) => {
    if (r.selectors.some((s) => KEEP.test(s)) || !r.nodes.length) return void r.remove();
    r.selectors = r.selectors.map((s) => (/^(:root|html)\b/.test(s) ? s.replace(/^(:root|html)/, LIGHT) : `${LIGHT} ${s}`));
  });
  root.walkAtRules((a) => { if (!a.nodes?.length) a.remove(); });
  const attrs = [...new Set([...html.matchAll(/(?:stroke|fill|stop-color)="#(?:7FF0BD|F5F6F8|FFD27A|05060A|BDF5DD|04140C)"/gi)].map((m) => m[0]))]
    .map((a) => { const [p, v] = a.replaceAll('"', "").split("="); return `${LIGHT} [${p}="${v}"]{${p}:${flipOne(v)}}`; });
  return `/* Written by scripts/build-zeen-light.mjs from public/demos/uk/zeen-travel-advisor.html. Do not edit by hand. */\n${root.toString().replace(/\n\s*\n+/g, "\n").trim()}\n${attrs.join("\n")}\n${LIGHT}{color-scheme:light}\n`;
}
export const writeLight = () => writeFileSync("public/brand/zeen-light.css", lightCss(readFileSync("public/demos/uk/zeen-travel-advisor.html", "utf8")));
if (process.argv[1]?.endsWith("build-zeen-light.mjs")) writeLight();
