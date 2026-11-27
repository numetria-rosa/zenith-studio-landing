import { randomUUID } from "node:crypto";
import { MetaCloudWhatsAppProvider } from "./meta";
import type { SendTextResult, SendTemplateResult, WhatsAppProvider } from "./types";

/* The one place that decides whether a message really goes to WhatsApp. Local development, tests and preview
   deployments never send (CLAUDE.md: never send real WhatsApp messages during development). To send from a
   local machine on purpose (Meta's test number), set WHATSAPP_ALLOW_REAL_SENDS=1. */

export function realSendsAllowed(env: Record<string, string | undefined> = process.env): boolean {
  if (env.WHATSAPP_ALLOW_REAL_SENDS === "1") return true;
  if (env.VERCEL_ENV === "preview" || env.VERCEL_ENV === "development") return false;
  return env.NODE_ENV === "production";
}

/** Accepts every message and sends nothing. The ids are unique so stored messages never collide. */
export class BlockedWhatsAppProvider implements WhatsAppProvider {
  async sendText(): Promise<SendTextResult> {
    return { ok: true, waMessageId: `not-sent-${randomUUID()}` };
  }
  async sendTemplate(): Promise<SendTemplateResult> {
    return { ok: true, waMessageId: `not-sent-${randomUUID()}` };
  }
}

export const createWhatsAppProvider = (accessToken: string): WhatsAppProvider => (realSendsAllowed() ? new MetaCloudWhatsAppProvider(accessToken) : new BlockedWhatsAppProvider());
