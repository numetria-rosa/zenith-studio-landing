# Prompt for Claude Code

1. Unzip this folder into the repo as `design-handoff/zeen-travel/`. `SPEC.md` should sit directly inside it, not inside another `zeen-travel-agent-handoff/` folder.
2. Paste everything below the line into Claude Code.

---

We're building **Zeen**, a WhatsApp AI agent for travel agencies of every kind. This is the general version, separate from the Umrah/Hajj product: the public web page plus the v1 client app. The designs are in `./design-handoff/zeen-travel/`.

Before writing any code:
1. Read `SPEC.md` and `design/tokens.css` in full.
2. Open every file in `reference/source/`. **These are the source of truth.** Copy the values in them, and don't approximate from the screenshots.
3. Look at the repo: is there already an agent app (the Umrah one) we can share code with? Send me a short plan before building:
   - which components, routes and backend pieces you'll reuse or share, and what's new
   - the proposed data model for trips, packages, FAQs, general info, unanswered questions, imports and feature interest (see SPEC)
   - anything in the design that has no backend behind it yet

   Wait for my OK on the plan and the schema.

Build order (commit after each step, and send screenshots):
1. **Foundation:** Geist and Geist Mono with `next/font`, the tokens, and the shared building blocks (Card, Glass, PrimaryButton, GlassButton, GhostButton, IconButton, Pill, Toggle, Input/Textarea, Label, Tabs/Segmented, Popover, Stepper, ChipCycle, StepForm). Reuse existing ones where they match.
2. **Shell:** sidebar, live status card, nav badges, replies meter, team row and page header.
3. **Knowledge base**, all six tabs:
   - Trips, Packages (with the group-price editor), FAQs & policies, General info, Unanswered, Import.
   - Then the editors: Add trip and New package (6 steps each), Add FAQ, Add info, Import review.
4. **Inbox**, then **Leads**, then **Today**.
5. **Simulator**, **Analytics**, **Settings**.
6. **Public web page.**

Behaviour that matters:
- **Zeen only answers from the knowledge base.**
  - Every reply stores the source item ids, and the Simulator shows "Answered from …".
  - When nothing matches, Zeen says the team will check, and the question is added to or counted in Unanswered.
  - Don't let the model invent prices, dates or availability.
- **Packages have one price for the whole group.** Per person = total ÷ (adults + children), and infants are free. Ask me if the existing pricing logic differs. When a customer's group matches a package, Zeen quotes the package first.
- **Step forms:**
  - Any step can be opened in any order, and publish works from any step. Only the name is required.
  - Drafts save as you go.
  - The "how Zeen will answer" preview is a front-end template. It makes no AI call.
- **Import:**
  - Only the spreadsheet import is real: a downloadable template, CSV/Excel upload, then the review screen before anything goes live.
  - **Website import, PDF import and PDF attachments on general info are "Coming soon".** Build the "Would you use this?" Yes / Not for me buttons (with Undo) and save each answer as a `FeatureInterest` row (agency, feature, answer, date).
  - Add a simple count of these answers in my admin, and keep the list of agencies that said yes.
- **Inbox:**
  - Show the 24h free-reply window, and switch the composer to approved templates when it closes.
  - Internal notes are never sent to WhatsApp.
  - Hand back to Zeen, and assign to a teammate.
- **Leads:** drag-and-drop between stages saves immediately. Use an optimistic update, with a toast if it fails.
- **Settings:** one save bar for the whole page. Tone is Warm or Formal. Handoff rules come from Settings and are enforced by the agent.

Checking your work:
- Seed a demo agency matching the designs: Bluewave Travel, 6 trips, 5 packages, the FAQs and info items, the unanswered questions, sample leads and conversations. Use a Neon branch, never production.
- Make sure local and test environments can't send real WhatsApp messages.
- Take Playwright screenshots at 1440 wide of every screen, every step of both forms, the voted Import state and the web demo. Compare each with `reference/screenshots/` and fix differences until only anti-aliasing differs.
- Check 1280 and 1920 wide for horizontal overflow.

Rules:
- Use arbitrary values or tokens, not Tailwind defaults.
- Ask before changing existing endpoints or the schema of the Umrah product.
- No new dependencies except `geist`, plus Radix Popover/Dialog and a drag-and-drop library for the board. Ask before adding anything else.
- The agent's name is **Zeen**.
- Don't put "WhatsApp" in the product name (Meta's brand rules). Use the WhatsApp glyph in `assets/` unmodified, and never larger than the headline.
- Everything in `[brackets]` and all sample data must be wired to real data or empty states, and never shipped.
