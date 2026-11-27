// The demo chats, leads and teammates from the Zeen travel designs. Sample data for the dev branch only; seed-zeen-demo.ts
// checks the database before calling this. Times are relative to now, so the 24-hour window and "today" always make sense.
import type { PrismaClient, WaConversationStatus, WaLeadStage, WaLeadStatus, WaMessageSender } from "@prisma/client";

const HOUR = 3_600_000;
const ago = (h: number) => new Date(Date.now() - h * HOUR);

type Chat = {
  name: string; phone: string; status: WaConversationStatus; assignee?: "sarah" | "james" | "mia";
  messages: [WaMessageSender, string, number][];
  note?: [string, number];
  lead: { stage: WaLeadStage; status?: WaLeadStatus; destination: string; tripType: string; travelDates: string; travelers: number; value?: number; budget?: number; from?: string; wants?: string; pack?: string; followInHours?: number; quoteSentHoursAgo?: number; expiresInHours?: number };
  ad?: boolean;
};

const CHATS: Chat[] = [
  { name: "Emma Clarke", phone: "447700900101", status: "HUMAN", assignee: "sarah", ad: true,
    messages: [["CUSTOMER", "Hi! Any 7-night Bali deals for 2 people in June?", 9], ["AI", "Yes! Our Bali Escape is £1,190 per person with return flights from London. Shall I hold 14 June for you?", 8.9], ["CUSTOMER", "Yes please, 2 adults! Is a beach villa possible?", 3], ["AI", "Villas are a great choice. I've passed you to Sarah from our team to price the upgrade.", 2.9]],
    note: ["checking the villa upgrade price with the hotel before quoting.", 2],
    lead: { stage: "QUALIFIED", status: "HOT", destination: "Bali", tripType: "Beach", travelDates: "14 Jun", travelers: 2, value: 2380, budget: 2500, from: "London", wants: "Beach villa", pack: "Bali Escape", followInHours: 2 } },
  { name: "Daniel & Priya", phone: "447700900102", status: "HUMAN",
    messages: [["CUSTOMER", "We'd love a Maldives honeymoon in September, about £7,000.", 6], ["AI", "Congratulations! I'll ask the team to put a plan together for you.", 5.9], ["CUSTOMER", "Can someone call us about the villa?", 4]],
    lead: { stage: "QUALIFIED", destination: "Maldives", tripType: "Honeymoon", travelDates: "Sep", travelers: 2, value: 6900, budget: 7000, pack: "Maldives Overwater" } },
  { name: "Hughes family", phone: "447700900103", status: "HUMAN", assignee: "james",
    messages: [["CUSTOMER", "Orlando in August for 2 adults and 2 kids?", 30], ["AI", "Our Orlando Family Fun package is £4,380 in total for 2 adults and 2 children. Shall I check dates?", 29.9], ["HUMAN", "Hi, here is your quote for Orlando: £5,200 for your dates.", 26], ["CUSTOMER", "Is the Orlando price per person?", 2]],
    lead: { stage: "QUOTE_SENT", destination: "Orlando", tripType: "Family", travelDates: "Aug", travelers: 4, value: 5200, pack: "Orlando Parks", quoteSentHoursAgo: 26, expiresInHours: 2 } },
  { name: "Marco Rossi", phone: "447700900104", status: "AI",
    messages: [["CUSTOMER", "Northern lights tour in February, 4 of us.", 80], ["AI", "Lovely choice. I'll get the team to send you a quote.", 79.9], ["CUSTOMER", "Thanks, will check with friends", 55]],
    lead: { stage: "QUOTE_SENT", destination: "Iceland", tripType: "Tour", travelDates: "Feb", travelers: 4, value: 3100, quoteSentHoursAgo: 60, expiresInHours: 96 } },
  { name: "Sophie Laurent", phone: "447700900105", status: "AI",
    messages: [["CUSTOMER", "Does the cruise include drinks?", 4], ["AI", "I'll check that with the team and come back to you.", 3.9]],
    lead: { stage: "DEPOSIT_PAID", destination: "Santorini", tripType: "Cruise", travelDates: "Jul", travelers: 2, value: 3640, pack: "Greek Islands Cruise" } },
  { name: "Oliver Grant", phone: "447700900106", status: "AI", messages: [["CUSTOMER", "Dubai in March for two?", 14], ["AI", "Dubai City & Desert is from £849 per person. When would you like to travel?", 13.9]], lead: { stage: "NEW", destination: "Dubai", tripType: "City break", travelDates: "Mar", travelers: 2, value: 1800 } },
  { name: "Patel group", phone: "447700900107", status: "AI", messages: [["CUSTOMER", "8 of us want Dubai in April, can someone call?", 15], ["AI", "Of course. I'll ask the team about your group.", 14.9]], lead: { stage: "NEW", destination: "Dubai", tripType: "Group", travelDates: "Apr", travelers: 8, value: 9600 } },
  { name: "Lena Fischer", phone: "447700900108", status: "AI", messages: [["CUSTOMER", "Ski week in January for 4?", 40], ["AI", "Val Thorens Ski Week is from £1,120 per person.", 39.9]], lead: { stage: "QUALIFIED", destination: "French Alps", tripType: "Ski", travelDates: "Jan", travelers: 4, value: 4400, pack: "Val Thorens Ski Week" } },
  { name: "Ahmed Khan", phone: "447700900109", status: "AI", messages: [["CUSTOMER", "Can you confirm our flight time?", 100], ["HUMAN", "Confirmed, details are in your email.", 99]], lead: { stage: "BOOKED", status: "WON", destination: "Makkah", tripType: "Umrah & Hajj", travelDates: "20 Dec", travelers: 3, value: 4050 } },
  { name: "Chloe Martin", phone: "447700900110", status: "AI", messages: [["CUSTOMER", "Thank you, all booked!", 120]], lead: { stage: "BOOKED", status: "WON", destination: "Lisbon", tripType: "City break", travelDates: "Dec", travelers: 2, value: 980 } },
  { name: "Tom Reed", phone: "447700900111", status: "AI", messages: [["CUSTOMER", "We'll leave it for this year, thanks.", 200]], lead: { stage: "LOST", status: "LOST", destination: "Bali", tripType: "Beach", travelDates: "Aug", travelers: 2, value: 2400 } },
];

export async function seedChats(db: PrismaClient, agencyId: string, sarahId: string) {
  const ids: Record<string, string> = { sarah: sarahId };
  for (const [key, name] of [["james", "James Wright"], ["mia", "Mia Chen"]] as const) {
    const u = await db.user.upsert({ where: { email: `${key}@bluewave-demo.test` }, update: {}, create: { email: `${key}@bluewave-demo.test`, name } });
    await db.waMembership.create({ data: { agencyId, userId: u.id, role: "AGENT" } });
    ids[key] = u.id;
  }
  const bali = await db.waKbDocument.findFirst({ where: { agencyId, kind: "TRIP", title: "Bali Escape" }, select: { id: true } });
  for (const c of CHATS) {
    const contact = await db.waContact.create({ data: { agencyId, phone: c.phone, name: c.name, marketingOptInAt: c.name === "Emma Clarke" ? ago(500) : null, createdAt: ago(c.messages[0]![2]) } });
    const lastCustomer = [...c.messages].reverse().find((m) => m[0] === "CUSTOMER");
    const conversation = await db.waConversation.create({
      data: { agencyId, contactId: contact.id, status: c.status, entryPoint: c.ad ? "CTWA_AD" : "ORGANIC", assigneeId: c.assignee ? ids[c.assignee] : null, lastCustomerMessageAt: lastCustomer ? ago(lastCustomer[2]) : null, createdAt: ago(c.messages[0]![2]), updatedAt: ago(c.messages[c.messages.length - 1]![2]) },
    });
    for (const [sender, body, h] of c.messages) {
      await db.waMessage.create({ data: { agencyId, conversationId: conversation.id, direction: sender === "CUSTOMER" ? "IN" : "OUT", sender, type: "TEXT", body, createdAt: ago(h), sourceDocIds: sender === "AI" && bali && /Bali/.test(body) ? [bali.id] : [] } });
    }
    if (c.status === "HUMAN") await db.waHandoff.create({ data: { agencyId, conversationId: conversation.id, reason: "customer asked about something for the team", triggeredBy: "AUTO", startedAt: ago(Math.min(...c.messages.map((m) => m[2]))) } });
    if (c.note) await db.waInternalNote.create({ data: { agencyId, conversationId: conversation.id, authorId: sarahId, authorName: "Sarah", body: c.note[0], createdAt: ago(c.note[1]) } });
    const l = c.lead;
    const lead = await db.waLead.create({
      data: {
        agencyId, conversationId: conversation.id, contactId: contact.id, stage: l.stage, status: l.status ?? "QUALIFIED", destination: l.destination, tripType: l.tripType, travelDates: l.travelDates, travelers: l.travelers, value: l.value ?? null, budgetGbp: l.budget ?? null, departureCity: l.from ?? null, hotelTier: l.wants ?? null, packagePreference: l.pack ?? null,
        ownerId: c.assignee ? ids[c.assignee] : null,
        followUpAt: l.followInHours !== undefined ? ago(-l.followInHours) : null,
        quoteSentAt: l.quoteSentHoursAgo !== undefined ? ago(l.quoteSentHoursAgo) : null,
        quoteExpiresAt: l.expiresInHours !== undefined ? ago(-l.expiresInHours) : null,
        createdAt: ago(c.messages[0]![2]),
      },
    });
    if (l.quoteSentHoursAgo !== undefined) await db.waLeadEvent.create({ data: { leadId: lead.id, type: "quote_sent", detail: String(l.value), createdAt: ago(l.quoteSentHoursAgo) } });
    if (l.stage === "BOOKED") await db.waLeadEvent.create({ data: { leadId: lead.id, type: "stage_changed", detail: "BOOKED", createdAt: ago(90) } });
  }
}
