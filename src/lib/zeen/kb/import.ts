/* The spreadsheet import: a CSV template (one row per trip, package, FAQ or info card), turned into rows the owner reviews before anything goes live.
   No dependency: a small CSV reader that copes with quotes, commas and line breaks inside quotes, and a byte-order mark from Excel. */

import { cleanFaq, type FaqFields } from "./faq";
import { cleanInfo, INFO_TYPES, type InfoFields, type InfoType } from "./info";
import { GROUPS, cleanPackage, type PackageFields } from "./package";
import { cleanTrip, emptyTrip, type TripFields } from "./trip";
import { formatMoney, parseCount, parseMoney, type Currency } from "./money";

export const MAX_IMPORT_BYTES = 1_000_000;
export const MAX_IMPORT_ROWS = 500;

export const TEMPLATE_COLUMNS = ["type", "name", "destination", "trip_type", "nights", "hotel", "stars", "board", "price_from_pp", "child_price", "deposit", "airports", "departures", "included", "not_included", "description", "group", "trip_name", "adults", "children", "infants", "total_price", "question", "answer", "category", "title", "content", "info_type", "baggage"] as const;
export type Column = (typeof TEMPLATE_COLUMNS)[number];

/** The file's text. Excel saves "CSV UTF-8", but its older CSV formats use the Windows character set, where £ and accents
    are single bytes that aren't valid UTF-8. Its "Unicode text" is UTF-16. */
export function decodeSheet(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** The character between cells: a comma, or the semicolon French and German Excel use, or a tab. Read from the first line that
    has any of them, because a title may sit above the headings. */
function separatorOf(text: string): string {
  const lines = text.split(/\r?\n|\r/, 10).map((line) => line.replace(/"[^"]*"/g, ""));
  const header = lines.find((line) => /[,;\t]/.test(line)) ?? "";
  return [";", "\t"].reduce((best, c) => (header.split(c).length > header.split(best).length ? c : best), ",");
}

/** Reads CSV text into rows of cells. Quoted cells may hold separators, doubled quotes and line breaks. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const separator = separatorOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === separator) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

const quote = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** The template to download: the header, and one example row for each kind, which the owner replaces. */
export function templateCsv(): string {
  const example = (o: Partial<Record<Column, string>>) => TEMPLATE_COLUMNS.map((c) => quote(o[c] ?? "")).join(",");
  return [
    TEMPLATE_COLUMNS.join(","),
    example({ type: "trip", name: "Example Beach Escape", destination: "Algarve, Portugal", trip_type: "Beach; Family", nights: "7", hotel: "Sea View Hotel", stars: "4", board: "Breakfast", price_from_pp: "790", child_price: "540", deposit: "150", airports: "London Gatwick; Manchester", departures: "14 Jun 2027; 21 Jun 2027", included: "Return flights; Airport transfers; Hotel", not_included: "Travel insurance", description: "Seven nights by the beach.", baggage: "23kg hold + 7kg cabin" }),
    example({ type: "package", name: "Example Family Package", group: "Family", trip_name: "Example Beach Escape", adults: "2", children: "2", infants: "0", total_price: "3200", deposit: "400", included: "Return flights; Family room", not_included: "Meals", baggage: "23kg hold + 7kg cabin" }),
    example({ type: "faq", question: "How much is the deposit?", answer: "The deposit is 150 per person.", category: "Booking & payments" }),
    example({ type: "info", title: "Opening hours", content: "Mon-Fri 9 to 5.", info_type: "hours" }),
  ].join("\r\n") + "\r\n";
}

export type ImportKind = "trip" | "package" | "faq" | "info";
export type ParsedRow = { rowNumber: number; kind: ImportKind; raw: Record<string, string>; fields: TripFields | PackageFields | FaqFields | InfoFields; issues: string[] };

const list = (v: string | undefined) => (v ?? "").split(/[;|]/).map((x) => x.trim()).filter(Boolean);

/** The one-line name of a parsed row. */
export const rowTitle = (r: Pick<ParsedRow, "kind" | "fields">) => r.kind === "faq" ? (r.fields as FaqFields).question : r.kind === "info" ? (r.fields as InfoFields).title : (r.fields as TripFields | PackageFields).name;

/** "7 nights" and "7 nuits" are 7; "4 stars" and "4*" are 4. */
const nightsText = (v: string | undefined) => v?.replace(/\s*(nights?|nuits?)$/i, "");
const starsText = (v: string | undefined) => v?.replace(/\s*(stars?|étoiles?|\*+|★+)$/i, "");
const groupOf = (v: string | undefined) => GROUPS.find((g) => g.toLowerCase() === (v ?? "").toLowerCase());

export const TRIP_NOT_FOUND = "Trip not found";
export const EXTRA_CELLS = "extra_cells";

/** Cells that were filled in but couldn't be used as written. Nothing is ever dropped or changed without saying so. */
function unread(kind: ImportKind, fields: ParsedRow["fields"], raw: Record<string, string>): string[] {
  const out: string[] = [];
  const check = (column: string, label: string, ok: boolean) => { if (raw[column] && !ok) out.push(`Check ${label}`); };
  if (kind === "trip") {
    const t = fields as TripFields;
    check("nights", "nights", t.nights !== null);
    check("child_price", "child price", t.seasons.some((s) => s.child !== null));
    check("stars", "stars", t.hotels.some((h) => h.stars !== null && h.stars === Number(starsText(raw.stars))));
    check("deposit", "deposit", t.deposit !== null);
  } else if (kind === "package") {
    const p = fields as PackageFields;
    check("group", "group", !!groupOf(raw.group));
    for (const who of ["adults", "children", "infants"] as const) check(who, who, parseCount(raw[who]) === p[who]);
    check("deposit", "deposit", p.deposit !== null);
  } else if (kind === "info") {
    check("info_type", "info type", (INFO_TYPES as readonly string[]).includes((raw.info_type ?? "").toLowerCase()));
  }
  if (raw[EXTRA_CELLS]) out.push("Check columns");
  return out;
}

/** Problems that mean the row needs a look before it goes live (it is added as a draft). */
export function rowIssues(kind: ImportKind, fields: ParsedRow["fields"], raw: Record<string, string> = {}): string[] {
  const missing =
    kind === "trip" ? ((fields as TripFields).seasons.some((s) => s.adult !== null) ? [] : ["Needs a price"])
    : kind === "package" ? ((fields as PackageFields).total === null ? ["Needs a price"] : [])
    : kind === "faq" ? ((fields as FaqFields).answer ? [] : ["Needs an answer"])
    : (fields as InfoFields).content ? [] : ["Needs content"];
  return [...missing, ...unread(kind, fields, raw)];
}

const KINDS: Record<string, ImportKind> = { trip: "trip", trips: "trip", package: "package", packages: "package", faq: "faq", faqs: "faq", info: "info" };
const norm = (s: string) => s.trim().toLowerCase();

/** Turns a CSV (header row first) into reviewable rows. Rows with no type or no name are returned as `skipped` with a reason. */
export function readSheet(csv: string, tripNames: Map<string, string> = new Map()) {
  return readRows(parseCsv(csv), tripNames);
}

/** The same, for a file already split into cells (Smart import renames its columns first, see smart-import.ts). */
export function readRows(allCells: string[][], tripNames: Map<string, string> = new Map(), rowsAbove = 0): { rows: ParsedRow[]; skipped: { rowNumber: number; reason: string }[]; error?: string } {
  // Title lines above the headings are passed over. `rowsAbove` keeps row numbers matching the owner's file.
  const found = allCells.slice(0, 10).findIndex((line) => line.some((c) => c.trim().toLowerCase() === "type"));
  const top = Math.max(0, found);
  const cells = allCells.slice(top);
  if (cells.length < 2) return { rows: [], skipped: [], error: "The file has no rows below the header." };
  const header = cells[0]!.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  if (!header.includes("type")) return { rows: [], skipped: [], error: `The first row must have a "type" column. We found: ${header.filter(Boolean).slice(0, 8).join(", ").slice(0, 160) || "nothing"}. Download the template to see the column names.` };
  if (cells.length - 1 > MAX_IMPORT_ROWS) return { rows: [], skipped: [], error: `That file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files.` };
  const rows: ParsedRow[] = [];
  const skipped: { rowNumber: number; reason: string }[] = [];
  cells.slice(1).forEach((line, i) => {
    const rowNumber = i + 2 + top + rowsAbove;
    const raw: Record<string, string> = {};
    header.forEach((h, j) => { if ((line[j] ?? "").trim()) raw[h] = (line[j] ?? "").trim(); });
    // Filled cells past the last column usually mean an unquoted comma has pushed everything sideways.
    const extra = line.slice(header.length).map((x) => x.trim()).filter(Boolean);
    if (extra.length) raw[EXTRA_CELLS] = extra.join(" | ");
    const kind = KINDS[(raw.type ?? "").toLowerCase()];
    if (!kind) return void skipped.push({ rowNumber, reason: raw.type ? `Unknown type "${raw.type}"` : "No type" });
    let fields: ParsedRow["fields"];
    if (kind === "trip") {
      const t = emptyTrip();
      const nights = nightsText(raw.nights);
      fields = cleanTrip({
        ...t, name: raw.name, destination: raw.destination, types: list(raw.trip_type), nights, description: raw.description,
        hotels: raw.hotel ? [{ name: raw.hotel, stars: starsText(raw.stars), board: raw.board || "Breakfast", nights }] : [],
        seasons: raw.price_from_pp || raw.child_price ? [{ name: "Standard", dates: "", adult: raw.price_from_pp, child: raw.child_price, single: null }] : [],
        deposit: raw.deposit, baggage: raw.baggage, airports: list(raw.airports), departures: list(raw.departures).map((d) => ({ date: d, from: "", seats: null })),
        departureMode: list(raw.departures).length ? "fixed" : "request",
        included: [...list(raw.included).map((label) => ({ label, state: "included" })), ...list(raw.not_included).map((label) => ({ label, state: "excluded" }))],
        includesFlights: list(raw.included).some((x) => /flight/i.test(x)),
      });
    } else if (kind === "package") {
      const group = groupOf(raw.group) ?? "Couple";
      fields = cleanPackage({ name: raw.name, group, description: raw.description, adults: raw.adults ?? 2, children: raw.children ?? 0, infants: raw.infants ?? 0, total: raw.total_price, deposit: raw.deposit, tripRef: tripNames.get((raw.trip_name ?? "").toLowerCase()) ?? null, included: list(raw.included).map((label) => ({ label, on: true })), notIncluded: list(raw.not_included).join(", "), baggage: raw.baggage });
    } else if (kind === "faq") fields = cleanFaq({ question: raw.question ?? raw.name, answer: raw.answer, category: raw.category });
    else fields = cleanInfo({ type: (INFO_TYPES as readonly string[]).includes((raw.info_type ?? "").toLowerCase()) ? (raw.info_type ?? "").toLowerCase() as InfoType : "other", title: raw.title ?? raw.name, content: raw.content });
    if (!rowTitle({ kind, fields })) return void skipped.push({ rowNumber, reason: "No name" });
    rows.push({ rowNumber, kind, raw, fields, issues: rowIssues(kind, fields, raw) });
  });
  // A package may name a trip further down the same file: it is linked when the trip has been added (importActions.ts).
  const inFile = new Set(rows.filter((r) => r.kind === "trip").map((r) => norm(rowTitle(r))));
  for (const r of rows) {
    if (r.kind === "package" && r.raw.trip_name && !(r.fields as PackageFields).tripRef && !inFile.has(norm(r.raw.trip_name))) r.issues.push(TRIP_NOT_FOUND);
  }
  return { rows, skipped };
}

/** The grey line under a row's name in the review: "7 nights · from £1,090 · Row 2". */
export function rowSummary(r: Pick<ParsedRow, "kind" | "fields" | "rowNumber" | "issues"> & { raw?: Record<string, string> }, currency: Currency = "GBP"): string {
  const noPrice = (written: string | undefined) => (written && parseMoney(written) === null ? `price "${written.slice(0, 30)}" couldn't be read` : "price cell is empty");
  const bits: string[] = [];
  if (r.kind === "trip") {
    const t = r.fields as TripFields;
    const prices = t.seasons.map((s) => s.adult).filter((n): n is number => n !== null);
    if (t.nights) bits.push(`${t.nights} nights`);
    bits.push(prices.length ? `from ${formatMoney(Math.min(...prices), currency)}` : noPrice(r.raw?.price_from_pp));
  } else if (r.kind === "package") {
    const p = r.fields as PackageFields;
    bits.push([`${p.adults}A`, p.children && `${p.children}C`].filter(Boolean).join(" "), p.total === null ? noPrice(r.raw?.total_price) : `${formatMoney(p.total, currency)} total`);
  } else if (r.kind === "faq") bits.push((r.fields as FaqFields).answer ? "Question and answer filled" : "Answer is empty");
  else bits.push((r.fields as InfoFields).content ? "Content filled" : "Content is empty");
  bits.push(`Row ${r.rowNumber}`);
  return bits.join(" · ");
}

