/* "{n} trip" / "{n} trips": two dictionary keys per word, so each language writes its own plural form. */
export const plural = (t: (text: string, values?: Record<string, string | number>) => string, n: number, word: string) =>
  t(n === 1 ? `{n} ${word}` : `{n} ${word}s`, { n });
