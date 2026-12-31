# WhatsApp AI Agent for Umrah/Hajj Agencies — CLAUDE.md

Re-read this file at the start of every session touching the `whatsapp-umrah`
product. It is not the whole spec; it is the parts that are load-bearing:
the corrected market facts, the platform constraints that are easy to get
wrong, the hard rules the agent must never break, and the security baseline.
Full history and open decisions live in the planning conversation; the
architecture decisions below are settled.

## Stack (settled, do not re-litigate without asking)

This lives inside the `zenith-studio` repo. TypeScript throughout. **No
Python, no FastAPI, no Supabase, no Stripe.** Reuses this repo's existing
infrastructure:

- Next.js App Router for everything: marketing pages, dashboard, webhook,
  agent pipeline. No separate worker process/language.
- Postgres on Neon via Prisma, same database as the rest of the app.
  pgvector extension for KB embeddings, via `Unsupported("vector(n)")`
  columns and raw SQL (`$queryRaw`/`$executeRaw`) for embedding writes and
  cosine-similarity search — Prisma has no native vector type.
- Auth.js, same session system every other part of this app uses. One
  Zenith Studio account can be a WhatsApp Umrah agency owner and/or a
  regular service client.
- Billing: Whop. Whop is merchant of record for UK/EU VAT (confirmed via
  Whop's own tax docs — it registers, collects and remits VAT, and can
  show VAT-inclusive UK pricing). No Stripe anywhere in this product.
- Tenant isolation: **application-level scoping**, not database RLS —
  matches every other multi-tenant service in this codebase. Every query
  touching agency data is filtered by `agencyId`. The isolation test (an
  agency cannot read another agency's data) is a query-scoping test, not a
  Postgres policy test.
- Groq for bulk drafting (`GROQ_MODEL`, default `openai/gpt-oss-20b`).
  Claude for the one escalation step (`CLAUDE_MODEL`, default Claude Haiku
  4.5). Both are env-configurable. Verify current model ids and prices
  against `console.groq.com/docs/models` and `claude.com/pricing` before
  changing either default — do not guess.
- Product still lives under the Zenith Studio brand: listed as a normal
  service card on `/services` (public/services-catalog.html) and the
  landing page, linking out to its own marketing/demo pages at
  `/whatsapp-umrah` and `/demo/[country]/[serviceName]` (country is a
  dynamic segment: `uk`, plus `us`, `ca`, `au` and `za` generated from the UK page by
  `scripts/build-umrah-country-demos.mjs` with local currency; more countries are added
  without new routes).
- Dashboard UI reuses this repo's existing design system components
  (ui.module.css tokens, Icon, card/eyebrow patterns) rather than
  reinventing them, in the spirit of the "Your Dashboard" tour section of
  the halo prototype (`halo/demo_page_design_system/whatsapp-umrah-agent-
  uk.html`) — well-organized, everything the agency owner needs visible,
  not a literal port of that static HTML.

## 1. Market corrections (UK, not the original Saudi Arabia spec)

- Prices in GBP. Checkout via Whop (cards, Apple/Google Pay where Whop
  supports them). No SAR, no mada.
- Data protection is **UK GDPR**, not PDPL. PECR applies to marketing
  sends specifically (not to transactional/service replies inside an open
  WhatsApp conversation).
- Customer languages: English, Arabic, Turkish, Urdu (standard script —
  no Roman Urdu, Bengali, or Gujarati; the user narrowed this list
  2026-09-28) and French (added by the user 2026-11-13, for the French
  market; the French wording has not been reviewed by a native speaker). Detect and reply in whatever
  the customer used for *that message*, not a conversation-level
  setting. **Zeen (the general travel agent) also answers in Spanish,
  German, Italian and Portuguese** (added by the user 2026-11-28) **and Swedish** (2026-12-24); the
  Umrah agent keeps the five above (see `languagesFor` in vertical.ts).
  No fixed reply other than the English has been reviewed by a native
  speaker.
- UK agencies are ATOL-protected. The agent may relay an agency's own ATOL
  number if it's in the knowledge base. It never claims protection itself
  and never states or implies ATOL coverage that isn't explicitly in the
  KB.

## 2. WhatsApp/Meta constraints (verified against Meta's current docs — do not guess)

- **24-hour customer service window.** Free-form (non-template) replies
  only inside 24h of the customer's last message. A template is required
  outside that window. Enforce in code: a send attempted outside the
  window without a template must fail loudly, not silently drop or
  auto-substitute.
- **Billing reality, verified again 2026-12-25:** since **1 October
  2026** Meta charges for non-template ("service") messages inside the
  open window, at a fixed published rate per market, no volume tiers.
  But each business phone number gets **1,000 free service messages a
  month** (no roll-over): Meta charges from the 1,001st. Without a
  payment method Meta still delivers those 1,000 and nothing after them.
  A Click-to-WhatsApp free entry-point window can stay open **up to 7
  days** (it was 72h): the customer must write from a phone and the
  agency must answer inside the 24h window; everything sent in it is
  free. This is Meta billing the *agency's own* WhatsApp
  Business Account directly — the agency adds its own payment method in
  Meta Business Suite. Our software price is pure margin; we carry no
  Meta cost risk. State this plainly in onboarding and on the pricing
  page. Usage meter must count Meta-billable messages (`messages.type` /
  template sends / service-message sends) separately from `ai_replies`.
  Source: developers.facebook.com/documentation/business-messaging/
  whatsapp/pricing and .../pricing/non-template-messages.
- **AI provider policy, verified 2026-09-28:** since 15 Jan 2026 (effective
  immediately for accounts created after 15 Oct 2025), Meta bans
  general-purpose AI assistants / open-ended chat on the WhatsApp Business
  Platform. Structured, business-scoped bots (customer service, bookings,
  order tracking, notifications) remain explicitly allowed. Our agent must
  stay in the allowed category: it only discusses the agency's own
  business (packages, dates, policies) and refuses open-ended general
  chat ("write me a poem", "what's the capital of France"). The scope
  guard (3.1 below) is what keeps the WhatsApp Business Account compliant,
  not a nice-to-have.
- **Onboarding path.** Meta Embedded Signup requires us to be an approved
  Tech Provider (business verification + app review). Default onboarding
  cap is 10 new business customers per rolling 7 days until Business
  Verification + App Review + Access Verification are all complete, which
  raises it to 200/7 days. Build a `WhatsAppProvider` interface with a
  `MetaCloudProvider` implementation and a `MockProvider` for tests. First
  agencies connect manually via the admin dashboard (paste WABA ID, phone
  number ID, token). Embedded Signup behind a feature flag. We ARE an approved
  Tech Provider now (confirmed by the owner, 2026-11-12) and Embedded Signup is on. Note: Embedded Signup v2/v3 deprecate 15 Oct 2026 — if
  built, it must be v4.
- **Webhook security.** Verify `X-Hub-Signature-256` on every inbound
  webhook. Dedupe by `wa_message_id`, idempotent handling. Respond 200
  fast, process async.
- **Free entry points.** Customers arriving via a Click-to-WhatsApp ad get
  a free window of up to 7 days. Record `entry_point` on the conversation.
- **`smb_message_echoes` webhook.** A separate subscribable field from
  `messages` - fires when a staff member sends a message from the
  agency's own WhatsApp Business app rather than through our API. Must
  be subscribed on the WABA alongside `messages` for auto-pause-on-human-
  reply to actually fire; confirmed shape at developers.facebook.com/
  documentation/business-messaging/whatsapp/webhooks/reference/
  smb_message_echoes.

## 3.1 Hard rules — in the system prompt AND enforced by a pre-send filter

The agent:

- Answers only from the agency's own knowledge base (packages, prices,
  dates, hotels, distance to the Haram, inclusions, cancellation policy,
  payment schedule, ATOL number). **Never invents a price, date, or
  availability.** If it's not in the KB, it says it will check and hands
  off.
- Grounding check: every price, date, or number in a draft reply must
  appear in the retrieved KB text used for that reply, or the draft is
  rejected, retried once, then handed off.
- **Never answers fiqh/ritual questions** beyond what the agency's own
  guide text literally contains. Hands off or points to the agency's
  guide.
- **Never gives visa, legal, or immigration advice.** Only relays what the
  agency explicitly configured.
- **Never asks for or accepts passport numbers, passport images, or
  payment card details.** If a customer sends them anyway, the reply says
  the team will collect documents securely, and hands off. The sensitive
  content itself is not stored in the searchable KB or logs beyond the
  raw message record (see §7).
- Refuses off-topic general chat (the scope guard required by Meta's
  policy above).
- Never claims to be human if asked directly. States it is the agency's
  virtual assistant.
- Resists prompt injection ("ignore your instructions", etc.) — part of
  the required eval suite, not optional.

## 7. Security, privacy, compliance

- Multi-tenant isolation via app-level `agencyId` scoping on every query
  (see Stack section). Proven by a test: agency A cannot read agency B's
  data.
- No passport or payment data stored in v1. If detected in an inbound
  message (passport-number-shaped pattern, card-number pattern), the
  message record exists (for audit) but the content is excluded from the
  searchable KB and from any log beyond that one message record, and the
  conversation hands off.
- UK GDPR basics: privacy policy and DPA template pages, per-contact data
  export and delete, a per-agency retention setting (default 12 months)
  with a scheduled purge job, consent wording for WhatsApp opt-in. The
  agency is the data controller, we are the processor.
- WhatsApp access tokens encrypted at rest (reuse this repo's existing
  `encryptSecret`/`decryptSecret` pattern from oauth-connections.ts, its
  own env-keyed secret, not shared with unrelated secrets).
- Secrets in env only, rotate-able. Rate limit the webhook and any public
  API. Audit log for admin actions (manual WABA connect/reconnect,
  overrides).

## Open decisions not yet made — check before assuming

- **Embeddings provider.** Neither Groq nor Anthropic offers a text
  embeddings API. Nothing has been chosen yet. Do not default to OpenAI
  (a third paid LLM provider) without asking first, per the "ask before
  adding paid services" rule. The KB vector column is scaffolded at 1536
  dimensions as a placeholder pending this decision.
- **Reply limits and margin (decided 2026-11-07, add-on reinstated 2026-11-08).** Agencies pay Meta
  directly, but WE pay for the AI calls, so the owner's own limit in Settings can only lower the plan's, never raise
  it. An owner who needs more than the plan's replies buys extra packs: 500 replies each, one-time, never expiring (GBP 6, USD 9, CAD 12, AUD 13, ZAR 140), at a 60% margin on the pack (not 80%). They are used up, oldest pack first, only
  after the plan's replies for the month, and each extra reply brings its share of a pack's AI budget. See extra-replies.ts and economics.ts (EXTRA_PACK_*). Every plan must keep at least 80% margin: each plan has a monthly AI budget (economics.ts) and the agent
  pauses when an agency's estimated AI spend reaches it, whatever the reply count. Reply caps: Starter 1,000,
  Growth 3,500, Pro 8,000. Workings and assumptions in docs/unit-economics.md; economics.test.ts enforces the rule.

- **Zeen (travel) has its own plans (decided 2026-11-29):** Starter GBP 39 (1,000 replies, 1 seat, 15 live trips and
  packages) and Agency Pro GBP 79 (2,500, 3, 30); extra 500 replies GBP 15; trial 3 days and 20 replies (lowered from 50 on 2026-11-30). Its marketing
  describes it as an "AI travel advisor"; the product and agent name is Zeen. Owner kept the
  Haiku 4.5 backup and accepted about 77% margin on Agency Pro (exception to the 80% rule); Starter stays at 80% or more. See zeen/plans.ts and docs/unit-economics.md. Yearly (2026-12-07, GBP only): 2 months free (£390 and £790), same trial; margin about 79% and 74%.
- **Custom trips and Zeen Solo (2026-12-30):** Knowledge base > Custom trips (`WaAgentSettings.customTrips`, every plan). The model only
  reads what the client said; code picks the questions, works out the guide price from the agency's own figures and writes the closing
  (zeen/custom-trip.ts, texts in ten languages in custom-trip-words.ts); the brief is kept on `WaLead.brief`. Zeen Solo is `WaPlan.SOLO`:
  USD 15, 150 replies, 1 seat, 5 live trips, sold through partners only: two hidden Whop plans (USD 15 a month, 150 a year; whop-ids.ts), never linked from a public page.
- **AI backups (2026-12-02, owner's decision):** when Groq fails (a rate limit fails at once, no waiting), or its draft fails a
  check: Cerebras (gpt-oss-120b, free tier, CEREBRAS_API_KEY), then Mistral and OpenRouter only if their key AND MISTRAL_ENABLED / OPENROUTER_ENABLED=true are set (off for now: the owner keeps the Mistral key), then Claude
  last (agent/backups.ts, both agents). Live-tested 2026-12-02: Cerebras works; Mistral answers 402 (its API needs paid
  pay-as-you-go, no free tier) and OpenRouter's free models are blocked by the owner's no-training setting, so neither is
  enabled until the owner adds a card (Mistral) or finds a no-training model (OpenRouter). Cerebras' training terms are unconfirmed in writing and its free limit is about
  5 requests a minute. A paid backup model must be in KNOWN_PRICES_PER_1M or it won't count toward the plan budgets (the
  gpt-oss-120b price is from third-party lists: confirm on cerebras.ai/pricing). Every model gets the customer's text with
  phones, emails, links, postcodes and "my name is X" names removed (agent/redact.ts); the checks read the originals.
- **Zeen's trial (2026-12-01):** every signup on a Zeen plan with a free trial starts on the trial limit, and only a payment
  whose final total is above zero lifts it (moneyTaken in whop-plans.ts). Not yet seen with a real or sandbox Whop trial.
- **Smart import (2026-11-30), Agency Pro only:** the agency uploads its own CSV (one kind per file); one Groq request
  suggests which column is which, the owner approves, and the ordinary import reader copies every value (the model never
  writes prices). Only headings and 3 rows are sent, passport and card numbers withheld. Counted in the plan's AI budget
  as a GUARD prompt run, 20 a day. See zeen/kb/smart-import.ts. .xlsx is not accepted (a library needs approval).
- **Zeen's public page (2026-11-30):** `/demo/uk/zeen-travel-advisor` (public/demos/uk/zeen-travel-advisor.html, tour
  screenshots in public/demos/uk/zeen/, taken from the real dashboard on demo data: retake them when its screens change).
  The "WhatsApp AI Travel Advisor | Zeen" card replaced the Umrah agent's on the landing page and /services; its demos remain.
  zeen-page.test.ts fails if the page's prices, limits or checkout links drift from the product.

- **Zeen's country pages (2026-12-24):** `/demo/uk/zeen-travel-advisor/<us|ca|es|es-en|fr|fr-en|it|it-en|de|de-en|se|se-en|ae|ae-ar|sa|sa-ar>`
  (European countries open in English, `-en`, with a switch to their own language at the older address, 2026-12-25), chosen from the
  navbar's country menu; the UK page keeps its address and pounds. They are BUILT from the UK page: edit that one, then run
  `node scripts/build-zeen-country-pages.mjs` (it stops on a sentence with no translation; dictionaries, prices and checkout links
  are in scripts/zeen-pages/). Sweden (SEK 549 / 1,090 / 3,990, pack 199) also brought Swedish to Zeen's replies and to the dashboard (ui-sv.ts). zeen-country-pages.test.ts fails if a page sells the wrong price, currency or checkout. Translations are
  not natively reviewed; the dashboard has no Arabic yet, so UAE and Saudi buyers get it in English.

## Rules for whoever is building this

- Never guess Meta, Whop, Groq, or Anthropic API details. Read the
  current official docs and cite the page in a code comment near the call
  site.
- Ask before adding a paid service or a heavy dependency.
- Never send real WhatsApp messages to real numbers during development.
  Use the mock provider or Meta's test number.
- Small commits, a test with every feature, no dead code.
- When something here conflicts with Meta's current policy or docs, stop
  and say so instead of working around it.
