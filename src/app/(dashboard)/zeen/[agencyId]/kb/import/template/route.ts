import { templateCsv } from "@/lib/zeen/kb/import";

/** The spreadsheet template (CSV, opens in Excel). The same file for everyone, so there is nothing agency-specific to protect. */
export function GET() {
  return new Response(templateCsv(), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="zeen-knowledge-base-template.csv"', "Cache-Control": "public, max-age=3600" } });
}
