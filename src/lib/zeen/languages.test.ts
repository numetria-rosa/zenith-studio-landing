import { describe, expect, it } from "vitest";
import { guessLanguage } from "@/lib/whatsapp-umrah/agent/language";
import { falseBookingClaimCheck, hedgeCheck, runGuards } from "@/lib/whatsapp-umrah/agent/guards";
import { isOptOutMessage, optOutLanguage } from "@/lib/whatsapp-umrah/agent/pre-guards";
import { plainThousands } from "@/lib/whatsapp-umrah/agent/digits";
import { buildPersona, LANGUAGE_NAMES } from "@/lib/whatsapp-umrah/agent/persona";
import { HOLDING_FOLLOW_UPS, HOLDING_MESSAGES, identityReply, OPT_IN_REPLIES, OPT_OUT_REPLIES, SENSITIVE_DATA_REPLIES, TRAVEL_OFF_TOPIC_REPLIES, VOICE_NOTE_REPLIES } from "@/lib/whatsapp-umrah/agent/fixed-replies";
import { CORE_LANGUAGES, LANGUAGES, type AgentDraft } from "@/lib/whatsapp-umrah/agent/types";
import { languagesFor, systemPromptFor } from "@/lib/whatsapp-umrah/vertical";
import { groupFrom, tripValue } from "./agent-rules";
import { formatMoney, parseMoney } from "./kb/money";
import { asksGroupPrice, monthAsked, pricesIn } from "./trip-quote";
import { englishMonths, seasonFor } from "./quote";

const draft = (reply: string): AgentDraft => ({ reply, language: "es", intent: "other", leadFields: null, handoffReason: null, confidence: 0.9, kbIdsUsed: [] });

describe("the ten languages of the travel agent", () => {
  it("travel has all ten and the Umrah agent keeps its five", () => {
    expect([...languagesFor("travel")].sort()).toEqual(["ar", "de", "en", "es", "fr", "it", "pt", "sv", "tr", "ur"]);
    expect([...languagesFor("umrah")]).toEqual([...CORE_LANGUAGES]);
    expect(buildPersona(null, null).languages).toEqual([...CORE_LANGUAGES]);
    for (const name of ["Spanish", "German", "Italian", "Portuguese", "Swedish"]) expect(systemPromptFor("travel").text).toContain(name);
    expect(systemPromptFor("umrah").text).not.toContain("Spanish");
  });
  it("every fixed reply exists in every language", () => {
    for (const l of LANGUAGES) {
      for (const map of [HOLDING_MESSAGES, HOLDING_FOLLOW_UPS, SENSITIVE_DATA_REPLIES, VOICE_NOTE_REPLIES, OPT_OUT_REPLIES, OPT_IN_REPLIES, TRAVEL_OFF_TOPIC_REPLIES]) expect(map[l].length).toBeGreaterThan(20);
      expect(identityReply(l, "Zeen", "Bluewave")).toContain("Zeen");
      expect(LANGUAGE_NAMES[l]).toBeTruthy();
    }
  });
  it.each([
    ["es", "Hola, ¿cuánto cuesta el viaje a Bali?"],
    ["es", "Quiero un precio para 2 personas"],
    ["de", "Hallo, wie viel kostet die Reise nach Dubai?"],
    ["de", "Gibt es das für 4 Personen?"],
    ["it", "Ciao, quanto costa il viaggio alle Maldive?"],
    ["it", "Vorrei andare a Santorini"],
    ["pt", "Olá, quanto custa a viagem para Bali?"],
    ["pt", "Gostaria de saber o preço"],
    ["sv", "Hej, vad kostar resan till Bali?"],
    ["sv", "Hur mycket är det för 4 personer i juni?"],
    ["sv", "Finns det plats i mars och vad ingår?"],
    ["sv", "Tack"],
    ["sv", "Här är mitt passnummer: X1234567"],
    ["fr", "Bonjour, combien coûte le voyage à Bali ?"],
    ["en", "How much is the Bali trip per person?"],
    ["en", "Can we pay per person with a card?"],
    ["tr", "Fiyat nedir, tarihler hangi aylar için uygun mu? Teşekkürler"],
    ["ar", "كم سعر الرحلة؟"],
  ])("recognises %s: %s", (language, text) => expect(guessLanguage(text, LANGUAGES)).toBe(language));
  it("the Umrah agent never guesses one of the five new languages", () => {
    expect(CORE_LANGUAGES as readonly string[]).toContain(guessLanguage("Hola, ¿cuánto cuesta el viaje?"));
  });
  it("STOP works in the new languages, and asking to cancel a booking is not STOP", () => {
    for (const word of ["Baja", "Stopp", "Abmelden", "Annulla iscrizione", "Sair", "Parar.", "Sluta", "Avregistrera", "STOP"]) expect(isOptOutMessage(word)).toBe(true);
    for (const text of ["Cancelar", "Quiero cancelar mi reserva", "Wann kann ich abmelden?", "Jag vill avboka min resa"]) expect(isOptOutMessage(text)).toBe(false);
  });
  it.each(["He reservado su viaje.", "Su reserva está confirmada.", "Ich habe die Reise für Sie gebucht.", "Ihre Buchung ist bestätigt.", "Ho prenotato il viaggio.", "La sua prenotazione è confermata.", "Reservei a sua viagem.", "A sua reserva está confirmada.", "Votre réservation est confirmée.", "Jag har bokat resan åt dig.", "Din bokning är bekräftad.", "Tack för din bokning!"])("rejects a false booking claim: %s", (reply) =>
    expect(falseBookingClaimCheck(draft(reply))?.guard).toBe("false_booking_claim"));
  it.each(["El equipo confirmará su reserva.", "Ich habe das nicht gebucht, das macht unser Team.", "No he reservado nada todavía.", "Il team confermerà la prenotazione.", "A equipa vai confirmar a sua reserva.", "Jag har inte bokat något ännu.", "Vårt team bekräftar din bokning.", "Tack för din bokningsförfrågan."])("allows an honest reply: %s", (reply) =>
    expect(falseBookingClaimCheck(draft(reply))).toBeNull());
  it.each(["No estoy seguro.", "Ich bin mir nicht sicher.", "Non sono sicuro.", "Não tenho a certeza.", "Jag är inte säker.", "Jag ska kolla det med teamet."])("treats a hedge as no answer: %s", (reply) => expect(hedgeCheck(draft(reply))?.guard).toBe("hedge"));
  it("reads a head count and a per-person price in other languages", () => {
    expect(groupFrom("Bali para 2 personas en junio")).toEqual({ adults: 2, children: 0, infants: 0 });
    expect(groupFrom("Für 4 Erwachsene")).toEqual({ adults: 4, children: 0, infants: 0 });
    expect(groupFrom("Bali för 2 vuxna i juni")).toEqual({ adults: 2, children: 0, infants: 0 });
    expect(groupFrom("2 vuxna och 2 barn")).toBeNull();
    expect(tripValue({ travellers: 2, reply: "Resan kostar *11,900 kr* per person.", matches: [] })).toBe(23800);
    expect(tripValue({ travellers: 2, reply: "SEK 11,900 per person.", matches: [] })).toBe(23800);
    expect(groupFrom("2 adultos y 2 niños")).toBeNull();
    expect(tripValue({ travellers: 6, reply: "Son *£1,190* por persona.", matches: [] })).toBe(7140);
    expect(tripValue({ travellers: 6, reply: "£1,190 pro Person.", matches: [] })).toBe(7140);
  });
});

describe("prices written the European way", () => {
  const KB = "Bali Escape: adult £1,190 per person, deposit £200, peak £1,490.";
  const priced = (reply: string, language: AgentDraft["language"]) => runGuards({ ...draft(reply), language, intent: "pricing", kbIdsUsed: ["c1"] }, KB).map((f) => f.guard);
  it.each([["de", "Der Preis pro Person beträgt £1.190."], ["it", "Il prezzo è £1.190 a persona."], ["pt", "O preço é £1.190,00 por pessoa."], ["es", "Cuesta 1.190 £ por persona."]] as const)("accepts a real price in %s", (language, reply) => expect(priced(reply, language)).toEqual([]));
  it("still rejects an invented one", () => {
    expect(priced("Der Preis beträgt £1.277.", "de")).toContain("grounding");
    expect(priced("Il prezzo è £9.999.", "it")).toContain("grounding");
  });
  it("changes nothing in English, and leaves dates and decimals alone", () => {
    expect(priced("It is £1.190.", "en")).toContain("grounding");
    expect(plainThousands("14.06.2027, 1.5 km, £1.190.", "de")).toBe("14.06.2027, 1.5 km, £1190.");
  });
});

describe("Swedish kronor", () => {
  const KB = "Bali Escape: adult SEK 11,900 per person, deposit SEK 2,000 per person.";
  const priced = (reply: string) => runGuards({ ...draft(reply), language: "sv", intent: "pricing", kbIdsUsed: ["c1"] }, KB).map((f) => f.guard);
  it.each(["Resan kostar SEK 11,900 per person.", "Resan kostar 11 900 kr per person.", "Resan kostar 11.900 kr per person."])("accepts a real price: %s", (reply) => expect(priced(reply)).toEqual([]));
  it.each(["Resan kostar 23 800 kr per person.", "Resan kostar SEK 23,800 per person."])("rejects a group total given as one person's price: %s", (reply) => expect(priced(reply)).toContain("per_person_claim"));
  it("reads what an owner types, and shows it one way", () => {
    expect(["11 900 kr", "11.900,00 kr", "SEK 11,900", "11900:-", "11900 kronor"].map(parseMoney)).toEqual([11900, 11900, 11900, 11900, 11900]);
    expect(formatMoney(11900, "SEK")).toBe("SEK 11,900");
  });
  it("finds the season of a date written in any language", () => {
    const seasons = [{ dates: "1 Apr – 30 Jun" }, { dates: "1 juli – 31 augusti" }];
    expect(["14 juni", "14 June", "14. Juni", "14 de junio", "le 14 juin", "14 giugno", "maj"].map((d) => seasonFor(seasons, d))).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(["10 juli 2027", "3 de agosto"].map((d) => seasonFor(seasons, d))).toEqual([1, 1]);
    expect(englishMonths("14 Jun 2027, 3 May, mid-June")).toBe("14 Jun 2027, 3 May, mid-June");
  });
  it("sees a price question for a group, and its date", () => {
    expect(asksGroupPrice("Vad kostar Bali Escape för 2 vuxna?")).toBe(true);
    expect(["Vi vill resa den 14 juni", "i mars", "3:e augusti"].map(monthAsked)).toEqual(["14 june", "march", "3 august"]);
    expect(pricesIn("Totalt 23 800 kr, handpenning SEK 4,000")).toEqual(["23800", "4000"]);
  });
});

describe("the STOP confirmation", () => {
  it("is in the language of the word, when the word makes it certain", () => {
    expect([optOutLanguage("Baja"), optOutLanguage("Abmelden"), optOutLanguage("Annulla iscrizione"), optOutLanguage("Sair"), optOutLanguage("Avregistrera")]).toEqual(["es", "de", "it", "pt", "sv"]);
    expect([optOutLanguage("stop"), optOutLanguage("parar"), optOutLanguage("Stopp.")]).toEqual([null, null, null]);
  });
});
