/* The agency's approved WhatsApp message templates, which are the only thing that can be sent once the 24-hour window closes.

   Listing: GET /{WABA_ID}/message_templates, permission whatsapp_business_management
   (developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates and
   developers.facebook.com/documentation/business-messaging/whatsapp/templates/template-management, read 2026-11-27).
   The two pages write the status filter in different letter cases, so approval is checked here instead of in the query.
   The response is { data: [{ name, language, status, category, parameter_format, components: [{ type, text }] }], paging }. */

const GRAPH = "https://graph.facebook.com/v26.0";

export type TemplateOption = { name: string; language: string; category: string; body: string; /** How many {{1}}, {{2}}... the body needs. */ params: number };

type RawTemplate = { name?: unknown; language?: unknown; status?: unknown; category?: unknown; parameter_format?: unknown; components?: unknown };

/** Keeps the templates this app can send: approved, with a text body, numbered variables only, and no header or button that
    needs a value (the sender only fills in the body). */
export function usableTemplates(raw: unknown): TemplateOption[] {
  const data = (raw as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  return (data as RawTemplate[]).flatMap((t) => {
    if (typeof t.name !== "string" || typeof t.language !== "string" || String(t.status).toUpperCase() !== "APPROVED") return [];
    const parts = Array.isArray(t.components) ? (t.components as { type?: unknown; text?: unknown; buttons?: unknown; format?: unknown }[]) : [];
    const body = parts.find((c) => String(c.type).toUpperCase() === "BODY");
    if (!body || typeof body.text !== "string") return [];
    const vars = body.text.match(/\{\{[^}]+\}\}/g) ?? [];
    if (vars.some((v) => !/^\{\{\d+\}\}$/.test(v))) return [];
    const needsOtherValue = parts.some((c) => {
      const type = String(c.type).toUpperCase();
      if (type === "HEADER") return String(c.format ?? "TEXT").toUpperCase() !== "TEXT" || /\{\{/.test(String(c.text ?? ""));
      if (type === "BUTTONS") return /\{\{/.test(JSON.stringify(c.buttons ?? []));
      return false;
    });
    if (needsOtherValue) return [];
    return [{ name: t.name, language: t.language, category: String(t.category ?? ""), body: body.text, params: new Set(vars).size }];
  });
}

export async function listApprovedTemplates(wabaId: string, accessToken: string, fetcher: typeof fetch = fetch): Promise<{ ok: true; templates: TemplateOption[] } | { ok: false; error: string }> {
  try {
    const res = await fetcher(`${GRAPH}/${encodeURIComponent(wabaId)}/message_templates?fields=name,language,status,category,parameter_format,components&limit=100`, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return { ok: false, error: `Meta did not return your templates (${res.status}).` };
    return { ok: true, templates: usableTemplates(await res.json()) };
  } catch {
    return { ok: false, error: "Could not reach Meta to load your templates." };
  }
}

/** The body with its variables filled in, as the customer will see it (and as it is saved in the chat). */
export const fillTemplate = (body: string, params: string[]) => body.replace(/\{\{(\d+)\}\}/g, (m, n) => params[Number(n) - 1] ?? m);
