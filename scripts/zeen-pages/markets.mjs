// Zeen's country pages: what differs from the UK page. Prices must match src/lib/zeen/plans.ts (zeen-country-pages.test.ts checks).
// [Starter, Agency Pro, Zeen Business] a month and a pack of 500 replies; a year costs ten months.
export const PRICES = {
  GBP: { plans: [39, 79, 299], pack: 15 },
  USD: { plans: [49, 99, 379], pack: 19 },
  CAD: { plans: [69, 139, 529], pack: 27 },
  EUR: { plans: [45, 89, 339], pack: 17 },
  AED: { plans: [179, 369, 1399], pack: 69 },
  SAR: { plans: [189, 379, 1449], pack: 69 },
  SEK: { plans: [549, 1090, 3990], pack: 199 },
};

// `dashboard` is the language the buyer's dashboard opens in (added to the checkout's return address).
// `sample` multiplies the demo chat's prices, so a trip to Bali costs a believable amount in dirhams, riyals and kronor.
export const COUNTRIES = {
  us: { region: "US", currency: "USD", lang: "en", dashboard: "en-US", airports: ["New York JFK", "Boston"], who: "For US travel agencies", priced: "Priced in US dollars" },
  ca: { region: "CA", currency: "CAD", lang: "en", dashboard: "en", airports: ["Toronto Pearson", "Montreal"], who: "For Canadian travel agencies", priced: "Priced in Canadian dollars" },
  es: { region: "ES", currency: "EUR", lang: "es", dashboard: "es", airports: ["Madrid", "Barcelona"] },
  fr: { region: "FR", currency: "EUR", lang: "fr", dashboard: "fr", airports: ["Paris Charles de Gaulle", "Lyon"] },
  it: { region: "IT", currency: "EUR", lang: "it", dashboard: "it", airports: ["Roma Fiumicino", "Milano"] },
  de: { region: "DE", currency: "EUR", lang: "de", dashboard: "de", airports: ["Frankfurt", "München"] },
  se: { region: "SE", currency: "SEK", lang: "sv", dashboard: "sv", sample: 10, airports: ["Stockholm Arlanda", "Göteborg Landvetter"] },
  // The same countries in English, which the menu opens first. The addresses above were in emails before these pages existed, so they keep the country's own language.
  "es-en": { region: "ES", currency: "EUR", lang: "en", airports: ["Madrid", "Barcelona"], who: "For travel agencies in Spain", priced: "Priced in euros" },
  "fr-en": { region: "FR", currency: "EUR", lang: "en", airports: ["Paris Charles de Gaulle", "Lyon"], who: "For travel agencies in France", priced: "Priced in euros" },
  "it-en": { region: "IT", currency: "EUR", lang: "en", airports: ["Rome Fiumicino", "Milan"], who: "For travel agencies in Italy", priced: "Priced in euros" },
  "de-en": { region: "DE", currency: "EUR", lang: "en", airports: ["Frankfurt", "Munich"], who: "For travel agencies in Germany", priced: "Priced in euros" },
  "se-en": { region: "SE", currency: "SEK", lang: "en", sample: 10, airports: ["Stockholm Arlanda", "Gothenburg Landvetter"], who: "For travel agencies in Sweden", priced: "Priced in Swedish kronor" },
  ae: { region: "AE", currency: "AED", lang: "en", dashboard: "en", sample: 5, airports: ["Dubai", "Abu Dhabi"], who: "For UAE travel agencies", priced: "Priced in UAE dirhams" },
  sa: { region: "SA", currency: "SAR", lang: "en", dashboard: "en", sample: 5, airports: ["Riyadh", "Jeddah"], who: "For travel agencies in Saudi Arabia", priced: "Priced in Saudi riyals" },
  "ae-ar": { region: "AE", currency: "AED", lang: "ar", sample: 5, airports: ["دبي", "أبوظبي"], country: "الإمارات", money: "بالدرهم الإماراتي", unit: "درهم" },
  "sa-ar": { region: "SA", currency: "SAR", lang: "ar", sample: 5, airports: ["الرياض", "جدة"], country: "السعودية", money: "بالريال السعودي", unit: "ريال" },
};
