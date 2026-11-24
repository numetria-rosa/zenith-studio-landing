/* The spreadsheet import: a CSV template (one row per trip, package, FAQ or info card), turned into rows the owner reviews before anything goes live.
   No dependency: a small CSV reader that copes with quotes, commas and line breaks inside quotes, and a byte-order mark from Excel. */

import { cleanFaq, type FaqFields } from "./faq";
import { cleanInfo, INFO_TYPES, type InfoFields, type InfoType } from "./info";
import { GROUPS, cleanPackage, type PackageFields } from "./package";
import { cleanTrip, emptyTrip, type TripFields } from "./trip";
import { formatMoney, type Currency } from "./money";

export const MAX_IMPORT_BYTES = 1_000_000;
export const MAX_IMPORT_ROWS = 500;

export const TEMPLATE_COLUMNS = ["type", "name", "destination", "trip_type", "nights", "hotel", "stars", "board", "price_from_pp", "child_price", "deposit", "airports", "departures", "included", "not_included", "description", "group", "trip_name", "adults", "children", "infants", "total_price", "question", "answer", "category", "title", "content", "info_type"] as const;
export type Column = (typeof TEMPLATE_COLUMNS)[number];

/** Reads CSV text into rows of cells. Quoted cells may hold commas, doubled quotes and line breaks. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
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
    else if (c === ",") { row.push(cell); cell = ""; }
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
    example({ type: "trip", name: "Example Beach Escape", destination: "Algarve, Portugal", trip_type: "Beach; Family", nights: "7", hotel: "Sea View Hotel", stars: "4", board: "Breakfast", price_from_pp: "790", child_price: "540", deposit: "150", airports: "London Gatwick; Manchester", departures: "14 Jun 2027; 21 Jun 2027", included: "Return flights; Airport transfers; Hotel", not_included: "Travel insurance", description: "Seven nights by the beach." }),
    example({ type: "package", name: "Example Family Package", group: "Family", trip_name: "Example Beach Escape", adults: "2", children: "2", infants: "0", total_price: "3200", deposit: "400", included: "Return flights; Family room", not_included: "Meals" }),
    example({ type: "faq", question: "How much is the deposit?", answer: "The deposit is 150 per person.", category: "Booking & payments" }),
    example({ type: "info", title: "Opening hours", content: "Mon-Fri 9 to 5.", info_type: "hours" }),
  ].join("\r\n") + "\r\n";
}

export type ImportKind = "trip" | "package" | "faq" | "info";
export type ParsedRow = { rowNumber: number; kind: ImportKind; raw: Record<string, string>; fields: TripFields | PackageFields | FaqFields | InfoFields; issues: string[] };

const list = (v: string | undefined) => (v ?? "").split(/[;|]/).map((x) => x.trim()).filter(Boolean);

/** The one-line name of a parsed row. */
export const rowTitle = (r: Pick<ParsedRow, "kind" | "fields">) => r.kind === "faq" ? (r.fields as FaqFields).question : r.kind === "info" ? (r.fields as InfoFields).title : (r.fields as TripFields | PackageFields).name;

/** Problems that mean the row needs a look before it goes live (it is added as a draft). */
export function rowIssues(kind: ImportKind, fields: ParsedRow["fields"]): string[] {
  if (kind === "trip") { const t = fields as TripFields; return t.seasons.some((s) => s.adult !== null) ? [] : ["Needs a price"]; }
  if (kind === "package") { const p = fields as PackageFields; return p.total === null ? ["Needs a price"] : []; }
  if (kind === "faq") return (fields as FaqFields).answer ? [] : ["Needs an answer"];
  return (fields as InfoFields).content ? [] : ["Needs content"];
}

/** Turns a CSV (header row first) into reviewable rows. Rows with no type or no name are returned as `skipped` with a reason. */
export function readSheet(csv: string, tripNames: Map<string, string> = new Map()): { rows: ParsedRow[]; skipped: { rowNumber: number; reason: string }[]; error?: string } {
  const cells = parseCsv(csv);
  if (cells.length < 2) return { rows: [], skipped: [], error: "The file has no rows below the header." };
  const header = cells[0]!.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  if (!header.includes("type")) return { rows: [], skipped: [], error: "The first row must have a \"type\" column. Download the template to see the columns." };
  if (cells.length - 1 > MAX_IMPORT_ROWS) return { rows: [], skipped: [], error: `That file has more than ${MAX_IMPORT_ROWS} rows. Split it into smaller files.` };
  const rows: ParsedRow[] = [];
  const skipped: { rowNumber: number; reason: string }[] = [];
  cells.slice(1).forEach((line, i) => {
    const rowNumber = i + 2;
    const raw: Record<string, string> = {};
    header.forEach((h, j) => { if ((line[j] ?? "").trim()) raw[h] = (line[j] ?? "").trim(); });
    const kind = (raw.type ?? "").toLowerCase() as ImportKind;
    if (!["trip", "package", "faq", "info"].includes(kind)) return void skipped.push({ rowNumber, reason: raw.type ? `Unknown type "${raw.type}"` : "No type" });
    let fields: ParsedRow["fields"];
    if (kind === "trip") {
      const t = emptyTrip();
      fields = cleanTrip({
        ...t, name: raw.name, destination: raw.destination, types: list(raw.trip_type), nights: raw.nights, description: raw.description,
        hotels: raw.hotel ? [{ name: raw.hotel, stars: raw.stars, board: raw.board || "Breakfast", nights: raw.nights }] : [],
        seasons: raw.price_from_pp ? [{ name: "Standard", dates: "", adult: raw.price_from_pp, child: raw.child_price, single: null }] : [],
        deposit: raw.deposit, airports: list(raw.airports), departures: list(raw.departures).map((d) => ({ date: d, from: "", seats: null })),
        departureMode: list(raw.departures).length ? "fixed" : "request",
        included: [...list(raw.included).map((label) => ({ label, state: "included" })), ...list(raw.not_included).map((label) => ({ label, state: "excluded" }))],
        includesFlights: list(raw.included).some((x) => /flight/i.test(x)),
      });
    } else if (kind === "package") {
      const group = GROUPS.find((g) => g.toLowerCase() === (raw.group ?? "").toLowerCase()) ?? "Couple";
      fields = cleanPackage({ name: raw.name, group, description: raw.description, adults: raw.adults ?? 2, children: raw.children ?? 0, infants: raw.infants ?? 0, total: raw.total_price, deposit: raw.deposit, tripRef: tripNames.get((raw.trip_name ?? "").toLowerCase()) ?? null, included: list(raw.included).map((label) => ({ label, on: true })), notIncluded: list(raw.not_included).join(", ") });
    } else if (kind === "faq") fields = cleanFaq({ question: raw.question ?? raw.name, answer: raw.answer, category: raw.category });
    else fields = cleanInfo({ type: (INFO_TYPES as readonly string[]).includes((raw.info_type ?? "").toLowerCase()) ? (raw.info_type ?? "").toLowerCase() as InfoType : "other", title: raw.title ?? raw.name, content: raw.content });
    if (!rowTitle({ kind, fields })) return void skipped.push({ rowNumber, reason: "No name" });
    rows.push({ rowNumber, kind, raw, fields, issues: rowIssues(kind, fields) });
  });
  return { rows, skipped };
}

/** The grey line under a row's name in the review: "7 nights · from £1,090 · Row 2". */
export function rowSummary(r: Pick<ParsedRow, "kind" | "fields" | "rowNumber" | "issues">, currency: Currency = "GBP"): string {
  const bits: string[] = [];
  if (r.kind === "trip") {
    const t = r.fields as TripFields;
    const prices = t.seasons.map((s) => s.adult).filter((n): n is number => n !== null);
    if (t.nights) bits.push(`${t.nights} nights`);
    bits.push(prices.length ? `from ${formatMoney(Math.min(...prices), currency)}` : "price cell is empty");
  } else if (r.kind === "package") {
    const p = r.fields as PackageFields;
    bits.push([`${p.adults}A`, p.children && `${p.children}C`].filter(Boolean).join(" "), p.total === null ? "price cell is empty" : `${formatMoney(p.total, currency)} total`);
  } else if (r.kind === "faq") bits.push((r.fields as FaqFields).answer ? "Question and answer filled" : "Answer is empty");
  else bits.push((r.fields as InfoFields).content ? "Content filled" : "Content is empty");
  bits.push(`Row ${r.rowNumber}`);
  return bits.join(" · ");
}

