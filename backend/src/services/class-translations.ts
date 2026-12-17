import { catalogRepository } from '../repositories/catalog-repository.js';
import { authoredLanguage, classTextLookup, selectClassTexts, type ClassText } from '../lib/class-translations.js';

export async function findTranslationsWithAuthoredFallback(
  locale: string,
  classLanguages: readonly string[],
  keys: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(keys)];
  const rows = await catalogRepository.findTranslations(locale, unique);
  const translations = new Map(rows.map((row) => [row.key, row.value]));
  const fallback = authoredLanguage(locale, classLanguages);
  if (!fallback) {
    return translations;
  }
  const missing = unique.filter((key) => !translations.has(key));
  if (missing.length) {
    for (const row of await catalogRepository.findTranslations(fallback, missing)) {
      translations.set(row.key, row.value);
    }
  }
  return translations;
}

export async function translatedClassTexts(locale: string, classes: readonly ClassText[]) {
  const { keys, locales } = classTextLookup(locale, classes);
  const rows = await catalogRepository.findTranslationsMultiLocale(keys, locales);
  return selectClassTexts(locale, classes, rows);
}
