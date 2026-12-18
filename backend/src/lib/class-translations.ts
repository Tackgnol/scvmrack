import { SUPPORTED_LOCALES, type SupportedLocale } from '../config/locales.js';

/** Only use an authored fallback when the class does not offer the requested language. */
export function authoredLanguage(locale: string, classLanguages: readonly string[]): SupportedLocale | null {
  if (classLanguages.includes(locale)) {
    return null;
  }
  return SUPPORTED_LOCALES.find((language) => classLanguages.includes(language)) ?? null;
}

export type ClassText = {
  name: string;
  nameKey: string | null;
  descriptionKey: string | null;
  languages: readonly string[];
};

/** Keep one decision per class in input order, even when several classes share a key. */
export function classTextLookup(locale: SupportedLocale, classes: readonly ClassText[]) {
  const keys = new Set<string>();
  const locales = new Set([locale]);
  const entries = classes.map(({ name, nameKey, descriptionKey, languages }) => {
    if (nameKey !== null) {
      keys.add(nameKey);
    }
    if (descriptionKey !== null) {
      keys.add(descriptionKey);
    }
    const fallback = authoredLanguage(locale, languages);
    if (fallback) {
      locales.add(fallback);
    }
    return { name, nameKey, descriptionKey, fallback };
  });
  return { locale, entries, keys: [...keys], locales: [...locales] };
}

/** Prefer requested text, then the planned authored text, then the stored name or null description. */
export function selectClassTexts(
  plan: ReturnType<typeof classTextLookup>,
  rows: readonly { locale: string; key: string; value: string }[],
) {
  const byLocale = new Map<string, Map<string, string>>();
  for (const { locale, key, value } of rows) {
    const texts = byLocale.get(locale) ?? new Map<string, string>();
    texts.set(key, value);
    byLocale.set(locale, texts);
  }

  const requested = byLocale.get(plan.locale);
  return plan.entries.map(({ name, nameKey, descriptionKey, fallback }) => {
    const authored = fallback ? byLocale.get(fallback) : undefined;
    const get = (key: string | null) =>
      key === null ? undefined : requested?.get(key) ?? authored?.get(key);
    return { name: get(nameKey) ?? name, description: get(descriptionKey) ?? null };
  });
}
