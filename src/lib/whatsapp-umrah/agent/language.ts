import { CORE_LANGUAGES, type Language } from "./types";

// Letters that exist in Urdu's script but not in Arabic's.
const URDU_ONLY = /[ٹڈڑںےھگچپژہۓ]/;
const ARABIC_SCRIPT = /[؀-ۿ]/;
// Letters that are Turkish and not English (ö, ü and ç are too widely shared to count).
const TURKISH_ONLY = /[ğĞşŞıİ]/;

// French: letters English doesn't use (é è ê à â î ô û ù œ ë), or common French words. One strong word is enough,
// two weak ones are needed ("est", "pour", "les" also turn up inside other text).
const FRENCH_LETTERS = /[éèêàâîôûùœë]/i;
const FRENCH_STRONG = /\b(?:bonjour|bonsoir|salut|merci|combien|svp|salam alaykoum|s'il vous pla[iî]t|je voudrais|j'aimerais)\b/i;
const FRENCH_WEAK = /\b(?:je|vous|nous|est|les|des|une|pour|pas|avec|prix|voyage|quel|quelle|quand)\b/gi;

/* Spanish, German, Italian, Portuguese and Swedish share most of their accented letters with French, so they are told apart by
   telltale words first: a strong word or letter counts 2, a common word 1, and a language needs 2. */
const word = (list: string) => new RegExp(`(?<![\\p{L}])(?:${list})(?![\\p{L}])`, "giu");
const MARKERS: [Language, RegExp, RegExp][] = [
  ["es", /[ñ¿¡]|(?<![\p{L}])(?:hola|gracias|cuánto|cuanto cuesta|quiero|quisiera|buenos días|buenas tardes|buenas noches|precio|viaje|vuelo)(?![\p{L}])/giu, word("para|por|una|con|los|las|del|que|personas|niños|reserva|cuándo|dónde")],
  ["de", /ß|(?<![\p{L}])(?:hallo|danke|bitte|guten (?:tag|morgen|abend)|wie ?viel|ich möchte|ich hätte|reise|preis|kostet|buchen)(?![\p{L}])/giu, word("ich|und|der|die|das|für|nicht|mit|ein|eine|ist|wir|personen|wann|gibt")],
  ["it", /(?<![\p{L}])(?:ciao|buongiorno|buonasera|grazie|quanto costa|vorrei|prezzo|viaggio|salve|volo)(?![\p{L}])/giu, word("sono|con|una|gli|della|per favore|persone|bambini|quando|posso|avete|è")],
  ["pt", /[ãõ]|(?<![\p{L}])(?:olá|obrigad[oa]|quanto custa|bom dia|boa tarde|boa noite|gostaria|você|preço|viagem|voo)(?![\p{L}])/giu, word("para|uma|com|não|pessoas|crianças|quando|posso|têm|quero")],
  ["sv", /å|(?<![\p{L}])(?:hej|hejsan|tack|snälla|hur mycket|god (?:morgon|kväll)|jag vill|jag skulle|vad kostar|kostar|resan|resor|boka)(?![\p{L}])/giu, word("jag|här|mitt|mina|och|är|för|till|med|inte|ett|det|vi|har|kan|när|vad|finns|personer|vuxna|barn|pris")],
];

function markedLanguage(text: string, supported: readonly Language[]): Language | null {
  let best: { language: Language; score: number } | null = null;
  for (const [language, strong, weak] of MARKERS) {
    if (!supported.includes(language)) continue;
    const score = (text.match(strong)?.length ?? 0) * 2 + (text.match(weak)?.length ?? 0);
    if (score >= 2 && (!best || score > best.score)) best = { language, score };
  }
  return best?.language ?? null;
}

/** Which of our languages a short message is written in, from its script and a few telltale words. This is for the fixed
    replies that go out before (or without) the model, where the draft step's own language detection isn't
    available. Anything it can't tell apart is English. */
export function guessLanguage(text: string, supported: readonly Language[] = CORE_LANGUAGES): Language {
  if (URDU_ONLY.test(text)) return "ur";
  if (ARABIC_SCRIPT.test(text)) return "ar";
  if (TURKISH_ONLY.test(text)) return "tr";
  const marked = markedLanguage(text, supported);
  if (marked) return marked;
  if (FRENCH_STRONG.test(text) || FRENCH_LETTERS.test(text) || (text.match(FRENCH_WEAK) ?? []).length >= 2) return "fr";
  return "en";
}
