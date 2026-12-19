import type { SheetAbility } from '../schemas/character.js';
import type { AbilityTable } from './sheet-catalog.js';
import { translate, type Item, type TranslationMap } from './sheet-values.js';

export function resolveAbilities(
  abilities: Item[],
  translations: TranslationMap,
  tables: AbilityTable[],
): SheetAbility[] {
  const tableByKey = new Map(tables.map(table => [table.abilityKey, table]));
  return abilities.map(ab => {
    const key = typeof ab.key === 'string' ? ab.key : null;
    if (!key) {
      // A keyless ability is passed through as stored, where the request schema's ability shape held it.
      return { ...ab } as SheetAbility;
    }

    const name = translate(translations, key) ?? key;
    const description = translate(translations, `${key}.description`) ?? '';
    const result: SheetAbility = { key, name, description };
    if (typeof ab.comment === 'string') {
      result.comment = ab.comment;
    }
    if (isTableResult(ab.tableResult)) {
      result.tableResult = ab.tableResult;
    }
    const table = tableByKey.get(key);
    if (table) {
      result.table = resolveAbilityTable(table, translations);
    }
    return result;
  });
}

function isTableResult(value: unknown): value is { roll: number; text: string; itemKey: string | null } {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const result = value as Record<string, unknown>;
  return Number.isInteger(result.roll) && typeof result.text === 'string' &&
    (typeof result.itemKey === 'string' || result.itemKey === null);
}

/** A reference table for display: each row's text and linked item named. */
function resolveAbilityTable(table: AbilityTable, translations: TranslationMap) {
  return {
    die: table.die,
    rows: table.rows.map(row => ({
      roll: row.roll,
      text: translate(translations, row.textKey) ?? row.textKey,
      itemKey: row.itemKey,
      itemName: row.itemKey ? (translate(translations, row.itemKey) ?? row.itemKey) : null,
    })),
  };
}
