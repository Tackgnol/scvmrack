import { snakeToCamel } from '../utils.js';

export type Item = Record<string, unknown>;
export type TranslationMap = ReadonlyMap<string, string>;

/** Shallow snake_case → camelCase key normalization for stored JSONB items. */
function normalizeItemKeys(item: unknown): Item {
  if (item === null || typeof item !== 'object' || Array.isArray(item)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(item as Record<string, unknown>).map(([k, v]) => [snakeToCamel(k), v])
  );
}

export function asItems(json: unknown): Item[] {
  if (!Array.isArray(json)) {
    return [];
  }
  return json.map(normalizeItemKeys);
}

export function asItem(json: unknown): Item | null {
  if (json === null || json === undefined) {
    return null;
  }
  if (typeof json !== 'object' || Array.isArray(json)) {
    return null;
  }
  return normalizeItemKeys(json as Record<string, unknown>);
}

export function itemKey(item: Item): string | null {
  return typeof item.key === 'string' && item.key ? item.key : null;
}

export function translate(translations: TranslationMap, key: string | null | undefined): string | null {
  return key ? (translations.get(key) ?? null) : null;
}
