# Unit economics — WhatsApp AI Agent for Umrah/Hajj agencies

Numbers below are computed from verified provider pricing (checked
2026-09-28), not the original spec's working assumption. Re-run this
calculation against real `WaPromptRun` data once agencies are live — this
is a starting estimate, not a promise. FX used throughout: $1 ≈ £0.78,
itself an estimate — use the real rate when this actually matters (e.g.
setting prices), not for a rough monthly cost projection.

## Per-reply LLM cost (revised 2026-11-07)

The first version of this document assumed a reply is ~800 input and ~150 output tokens. That stopped being true:
every message now carries the whole system prompt (14 rules), **every package** of the agency, the worked-out
quotes table, the occasions calendar, up to 12 messages of history and what the lead already told us. Measured on a
four-package agency that is about 13,200 characters, **~4,600 input tokens** with the JSON schema, and a reply of
~300 output tokens. The quotes table grows with every package (about 460 characters each), so a 30-package agency
(the most we put in one prompt) is ~12,500 input tokens.

Prices ($ per million tokens, checked 2026-11-07 against third-party trackers that agree with the figures verified on
2026-09-28; confirm on the providers' own pages before they decide a price): Groq gpt-oss-20b $0.075 in / $0.30 out;
Claude Haiku 4.5 $1 in / $5 out. Dollars to pounds at 0.80 (deliberately above the ~0.78 market rate).

```
Groq draft, every reply, 4 packages:  4,600 x 0.075/1e6 + 300 x 0.30/1e6 = $0.000435  (£0.00035)
Claude escalation, when a guard fails: 4,600 x 1/1e6      + 300 x 5/1e6   = $0.0061    (£0.0049)

Escalation rate is unmeasured. The guards are stricter than before (grounding, prompt leak, unsupported promise),
so plan on 35%, not the old 10%:

Planning cost per reply = £0.00035 + 0.35 x £0.0049 = £0.0021, rounded up to £0.0025 for the query-translation call.
Worst case, every reply escalates:  4 packages £0.0053, 30 packages £0.012.
```

The planning figure is `PLANNING_COST_PER_REPLY_GBP` in `economics.ts`. Replace it with the real average from
`WaPromptRun.costEstimateCents` once there is traffic.

## The 80% margin rule and how it is enforced

Rule (the owner's, 2026-11-07): every plan keeps at least **80% of its price** after what it costs us. Meta bills the
agency directly, so it is not our cost. What is: Whop's fee, a share of hosting, and the AI calls. Only the AI calls
move with usage, so each plan gets a monthly **AI budget**:

```
budget = (20% of price - Whop fee - hosting share) x 0.9 safety, rounded down to 50p
Starter £49  : 9.80 -  3.76 - 1.00 = 5.04 -> £4.50
Growth  £99  : 19.80 - 7.36 - 1.50 = 10.94 -> £9.50
Pro     £199 : 39.80 - 14.56 - 2.00 = 23.24 -> £20.50
```

Two limits then apply, whichever bites first (`withinCap` in `entitlements.ts`):

1. **The AI budget, a hard stop.** The agent pauses when this month's estimated AI spend for the agency (the sum of
   `WaPromptRun.costEstimateCents`, real chats and Simulator tests) reaches the budget. Because it is measured in
   money, a month of long conversations, a big knowledge base or lots of Claude escalations cannot push the margin
   under 80%. At the budget the margin is still >= 80% (`economics.test.ts` fails if prices, caps or budgets are
   changed so that it is not).
2. **The reply count, the promise.** Starter 1,000 replies, Growth 3,500, Pro 8,000 a month. Sized so the count
   times the planning cost fits inside the budget (Starter 1,000 x £0.0025 = £2.50 of a £4.50 budget). An agency may
   set its own lower limit in Settings; it can never raise it above the plan's, because the plan limit is what our
   cost is sized to.

At the planning cost a Starter agency spends about £2.50 of AI a month, margin ~ 85% (hosting included); the budget only binds in an
unusual month. Growth and Pro were previously 4,000 and 10,000 replies; those were lowered so the count fits the
budget (neither plan is on sale yet).

The Simulator runs the real model, so it counts too: its runs are saved without a conversation and add to the
monthly spend, and it is limited to 60 test messages a day.

Not covered by the estimate: the query-translation call (a few hundred tokens, in the 10% safety), and any run on a
model other than the two priced defaults (it logs no cost, so it would not count: price a new model in
`pipeline.ts` before switching to it).

## Embeddings cost (Voyage AI)

`voyage-4-lite`, $0.02/1M tokens. **The first 200 million tokens are free
for the whole account**, shared across every agency, not per-agency — so
this cost is genuinely $0 until cumulative usage across all agencies
crosses 200M tokens, which at the volumes below would take well over 100
agency-months. Modelled here anyway, for when that changes:

- KB content (ingestion + edits): ~20,000 tokens/agency/month, a
  generous estimate for an agency actively updating packages.
- Query embeddings: one short embed call per customer message that needs
  KB retrieval, ~100 tokens each — roughly one per AI reply.

| Plan | Reply cap | Query tokens/mo | + KB tokens | Total tokens/mo | Cost (post-free-tier) |
|---|---|---|---|---|---|
| Starter | 1,000 | 100,000 | 20,000 | 120,000 | $0.0024 (£0.002) |
| Growth | 4,000 | 400,000 | 20,000 | 420,000 | $0.0084 (£0.007) |
| Pro | 10,000 | 1,000,000 | 20,000 | 1,020,000 | $0.0204 (£0.016) |

## Whop's fee — the real cost driver, not AI

Confirmed from Whop's own fee docs: base card processing is 2.7% + $0.30
per transaction, +1.5% for a non-domestic card, +1% for currency
conversion. **Not fully confirmed:** Whop's docs don't clearly separate a
platform fee from the processing fee, and don't explicitly state whether
these rates differ for recurring subscription charges vs. one-time
charges, or whether the optional "tax & remittance" fee (2%, the service
that makes Whop the UK VAT merchant of record) is mandatory once VAT
collection is switched on for a product. **Verify the exact effective
rate directly with Whop for a UK GBP recurring subscription before this
number goes into real pricing decisions.**

Working estimate used below, until that's confirmed: **2.7% + 1.5%
(non-domestic card) + 1% (currency conversion) + 2% (VAT remittance) =
7.2%, plus a $0.30 (≈£0.23) fixed fee per charge.**

## All-in monthly cost and margin per client

At the planning cost and at the plan's reply count (typical month), and at the AI budget (the worst month allowed):

| Plan | Price/mo | Whop fee (est.) | Hosting | AI, typical (count x £0.0025) | Margin, typical | AI, at budget | Margin, at budget |
|---|---|---|---|---|---|---|---|
| Starter | £49 | £3.76 | £1.00 | £2.50 | **85.2%** | £4.50 | **81.1%** |
| Growth | £99 | £7.36 | £1.50 | £8.75 | **82.2%** | £9.50 | **81.5%** |
| Pro | £199 | £14.56 | £2.00 | £20.00 | **81.6%** | £20.50 | **81.4%** |

Embeddings are free (see above) and not in the table. Re-run this once Whop's exact rate is confirmed and once real
`WaPromptRun` data replaces the 35% escalation assumption. If Whop's fee turns out higher, lower the budgets in
`economics.ts` (the test will tell you which plans no longer clear 80%).

## Starter in other currencies (2026-11-08)

Starter is also sold in US, Canadian, Australian and South African currency, each its own Whop plan on the same product
(a plan has one currency, and subscriptions cannot use Whop's adaptive pricing, which is one-time payments only:
https://docs.whop.com/payments-and-billing/fees/adaptive-pricing). Prices: USD 52, CAD 83, AUD 85, ZAR 900. At a
strong-pound rate those are worth about £37.50, £43.50, £41 and £40, below the £49 UK price, so each currency gets an AI
budget sized from its own price (`STARTER_PRICE_GBP_EQUIV` in `economics.ts`): £3.00 for USD, £3.50 for CAD, AUD and ZAR,
against £4.50 for GBP. 1,000 replies still fit (about £2.50 at the planning cost), but there is less headroom, so a heavy
month on a Claude-heavy agency reaches the budget sooner and the agent pauses. `economics.test.ts` checks all five.
Whop's fee for foreign-currency cards may be higher than the 7.2% working figure; confirm it on a real payment and lower
the budgets if so.

## Extra reply packs (2026-11-08)

An agency that needs more than the plan's monthly replies can buy a pack of 500 more, one-time. They never expire: each
extra reply is taken from the oldest pack, and only once the plan's own replies for the month are gone, so unused packs
carry over from month to month until they are finished. (They were first made month-only, then changed to carry over
the same day.) Whop fee plus AI cost are the only costs (the agency already pays for hosting through its plan), and a
pack is priced for a 60% margin, a deliberate step down from the 80% the plans keep. Prices: GBP 6, USD 9, CAD 12,
AUD 13, ZAR 140 (at strong-pound rates about 6, 6.5, 6, 6 and 6 pounds). The AI budget a pack carries is GBP 1.50 in
every currency (price x 40% less the 7.2% + 23p Whop fee, x 0.9 safety, rounded down to 25p), shared out as 0.3p of
budget per extra reply: 500 replies at the planning cost of 0.25p each is GBP 1.25, so a typical month fits and the
agent still pauses if a heavy one does not. If the budget is spent in full the margin is 64% on a GBP 6 pack.
Roll-over does not change that: an unused pack costs nothing, and a used one only ever spends its own budget.
`economics.test.ts` checks every currency.

A pack is bought from Settings, under Monthly reply limit: `createExtraRepliesCheckout` makes a Whop checkout on the
currency's own one-time plan (one hidden product, one plan per currency), with the agency id in the checkout metadata, and
the webhook credits the pack (idempotent on the payment id) when the payment succeeds. The owner's own lower limit
applies to the plan's replies only; packs are added on top. Packs are cheaper per reply than Growth, so an agency
buying several each month is better off on a bigger plan: worth watching once Growth is launched.

## Zeen, the travel agent (decided 2026-11-29)

| Plan | Price | Replies | Seats | Live trips + group packages | AI budget |
|---|---|---|---|---|---|
| Starter | GBP 39 / USD 49 / EUR 45 | 1,000 | 1 | 15 | GBP 3.50 (USD sales 3.00, EUR 3.50) |
| Agency Pro | GBP 79 / USD 99 / EUR 89 | 2,500 | 3 | 30 | GBP 11.00 (USD sales 9.50, EUR 10.00) |

Extra replies: 500 for GBP 15 / USD 19 / EUR 17 (60% minimum margin; budget GBP 4.00). Tour Operator waits for features of its own.
Trial: 3 days and 20 replies. The catalogue limits are for reply quality: up to 30 documents Zeen reads all of them.
Code: `src/lib/zeen/plans.ts`.

**The planning cost of GBP 0.0025 a reply does not hold for Zeen with a full catalogue on Claude Haiku 4.5.** Measured with the real
Groq model on 2026-11-29: about 5,400 input tokens a call with 10 live trips and packages. Estimates below add about 200 tokens per
further item (not measured), assume 35% of replies use the Claude backup and 30% need a second call for a quote.
At full catalogue: Starter about GBP 0.0031 to 0.0038 a reply (budget reached at about 780 to 960 replies), Agency Pro about
GBP 0.0043 to 0.0057 (about 1,300 to 1,740 replies).
With Claude Haiku 5.5 (USD 0.10 in / 0.50 out per million tokens up to 100,000-token prompts, read from
platform.claude.com/docs/en/about-claude/pricing on 2026-11-29): GBP 0.0009 to 0.0017, so both plans fit their replies and keep 85%
or more, even if every reply used the backup. Its answers have not been tested. CLAUDE_MODEL is shared with the Umrah agent.

**Owner's decision, 2026-11-29: keep Claude Haiku 4.5 and keep Pro at GBP 79.** Budgets raised to the table above. If a budget
is spent in full, margin is about 80.7% / 80.9% / 80.2% on Starter (GBP / USD / EUR) and 76.7% / 77.2% / 76.9% on Agency Pro.
The paused-early figures above this note were for the old GBP 3.00 and 7.50 budgets. At the new ones, with a full catalogue and
the same estimates, all replies fit with typical trip descriptions in pounds (and Starter in euros); US-dollar sales, euro Pro
and very detailed descriptions can still pause early. Replace the estimates with real WaPromptRun costs once there is traffic.

**Zeen checkout (built 2026-11-29, not live).** Plans are created in Whop by `scripts/create-zeen-whop-plans.mjs --create`; until
their ids are in `src/lib/zeen/whop-ids.ts` nothing Zeen can be bought. Trial: 3 days (set on the Whop plan), 20 replies (50 until 2026-11-30) and a GBP
0.25 AI budget, one allowance even across a month end. A trial costs us at most that budget. Upgrades use separate Pro plans
with no trial; there is no self-serve downgrade.

**Created in Whop on 2026-11-29** (hidden; read back and matched: prices, currencies, 3-day trial, return address). The
checkout code was deployed the same day. The two pound links are on the public page /demo/uk/zeen-travel-advisor (2026-11-30).
Dollar and euro links are not published: see the budget notes above.

| Plan | Currency | Checkout link |
|---|---|---|
| Starter | GBP | https://whop.com/checkout/ch_znpSBYfSqqrpBlx/ |
| Starter | USD | https://whop.com/checkout/ch_mWjhzWk7QG4ZVkg/ |
| Starter | EUR | https://whop.com/checkout/ch_ZxdLCqycNpqR6z3/ |
| Agency Pro | GBP | https://whop.com/checkout/ch_JWj6I98xItnZQGz/ |
| Agency Pro | USD | https://whop.com/checkout/ch_6sXLssVRmV6PCoP/ |
| Agency Pro | EUR | https://whop.com/checkout/ch_v4D61YigXpVKOl4/ |
| Starter yearly | GBP | https://whop.com/checkout/ch_Sgy6U8USfnNyDo7/ |
| Agency Pro yearly | GBP | https://whop.com/checkout/ch_VlDwYX3drBFie06/ |

**Country pages (2026-12-24).** Each country page of Zeen sells in its own currency, with its own four checkout links, so a sale shows
which country it came from. Prices a month (Starter / Agency Pro / Business on request) and the 500-reply pack; a year costs 10 months:

| Currency | Starter | Agency Pro | Business | Pack |
|---|---|---|---|---|
| GBP | 39 | 79 | 299 | 15 |
| USD | 49 | 99 | 379 | 19 |
| CAD | 69 | 139 | 529 | 27 |
| EUR | 45 | 89 | 339 | 17 |
| AED | 179 | 369 | 1,399 | 69 |
| SAR | 189 | 379 | 1,449 | 69 |
| SEK | 549 | 1,090 | 3,990 | 199 |

plans.test.ts keeps the margin floors in all seven. Whop plans and links: `scripts/create-zeen-country-whop-plans.mjs`, ids in
`scripts/zeen-pages/whop.json`. No purchase has been tested in CAD, AED, SAR or SEK yet.

| Page | Plan | Checkout link |
|---|---|---|
| CA | Starter | https://whop.com/checkout/ch_CPfgVW8QGfStL5n/ |
| US | Agency Pro yearly | https://whop.com/checkout/ch_qOWO337HymVWxNv/ |
| US | Starter | https://whop.com/checkout/ch_tYqRuViFD9cSG0O/ |
| US | Agency Pro | https://whop.com/checkout/ch_l2EMMtb8Z45CQAF/ |
| US | Starter yearly | https://whop.com/checkout/ch_aenXhSiaZL0hYjx/ |
| CA | Agency Pro | https://whop.com/checkout/ch_VxZ9WhTZVFMZx41/ |
| CA | Agency Pro yearly | https://whop.com/checkout/ch_IVlLG2gv8XZarir/ |
| CA | Starter yearly | https://whop.com/checkout/ch_eIwQKns7OFuo4mw/ |
| ES | Starter yearly | https://whop.com/checkout/ch_JohzYaQATBtJ8xj/ |
| ES | Starter | https://whop.com/checkout/ch_ros7BzwEiV10UeF/ |
| ES | Agency Pro yearly | https://whop.com/checkout/ch_jiE3agGDkZcgBuz/ |
| ES | Agency Pro | https://whop.com/checkout/ch_9eNwGtsU7AQPDyl/ |
| FR | Agency Pro | https://whop.com/checkout/ch_CRUGdjUC1z2MFQ0/ |
| FR | Starter | https://whop.com/checkout/ch_GRjUpoXzFXADw5p/ |
| FR | Starter yearly | https://whop.com/checkout/ch_FfCGlZFLn2ipTha/ |
| FR | Agency Pro yearly | https://whop.com/checkout/ch_bZx9R9tPbUlVwbJ/ |
| IT | Starter yearly | https://whop.com/checkout/ch_7iNrozq4ILhJNvP/ |
| IT | Starter | https://whop.com/checkout/ch_k23uENpqiC749fR/ |
| IT | Agency Pro | https://whop.com/checkout/ch_PpzBLpgB4IzCXs9/ |
| IT | Agency Pro yearly | https://whop.com/checkout/ch_7S4dpMg9q2j4VlG/ |
| DE | Agency Pro | https://whop.com/checkout/ch_69dCmV0HfygUpBQ/ |
| AE | Starter | https://whop.com/checkout/ch_fBFRnavmwRdhCjj/ |
| DE | Starter | https://whop.com/checkout/ch_RLGtIJrPsfx4o9k/ |
| DE | Starter yearly | https://whop.com/checkout/ch_flR0K6rGDaCTisI/ |
| DE | Agency Pro yearly | https://whop.com/checkout/ch_exHKtSVbw786lQq/ |
| AE | Agency Pro | https://whop.com/checkout/ch_B7lyG0ycSo5Hdse/ |
| SA | Starter yearly | https://whop.com/checkout/ch_DWXUHGR9UlpzWJQ/ |
| AE | Agency Pro yearly | https://whop.com/checkout/ch_U9UrZ5wiwDFoKbB/ |
| AE | Starter yearly | https://whop.com/checkout/ch_f2wA6jWbdvumAug/ |
| SA | Starter | https://whop.com/checkout/ch_2A4vdVXwKCzKINv/ |
| SA | Agency Pro yearly | https://whop.com/checkout/ch_5OQ4WMOQZhp0erz/ |
| SA | Agency Pro | https://whop.com/checkout/ch_7swyvwUzJ8zj3Ga/ |
| SE | Starter | https://whop.com/checkout/ch_4zodYkfiRwudYy6/ |
| SE | Starter yearly | https://whop.com/checkout/ch_TZF6QjZ3GhbmY1w/ |
| SE | Agency Pro | https://whop.com/checkout/ch_je8S6MIpv1BI73g/ |
| SE | Agency Pro yearly | https://whop.com/checkout/ch_aAHKHayhf1wzjXm/ |

Yearly (2026-12-07, first in pounds only): the price of 10 months (2 months free), £390 and £790, same 3-day trial and 20 replies. Replies and the
AI budget still renew each calendar month. With the whole AI budget used, margin is about 79% on Starter and 74% on Agency
Pro (monthly: about 81% and 77%). Settings offers yearly payers no Upgrade button, because that checkout is monthly and
would drop the year already paid for: they email us to move to Agency Pro. No refund policy for yearly plans is decided.

**Zeen Solo (decided 2026-12-30, partners only, not sold yet).** USD 15 a month for 150 replies, 1 seat, 5 live trips and packages.
Worth GBP 10.50 at a strong-pound rate: fee GBP 0.99, hosting GBP 1, AI budget GBP 0.75, so about 74% is kept with the whole budget
spent and about 77% in a normal month (an accepted exception to the 80% rule). Through a partner at 35% commission about 42% is left.
