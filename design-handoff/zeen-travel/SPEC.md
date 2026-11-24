# Zeen: AI agent for travel agencies. Spec

Zeen is a WhatsApp AI agent for **any** travel agency (holidays, tours, flights, cruises, ski, honeymoons, Umrah and more). This folder holds the public web page and the v1 client app.

**Source of truth:** `reference/source/*.dc.html`. Every size, colour, radius and spacing is inline in those files. Read them; don't estimate from the screenshots.

**Also in this folder:**
- `reference/html/*.html` open in a browser and are clickable.
- `reference/screenshots/` shows the expected result at 1440 wide, including each step of the two step-by-step forms and the open states.
- `design/tokens.css` has the colours and component recipes.
- `assets/` has the Zenith Studio logo and the official WhatsApp glyph. The glyph is the unmodified file from Meta's brand pack.

The demo agency is "Bluewave Travel" and the owner is "Sarah". All names, prices and numbers are sample data.

## The one rule that shapes everything
**Zeen only answers from the agency's knowledge base**: trips, packages, FAQs & policies, and general info.
- If the answer isn't there, Zeen says it will check with the team and doesn't guess.
- The question then goes into **Knowledge base › Unanswered**.
- Every reply records which knowledge-base item it came from, shown as "Answered from …" in the Simulator.

## Screens

| File | Screen | Route (suggested) | Screenshot |
|---|---|---|---|
| TtLanding | Public web page | `/zeen` or the marketing site | 00, 00b |
| TtToday | Today (home) | `/app` | 01 |
| TtInbox | Shared inbox | `/app/inbox?c=` | 02 |
| TtLeads | Leads pipeline (board) | `/app/leads` | 03 |
| TtKbTrips | Knowledge base · Trips | `/app/kb?tab=trips` | 04 |
| TtKbPackages | Knowledge base · Packages, with the editor on the right | `/app/kb?tab=packages` | 05 |
| TtKbFaqs | Knowledge base · FAQs & policies | `/app/kb?tab=faqs` | 06 |
| TtKbInfo | Knowledge base · General info | `/app/kb?tab=info` | 07 |
| TtKbUnanswered | Knowledge base · Unanswered | `/app/kb?tab=unanswered` | 08 |
| TtKbImport | Knowledge base · Import | `/app/kb?tab=import` | 09, 09b |
| TtAddTrip | Add / edit trip (6 steps) | `/app/kb/trips/new`, `/[id]/edit` | 10-step1–6 |
| TtAddPackage | New / edit package (6 steps) | `/app/kb/packages/new`, `/[id]/edit` | 13-step1–6 |
| TtAddFaq | Add / edit FAQ | `/app/kb/faqs/new` | 16 |
| TtAddInfo | Add / edit general info | `/app/kb/info/new` | 17 |
| TtImportReview | Review a spreadsheet import | `/app/kb/import/[id]` | 18 |
| TtSimulator | Simulator | `/app/simulator` | 19 |
| TtAnalytics | Analytics | `/app/analytics?range=` | 20 |
| TtSettings | Settings | `/app/settings` | 21 |

## Global rules
- **Fonts:** Geist and Geist Mono with `next/font` (the `geist` package). Use mono for labels, numbers, times, pills and captions.
- **Colours:**
  - Page `#05060A`, cards `#0B0C12`, sidebar `#07080D`, popovers `#0E0F16`.
  - Text: frost `#F5F6F8`, soft `#C9CCD4`, mist `#A9AEBA`, dim `#7D8392`.
  - One cyan radial glow in the top-right of `main`.
- **One mint primary button per screen** (`#3DDC97`, dark text). Everything else is glass or ghost. No underlined action links.
- **Status colours:**
  - New: cyan
  - Qualified: violet `#C7B0FF`
  - Quote sent: amber `#FFD27A`
  - Deposit paid: mint `#3DDC97`
  - Booked: mint `#7FF0BD`
  - Lost: dim
  - Hot: ember `#FF9BB0`
- **Speakers in chats:** customer on the left (`#161821`), Zeen on the right (mint tint, "Zeen · AI" caption), team members in cyan, internal notes in amber with a dashed border.
- **RTL:** set `dir="rtl"` on Arabic and Urdu message text.
- **Layout:**
  - Shell is flex. Sidebar 256px; `main` is `flex: 1; min-width: 0`. Grids use `minmax(0, 1fr)`.
  - No horizontal overflow at 1280, 1440 or 1920.
- **Tailwind:** arbitrary values or tokens only (`rounded-[22px]`), never defaults.
- **Accessibility:**
  - Real labels on inputs; toggles are `role="switch"`, tabs are `role="tab"`.
  - Cyan focus rings, and contrast of at least 4.5:1.

## Shell
- **Sidebar, top to bottom:**
  - Agency avatar and name, with mono "AI AGENT · ZEEN".
  - A "Zeen is live" status card with the WhatsApp number. Amber or ember when paused or disconnected.
  - Nav: Today, Inbox (amber badge with the "needs you" count), Leads, Knowledge base (badge with the unanswered count), Simulator, Analytics, Settings, then a divider and All my services.
  - Bottom: the AI replies meter, then team avatars and the current user.
- **Page header:** H1 38px/600, subtitle, right-aligned actions.

## Screens in detail (exact values are in the source)
- **Today:**
  - Greeting, plus a one-line summary of what happened overnight.
  - **Needs you** queue. Item types: hot lead, wants a person, quote expires, Zeen couldn't answer, gone quiet. Each has one action button; hot lead is the mint one.
  - 4 KPI tiles, a "While you were away" card, and top destinations this week.
- **Inbox:**
  - 3 panes: list (310px), chat (flex), lead panel (280px).
  - List tabs: Needs you / Mine / Zeen.
  - **Zeen's trip summary** pinned at the top of the chat: destination, dates, travellers, budget, from, trip, wants, value.
  - Assign to a teammate, and "Back to Zeen" to hand the chat back.
  - Composer: Reply / Internal note toggle, and the **free-reply window countdown**. WhatsApp allows free replies for 24h after the customer's last message; after that, only approved templates can be sent.
  - Quote and payment-link buttons, and the lead panel (stage, value, owner, follow-up, past trips, marketing consent).
- **Leads:**
  - A 5-column drag-and-drop board: New, Qualified, Quote sent, Deposit paid, Booked. Lost is hidden behind a link.
  - £ total for each column, and cards with flags (follow-up, expires, quiet).
  - Filters, and a Board/List switch.
- **Knowledge base:** tabs Trips · Packages · FAQs & policies · General info · Unanswered · Import. The header's primary button changes per tab.
  - **Trips:** cards with type, availability, "from" price per person, seasons and room types, next departure.
  - **Packages:** bundles with **one price for the whole group** (Couple / Family / Friends / Group).
    - Cards show the total, the group (2A · 2C), and roughly what it works out to per person.
    - The editor on the right has steppers and the group total.
    - Per person = total ÷ (adults + children). **Infants are free.** Confirm this rule with me.
    - When a customer gives a group size, Zeen quotes the matching package first.
  - **FAQs & policies:**
    - A list grouped by category, with usage counts.
    - Click a question to edit it: question, answer (used word for word), other ways customers phrase it, category, which trips it applies to, and a WhatsApp preview.
  - **General info:** cards for About, Hours & contact, Payments, Protection, Visas, Special requests. Each has a "Zeen uses this when…" line. Click a card to open the editor.
  - **Unanswered:** questions sorted by how often they're asked, each with "Save as FAQ" or "Add to info". Saving one clears it from the list.
  - **Import:**
    - **Spreadsheet (available):** download the template, upload CSV or Excel, then review.
    - **Website and PDF brochures: Coming soon.** Each card asks "Would you use this?" with Yes / Not for me, and a thank-you state with Undo.
    - **Save every vote:** agency, feature, answer, date. I use these to decide what to build. Keep a list of the "Yes" agencies to email at launch.
    - Import history below.
- **Add a trip, in 6 steps, one visible at a time:**
  1. Basics: name, destination, trip types (several allowed), description, cover image.
  2. Stay: nights, hotels table (stars, meal plan, nights), room types with supplements, day by day.
  3. Prices: a seasons table (dates, adult, child and single supplement), price basis, child ages, infant price, deposit, balance due, two switches.
  4. Flights & dates: airports, airline, baggage, departure mode, and a departures table (seats left, status).
  5. Included: chips that cycle included → not included, plus paid extras priced per person or per booking.
  6. Rules: minimum and maximum travellers, booking cut-off, links to the cancellation policy and visa info, private notes for Zeen, handoff switches.

  Clickable step bar (current is cyan, done is mint ✓), and Back / "Step n of 6" / "Next: …" at the bottom. **Publish works from any step.** Sticky rail: live card preview, an example of Zeen's reply (built in the front end, no AI call), and the "Zeen can answer" checklist.
- **New package, in 6 steps:** Package (based on trip, group type), Travellers (steppers, rooms, prices for extra people), Group price (total, breakdown, deposit, valid until), Dates (window, quantity, sold-out behaviour), Included (and not included), Review (Edit links). Same rail.
- **Add FAQ** and **Add info:** single pages with a WhatsApp preview on the right.
  - The FAQ page warns when the new FAQ answers an unanswered question, and when a similar FAQ already exists.
  - The info page has type tiles, linked destinations, source link, review reminder, and an "add official-advice note" switch.
  - PDF attachment on info is **Coming soon**.
- **Import review:**
  - Rows found in the spreadsheet, with checkboxes and statuses (Looks good, Needs a price, Duplicate).
  - Clicking a row opens an editor beside the original spreadsheet cells, with empty cells highlighted.
  - "Add N selected" adds them to the knowledge base.
- **Simulator:** chat with Zeen in test mode. It doesn't reach WhatsApp and doesn't count toward replies. "Answered from …" appears under each reply. Test-question chips, and Zeen's setup on the right.
- **Analytics:**
  - 7/30/90-day range and 5 KPIs.
  - Enquiry → booking funnel, enquiries by trip type, busiest hours, team performance after handoff, top unanswered questions.
- **Settings:**
  - Anchor nav on the left, plus sections: Agent (name, tone **Warm / Formal**, sign-off), Languages, Hours, Handoff rules, Team & roles, WhatsApp number, Reply limit, Data & privacy, Billing.
  - Handoff rules: asks for a person, trip value over £X, group of N+, complaint, couldn't answer twice. Plus who receives handoffs.
  - **One sticky save bar** for the whole page.
- **Web page:**
  - Sticky nav, then the hero: "Your AI agent that answers WhatsApp 24/7", with an AI-icon → WhatsApp-glyph lockup and a phone mock-up.
  - 3 problems, then how it works in 3 steps.
  - **Live demo**: 4 question chips that swap the reply, its source and the lead summary.
  - Features (cards of varied sizes), agency types, 3 pricing plans (prices are `[£N]`), FAQ accordion, a final call to action.
  - The footer includes "WhatsApp is a trademark of Meta. Zenith Studio is not affiliated with Meta."

## Suggested data model (adapt to the repo; ask before big schema changes)
- **Trip:**
  - Fields: name, destination, types[], description, nights, accommodation, priceBasis, childAgeRange, infantPrice, depositPp, balanceDue, includesFlights, minPax, maxPax, bookCutoffDays, notesForAgent, status.
  - Related records: `TripHotel`, `TripRoomType`, `TripSeason` (name, start, end, adultPp, childPp, singleSupp), `TripDeparture` (date, airport, seatsLeft, status), `TripAirport`, `TripInclusion` (label, included), `TripExtra` (label, price, per), `TripItineraryDay`.
- **Package:** tripId?, name, groupType, description, adults, children, infants, rooms, totalPrice, extraAdult/Child/Infant price, depositGroup, balanceDue, validUntil, windowStart/End, quantity, soldOutBehaviour, inclusions[], notIncluded, status.
- **Faq:** question, answer, altPhrasings[], category, appliesTo (all, or tripIds/packageIds), handoffAfter, status, useCount.
- **InfoItem:** type, title, content, useWhen, destinations[], sourceUrl, reviewEveryMonths, status.
- **UnansweredQuestion:** text, count, lastAskedAt, lastContactId, resolvedBy (faqId/infoId).
- **Import** and **ImportRow:** rawCells, parsedType, status.
- **FeatureInterest:** agencyId, feature ('website_import' | 'pdf_import' | 'pdf_attachment'), answer ('yes' | 'no'), createdAt.
- **Leads:** stage enum NEW, QUALIFIED, QUOTE_SENT, DEPOSIT_PAID, BOOKED, LOST; value, ownerId, followUpAt.
- **Conversations:** control (zeen/human), assigneeId, `InternalNote`, plus a `tripSummary` JSON that Zeen keeps up to date.
- **Agent replies:** store `sources[]` (the knowledge-base item ids used).

## Placeholders
`[number]`, `[agency]`, `[Plan name]`, `[£N]`, `[N]`, the sample names, prices and stats, and the "Sample data" labels. Wire them to real data or empty states, and never ship the brackets.
