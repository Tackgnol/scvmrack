/** The language a one-language class falls back to when it isn't written in `locale`, else null. */
export function authoredLanguage(locale: string, classLanguages: readonly string[]): string | null {
  return classLanguages.length > 0 && !classLanguages.includes(locale) ? classLanguages[0] : null;
}

export type ClassText = {
  name: string;
  nameKey: string | null;
  descriptionKey: string | null;
  languages: readonly string[];
};

export function classTextLookup(locale: string, classes: readonly ClassText[]) {
  const keys = new Set<string>();
  const locales = new Set([locale]);
  for (const cls of classes) {
    if (cls.nameKey !== null) {
      keys.add(cls.nameKey);
    }
    if (cls.descriptionKey !== null) {
      keys.add(cls.descriptionKey);
    }
    const fallback = authoredLanguage(locale, cls.languages);
    if (fallback) {
      locales.add(fallback);
    }
  }
  return { keys: [...keys], locales: [...locales] };
}

/** Prefer requested text, then the authored locale for single-language classes, then the stored name or null description. */
export function selectClassTexts(
  locale: string,
  classes: readonly ClassText[],
  rows: readonly { locale: string; key: string; value: string }[],
) {
  const text = new Map(rows.map((row) => [`${row.locale}:${row.key}`, row.value]));
  return classes.map((cls) => {
    const fallback = authoredLanguage(locale, cls.languages);
    const get = (key: string | null) =>
      key === null
        ? undefined
        : text.get(`${locale}:${key}`) ?? (fallback ? text.get(`${fallback}:${key}`) : undefined);
    return { name: get(cls.nameKey) ?? cls.name, description: get(cls.descriptionKey) ?? null };
  });
}
