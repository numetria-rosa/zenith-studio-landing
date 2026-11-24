// Seeds the Bluewave Travel demo agency (the one in the Zeen travel designs) into the Neon BRANCH "zeen-travel-dev".
// Run:  npx jiti scripts/seed-zeen-demo.ts
// It refuses to run unless DATABASE_URL points at that branch, so it can never touch production. It never connects WhatsApp
// (no real message can be sent from this agency) and prints a session token to sign in locally.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_INCLUDED, emptyTrip, tripToText, type TripFields } from "../src/lib/zeen/kb/trip";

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

async function main() {
  const user = await db.user.upsert({ where: { email: "sarah@bluewave-demo.test" }, update: {}, create: { email: "sarah@bluewave-demo.test", name: "Sarah Collins" } });
  const existing = await db.waAgency.findUnique({ where: { slug: "bluewave-travel-demo" } });
  if (existing) await db.waAgency.delete({ where: { id: existing.id } });
  const agency = await db.waAgency.create({
    data: {
      name: "Bluewave Travel", slug: "bluewave-travel-demo", country: "GB", vertical: "travel", status: "LIVE", termsAcceptedAt: new Date(), termsAcceptedById: user.id, termsVersion: "2026-11",
      memberships: { create: { userId: user.id, role: "OWNER" } },
      subscription: { create: { plan: "STARTER", status: "ACTIVE" } },
      agentSettings: { create: { agentName: "Zeen" } },
    },
  });
  for (const t of TRIPS) await db.waKbDocument.create({ data: { agencyId: agency.id, kind: "TRIP", title: t.name, rawText: tripToText(t), fields: t as object, status: "LIVE" } });
  const token = randomBytes(32).toString("hex");
  await db.session.create({ data: { sessionToken: token, userId: user.id, expires: new Date(Date.now() + 7 * 24 * 3600 * 1000) } });
  console.log(`Seeded ${agency.name} (${agency.id}), ${TRIPS.length} trips.`);
  console.log(`Open  http://localhost:3000/zeen/${agency.id}`);
  console.log(`Cookie  authjs.session-token=${token}`);
}
main().finally(() => db.$disconnect());
