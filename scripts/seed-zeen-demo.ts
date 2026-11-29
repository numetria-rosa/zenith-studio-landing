// Seeds the Bluewave Travel demo agency (the one in the Zeen travel designs) into the Neon BRANCH "zeen-travel-dev".
// Run:  npx jiti scripts/seed-zeen-demo.ts
// It refuses to run unless DATABASE_URL points at that branch, so it can never touch production. It never connects WhatsApp
// (no real message can be sent from this agency) and prints a session token to sign in locally.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { emptyFaq, faqToText, type FaqFields } from "../src/lib/zeen/kb/faq";
import { defaultInfoTitle, emptyInfo, infoToText, STANDARD_INFO } from "../src/lib/zeen/kb/info";
import { emptyPackage, packageToText, type PackageFields } from "../src/lib/zeen/kb/package";
import { DEFAULT_INCLUDED, emptyTrip, tripToText, type TripFields } from "../src/lib/zeen/kb/trip";
import { encryptSecret } from "../src/lib/secrets";
import { seedChats } from "./seed-zeen-chats";
import { embed, toVectorLiteral } from "../src/lib/whatsapp-umrah/kb/voyage";

// .env.local holds the branch URL (the last DATABASE_URL line wins), and it must beat whatever .env or the shell already set.
const local = readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => l.startsWith("DATABASE_URL="));
if (local.length) process.env.DATABASE_URL = local[local.length - 1]!.slice("DATABASE_URL=".length);
const BRANCH_HOST = "ep-autumn-dream-aw2vj60z";
if (!process.env.DATABASE_URL?.includes(BRANCH_HOST)) {
  console.error(`DATABASE_URL does not point at the zeen-travel-dev branch (${BRANCH_HOST}). Not seeding.`);
  process.exit(1);
}
const db = new PrismaClient();

const inc = (on: string[], off: string[] = []) => DEFAULT_INCLUDED.map((label) => ({ label, state: on.includes(label) ? ("included" as const) : off.includes(label) ? ("excluded" as const) : ("unset" as const) }));
const trip = (p: Partial<TripFields>): TripFields => ({ ...emptyTrip(), ...p });

const TRIPS: TripFields[] = [
  trip({
    name: "Bali Escape", destination: "Seminyak, Bali, Indonesia", types: ["Beach", "Honeymoon"], nights: 7, description: "Seven nights in a boutique hotel steps from Seminyak beach, with return flights and transfers.",
    hotels: [{ name: "The Seminyak Beach Resort", stars: 4, board: "Breakfast", nights: 7 }],
    rooms: [{ name: "Deluxe double", supplement: 0, sleeps: 2 }, { name: "Pool villa", supplement: 320, sleeps: 2 }],
    itinerary: [{ days: "1", text: "Fly London to Denpasar, transfer to hotel" }, { days: "2–7", text: "Free days. Optional Ubud and temple tours" }, { days: "8", text: "Transfer to airport, fly home" }],
    seasons: [{ name: "Low", dates: "1 Jan – 31 Mar", adult: 1090, child: 760, single: 290 }, { name: "Shoulder", dates: "1 Apr – 30 Jun", adult: 1190, child: 830, single: 320 }, { name: "Peak", dates: "1 Jul – 31 Aug", adult: 1490, child: 1040, single: 380 }],
    infantPrice: 150, deposit: 200, includesFlights: true, airports: ["London Heathrow", "Manchester"], airline: "Qatar Airways via Doha, return", baggage: "23kg hold + 7kg cabin",
    departures: [{ date: "14 Jun 2027", from: "Heathrow", seats: 12 }, { date: "21 Jun 2027", from: "Manchester", seats: 3 }, { date: "28 Jun 2027", from: "Heathrow", seats: 0 }],
    included: inc(["Return flights", "Airport transfers", "Hotel", "Breakfast"], ["Travel insurance", "Excursions", "Visa"]),
    extras: [{ name: "Ubud temple day tour", price: 65, per: "Person" }, { name: "Private airport transfer", price: 40, per: "Booking" }, { name: "Travel insurance", price: 39, per: "Person" }],
    minTravellers: 1, maxTravellers: 8, bookAtLeast: "14 days before", notes: "Villas need 48h to confirm with the hotel, so always hand villa requests to the team.", handoffSpecialRooms: true,
  }),
  trip({
    name: "Dubai City & Desert", destination: "Dubai, UAE", types: ["City break"], nights: 5, hotels: [{ name: "Marina Bay Hotel", stars: 4, board: "Breakfast", nights: 3 }, { name: "Desert Palm Camp", stars: 4, board: "Half board", nights: 2 }, { name: "Downtown Suites", stars: 5, board: "Room only", nights: 0 }],
    seasons: [{ name: "Summer", dates: "1 May – 30 Sep", adult: 849, child: 620, single: 240 }, { name: "Winter", dates: "1 Oct – 30 Apr", adult: 1090, child: 790, single: 310 }], deposit: 150, includesFlights: true, airports: ["London Heathrow", "London Gatwick", "Manchester", "Birmingham"],
    departureMode: "fixed", departures: [{ date: "2 Mar 2027", from: "Gatwick", seats: 2 }, { date: "16 Mar 2027", from: "Manchester", seats: 2 }], included: inc(["Return flights", "Airport transfers", "Hotel", "Breakfast"], ["Travel insurance"]),
  }),
  trip({
    name: "Maldives Overwater", destination: "Maldives", types: ["Honeymoon"], nights: 7, hotels: [{ name: "Coral Atoll Resort", stars: 5, board: "All inclusive", nights: 7 }],
    rooms: [{ name: "Overwater villa", supplement: 0, sleeps: 2 }, { name: "Overwater pool villa", supplement: 900, sleeps: 3 }],
    seasons: [{ name: "Low", dates: "1 May – 31 Oct", adult: 3450, child: 2300, single: 800 }, { name: "Shoulder", dates: "1 Nov – 15 Dec", adult: 3950, child: 2600, single: 900 }, { name: "Peak", dates: "16 Dec – 5 Jan", adult: 5200, child: 3400, single: 1200 }, { name: "High", dates: "6 Jan – 30 Apr", adult: 4400, child: 2900, single: 1000 }],
    deposit: 500, includesFlights: true, airports: ["London Heathrow"], departures: [{ date: "6 Sep 2027", from: "Heathrow", seats: 6 }], included: inc(["Return flights", "Airport transfers", "Hotel", "Breakfast", "Lunch & dinner"], ["Travel insurance", "Excursions"]),
  }),
  trip({
    name: "Val Thorens Ski Week", destination: "French Alps", types: ["Ski"], nights: 7, hotels: [{ name: "Chalet Neige", stars: 4, board: "Half board", nights: 7 }],
    seasons: [{ name: "Standard", dates: "3 Jan – 28 Mar", adult: 1120, child: 840, single: 260 }], deposit: 250, includesFlights: false, airports: ["London Gatwick", "Manchester"],
    departures: [{ date: "10 Jan 2027", from: "Gatwick", seats: 3 }, { date: "17 Jan 2027", from: "Gatwick", seats: 8 }], included: inc(["Airport transfers", "Hotel", "Breakfast"], ["Travel insurance"]),
  }),
  trip({
    name: "Orlando Parks", destination: "Florida, USA", types: ["Family"], nights: 10, hotels: [{ name: "Kissimmee Family Resort", stars: 4, board: "Room only", nights: 10 }],
    seasons: [{ name: "Standard", dates: "1 Jan – 30 Jun", adult: 1300, child: 890, single: 0 }, { name: "Summer", dates: "1 Jul – 31 Aug", adult: 1650, child: 1190, single: 0 }], infantPrice: 0, deposit: 300, includesFlights: true, airports: ["London Heathrow", "London Gatwick", "Manchester"],
    departures: [{ date: "2 Aug 2027", from: "Heathrow", seats: 14 }], included: inc(["Return flights", "Hotel"], ["Travel insurance", "Excursions", "Visa"]), extras: [{ name: "4-park ticket", price: 380, per: "Person" }, { name: "Car hire", price: 240, per: "Booking" }],
  }),
  trip({
    name: "Greek Islands Cruise", destination: "Santorini & Mykonos", types: ["Cruise"], nights: 8, accommodation: "Cruise cabin", hotels: [{ name: "Aegean Star", stars: 4, board: "Full board", nights: 8 }],
    rooms: [{ name: "Inside cabin", supplement: 0, sleeps: 2 }, { name: "Balcony cabin", supplement: 300, sleeps: 2 }, { name: "Suite", supplement: 700, sleeps: 3 }],
    seasons: [{ name: "Season", dates: "1 May – 30 Sep", adult: 1820, child: 1300, single: 650 }], deposit: 300, includesFlights: true, airports: ["London Gatwick"], departures: [{ date: "19 Jul 2027", from: "Gatwick", seats: 0 }], included: inc(["Return flights", "Airport transfers", "Lunch & dinner"], ["Travel insurance"]),
  }),
];

const pkg = (p: Partial<PackageFields> & { extras: string[] }): PackageFields => {
  const { extras, ...rest } = p;
  return { ...emptyPackage(), ...rest, included: extras.map((label) => ({ label, on: true })) };
};
const PACKAGES: { trip: string; live: boolean; fields: PackageFields }[] = [
  { trip: "Bali Escape", live: true, fields: pkg({ name: "Bali Honeymoon for Two", group: "Couple", adults: 2, rooms: "1 double room (sleeps 2)", total: 2780, deposit: 400, travelWindow: "Apr – Oct 2027", capacity: 10, extras: ["Beach villa", "Sunset dinner", "Spa for two"] }) },
  { trip: "Orlando Parks", live: true, fields: pkg({ name: "Orlando Family Fun", group: "Family", adults: 2, children: 2, rooms: "1 family room (sleeps 4)", total: 4380, deposit: 400, travelWindow: "Jul – Aug 2027", capacity: 10, adjustForExtra: true, extraAdult: 1300, extraChild: 890, extraInfant: 150, notIncluded: "Meals, fuel, theme-park parking", extras: ["4-park tickets", "Car hire", "Family room"] }) },
  { trip: "Val Thorens Ski Week", live: true, fields: pkg({ name: "Ski Week for 6 Friends", group: "Friends", adults: 6, rooms: "Shared chalet", total: 6420, deposit: 600, travelWindow: "Jan – Mar 2027", extras: ["Private chalet", "Lift passes", "Ski hire"] }) },
  { trip: "Dubai City & Desert", live: false, fields: pkg({ name: "Dubai Family Break", group: "Family", adults: 2, children: 1, infants: 1, rooms: "1 family room (sleeps 4)", total: 2490, travelWindow: "Oct – Apr", extras: ["Desert safari", "Aquarium tickets"] }) },
  { trip: "Greek Islands Cruise", live: true, fields: pkg({ name: "Company Retreat, Santorini", group: "Group", adults: 12, rooms: "Rooms to be confirmed", total: 21600, deposit: 2000, travelWindow: "May – Jun 2027", extras: ["Meeting room", "Private transfers", "Group dinner"] }) },
];

const FAQS: [string, string, string, string[]][] = [
  ["Booking & payments", "How do I book?", "Choose a trip and date, pay the deposit, and our team confirms everything by email within one working day.", ["How can I reserve?", "What are the steps to book?"]],
  ["Booking & payments", "How much is the deposit?", "The deposit is £200 per person, or 20% for trips over £3,000.", ["Do I pay everything now?"]],
  ["Booking & payments", "Can I pay in instalments?", "Yes. After the deposit you can spread the balance monthly, as long as it's paid 8 weeks before departure.", ["Monthly payments?"]],
  ["Cancellations & changes", "What is your cancellation policy?", "More than 8 weeks before departure you lose the deposit only. 8 to 4 weeks: 50%. Less than 4 weeks: no refund.", ["Can I get a refund?"]],
  ["Cancellations & changes", "Can I change my dates?", "Yes, up to 8 weeks before departure for a £50 change fee per booking, subject to availability.", []],
  ["Travel documents", "Do I need a visa?", "It depends on your passport and destination. Zeen tells you what our General info says for that country, and our team confirms.", ["Visa for Bali?", "Visa for Dubai?"]],
  ["Travel documents", "How long must my passport be valid?", "At least 6 months after you return for most destinations.", []],
  ["Flights & baggage", "Which airports do you fly from?", "London Heathrow, Gatwick, Manchester and Birmingham. Each trip lists its own airports.", ["Do you fly from Manchester?"]],
  ["Flights & baggage", "How much luggage can I take?", "23kg checked bag and 7kg cabin bag per person on most of our flights.", []],
  ["Protection & policies", "Is my holiday ATOL protected?", "Yes. All our flight packages are ATOL protected.", []],
];
const INFOS: Record<string, string> = {
  about: "Family-run agency in Leeds since 2009. 3 travel consultants. Holidays, tours, cruises and Umrah.",
  hours: "Mon–Fri 09:00–18:00, Sat 10:00–14:00. Office in Leeds city centre.",
  payments: "Card, bank transfer and Klarna. No cash. Deposits by card only.",
  protection: "All our flight packages are ATOL protected. We are ABTA members.",
  visas: "UAE, Indonesia, USA (ESTA), Saudi Arabia, Maldives. Linked to official government pages.",
};
const UNANSWERED: [string, number, number, string][] = [
  ["Do you include travel insurance?", 4, 2, "Emma C."],
  ["Can I pay in instalments for the Maldives?", 3, 26, "Daniel"],
  ["Is there a kids club at the Orlando hotel?", 2, 28, "Hughes"],
  ["Do I need a visa for Bali with an Indian passport?", 2, 50, "Priya"],
  ["Can we bring our dog on the ski trip?", 1, 74, "Lena F."],
];

/** Gives every live document its search chunk (one per document, as saving it in the dashboard does), so the Simulator can find it. */
async function indexDocs(agencyId: string): Promise<string> {
  const key = readFileSync(".env", "utf8").split(/\r?\n/).find((l) => l.startsWith("VOYAGE_API_KEY="));
  if (!key) return "No VOYAGE_API_KEY, so nothing is indexed.";
  process.env.VOYAGE_API_KEY = key.slice("VOYAGE_API_KEY=".length).replace(/^"|"$/g, "");
  const docs = await db.waKbDocument.findMany({ where: { agencyId, status: "LIVE" }, select: { id: true, rawText: true } });
  const result = await embed(docs.map((d) => d.rawText), "document");
  if (!result.ok) return `Not indexed: ${result.error}`;
  for (let i = 0; i < docs.length; i++) {
    await db.$executeRaw`INSERT INTO "WaKbChunk" ("id", "agencyId", "documentId", "content", "embedding", "tokenCount", "createdAt") VALUES (${`seed_${docs[i]!.id}`}, ${agencyId}, ${docs[i]!.id}, ${docs[i]!.rawText}, ${toVectorLiteral(result.embeddings[i]!)}::vector, ${Math.ceil(docs[i]!.rawText.length / 4)}, now())`;
  }
  return `Indexed ${docs.length} live documents.`;
}

async function main() {
  const user = await db.user.upsert({ where: { email: "sarah@bluewave-demo.test" }, update: {}, create: { email: "sarah@bluewave-demo.test", name: "Sarah Collins" } });
  const existing = await db.waAgency.findUnique({ where: { slug: "bluewave-travel-demo" } });
  if (existing) await db.waAgency.delete({ where: { id: existing.id } });
  const agency = await db.waAgency.create({
    data: {
      name: "Bluewave Travel", slug: "bluewave-travel-demo", country: "GB", vertical: "travel", status: "LIVE", termsAcceptedAt: new Date(), termsAcceptedById: user.id, termsVersion: "2026-11",
      memberships: { create: { userId: user.id, role: "OWNER" } },
      subscription: { create: { plan: "GROWTH", status: "ACTIVE" } }, // Agency Pro: 3 seats, so teammates can be tried
      agentSettings: { create: { agentName: "Zeen", languagesEnabled: ["en", "fr", "es", "ar"] } },
    },
  });
  const tripIds = new Map<string, string>();
  for (const t of TRIPS) tripIds.set(t.name, (await db.waKbDocument.create({ data: { agencyId: agency.id, kind: "TRIP", title: t.name, rawText: tripToText(t), fields: t as object, status: "LIVE" } })).id);
  for (const k of PACKAGES) {
    const f = { ...k.fields, tripRef: tripIds.get(k.trip) ?? null };
    const t = TRIPS.find((x) => x.name === k.trip);
    await db.waKbDocument.create({ data: { agencyId: agency.id, kind: "GROUP_PACKAGE", title: f.name, rawText: packageToText(f, "GBP", t ? { name: t.name, nights: t.nights } : null), fields: f as object, status: k.live ? "LIVE" : "DRAFT" } });
  }
  for (const [category, question, answer, alts] of FAQS) {
    const f: FaqFields = { ...emptyFaq(), question, answer, category, alts };
    await db.waKbDocument.create({ data: { agencyId: agency.id, kind: "FAQ", title: question, rawText: faqToText(f), fields: f as object, status: "LIVE" } });
  }
  for (const type of STANDARD_INFO) {
    if (!INFOS[type]) continue;
    const f = { ...emptyInfo(type), title: defaultInfoTitle(type, agency.name, "GB"), content: INFOS[type]!, reviewedAt: new Date().toISOString() };
    await db.waKbDocument.create({ data: { agencyId: agency.id, kind: "INFO", title: f.title, rawText: infoToText(f), fields: f as object, status: "LIVE" } });
  }
  for (const [question, count, hoursAgo, by] of UNANSWERED) {
    await db.waUnansweredQuestion.create({ data: { agencyId: agency.id, question, key: question.toLowerCase().replace(/[^a-z0-9 ]/g, ""), count, lastAskedAt: new Date(Date.now() - hoursAgo * 3600_000), lastAskedBy: by } });
  }
  // A connection that looks real in the dashboard but can never send: local and preview environments never send (see
  // src/lib/whatsapp-umrah/provider/index.ts), and the token is a made-up value Meta would reject.
  const key = readFileSync(".env", "utf8").split(/\r?\n/).find((l) => l.startsWith("META_ACCESS_TOKEN_ENCRYPTION_KEY="));
  if (key) process.env.META_ACCESS_TOKEN_ENCRYPTION_KEY = key.slice("META_ACCESS_TOKEN_ENCRYPTION_KEY=".length).replace(/^"|"$/g, "");
  await db.waWhatsAppAccount.create({ data: { agencyId: agency.id, status: "CONNECTED", wabaId: "demo-no-waba", phoneNumberId: `demo-never-sends-${agency.id}`, displayPhoneNumber: "+44 20 7946 0000", encryptedAccessToken: encryptSecret("demo-token-that-cannot-send", "META_ACCESS_TOKEN_ENCRYPTION_KEY"), connectedAt: new Date() } });
  await seedChats(db, agency.id, user.id);
  const indexed = await indexDocs(agency.id);
  console.log(indexed);
  const token = randomBytes(32).toString("hex");
  await db.session.create({ data: { sessionToken: token, userId: user.id, expires: new Date(Date.now() + 7 * 24 * 3600 * 1000) } });
  console.log(`Seeded ${agency.name} (${agency.id}), ${TRIPS.length} trips, ${PACKAGES.length} packages, ${FAQS.length} FAQs, ${UNANSWERED.length} unanswered.`);
  console.log(`Open  http://localhost:3000/zeen/${agency.id}`);
  console.log(`Cookie  authjs.session-token=${token}`);
}
main().finally(() => db.$disconnect());
