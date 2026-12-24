// Finds every piece of text a visitor can read on the Zeen page, and puts another language in its place.
// swap(html, fn): fn gets each piece of English and returns what to show. Used by scripts/build-zeen-country-pages.mjs.
const ATTR = /\b(aria-label|placeholder|content|alt)="([^"]*[A-Za-z]{2}[^"]*)"/g;
const SKIP = /^(width=device|utf-8|\/|https?:)/;
const words = (s) => /[A-Za-z]{2}/.test(s.replace(/&\w+;/g, ""));
const squash = (s) => s.replace(/\s+/g, " ").trim();
// The only text in the scripts: the two data lists, and these strings.
const JS = ["Close menu", "Open menu", "Answered from: ", "Waiting for a question", "Answers come from the trips, packages and FAQs you add.", "Your team", "No action needed", "Your team gets an email when a chat needs a person.", "Zeen · AI", "Sarah · your team", "Pause demo", "Play demo", "typing…", "online", "Pause tour", "Play tour", "Sending...", "Thank you. Your request is with us and we will reply by email.", "That did not send. Please email hello@zenith-studio.site instead."];
const quote = (s) => "'" + s.replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "'";
const lits = (s) => s.replace(/</g, "\\u003c");

export function swap(html, fn) {
  return html.split(/(<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>)/g).map((part) => {
    if (part.startsWith("<style")) return part;
    if (part.startsWith("<script")) {
      part = part.replace(/var SCENES = (\[.*\]);/, (_, j) => {
        const S = JSON.parse(j);
        for (const s of S) {
          for (const m of s.msgs) { m.t = fn(m.t); if (m.lead) for (const k in m.lead) m.lead[k] = fn(m.lead[k]); }
          s.side.kb = s.side.kb.map(fn); if (s.side.alert) s.side.alert = s.side.alert.map(fn);
        }
        return "var SCENES = " + lits(JSON.stringify(S)) + ";";
      }).replace(/var CH = (\[.*\]);/, (_, j) => "var CH = " + lits(JSON.stringify(JSON.parse(j).map((c) => [...c.slice(0, 3).map(fn), c[3]]))) + ";");
      for (const s of JS) if (part.includes(quote(s))) part = part.split(quote(s)).join(quote(fn(s)));
      return part;
    }
    // A menu choice is sent to us as its text, so it keeps the English one as its value.
    part = part.replace(/<option>([^<]+)</g, (_, t) => `<option value="${t}">${t}<`);
    return part.replace(/>([^<>]+)(?=<)/g, (m, t) => (words(t) ? ">" + t.match(/^\s*/)[0] + fn(squash(t)) + t.match(/\s*$/)[0] : m))
      .replace(ATTR, (m, a, v) => (SKIP.test(v) ? m : `${a}="${fn(v)}"`));
  }).join("");
}

/** Every different piece of English on the page, in order. */
export function pieces(html) { const seen = new Set(); swap(html, (s) => (seen.add(s), s)); return [...seen]; }
