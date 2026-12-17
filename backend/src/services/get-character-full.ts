import { catalogRepository } from '../repositories/catalog-repository.js';
import { characterRepository } from '../repositories/character-repository.js';
import { findTranslationsWithAuthoredFallback } from './class-translations.js';
import {
  collectSheetInputs, sheetTranslationKeys, assembleSheet, localizeSheet, type CharacterRowLike,
} from '../lib/sheet-assembly.js';
import type { CharacterSheet } from '../schemas/character.js';
import type { DraftPreview } from '../schemas/draft.js';

/**
 * Returns the full character with all resolved items and computed fields,
 * or null if the character does not exist.
 * Output is already in camelCase — do NOT apply camelCaseJsonbFields.
 */
export async function getCharacterFull(
  id: string,
  locale: string,
): Promise<CharacterSheet | null> {
  const row = await characterRepository.findFullRow(id);
  if (!row) {
    return null;
  }
  return hydrateCharacterRow(row, locale);
}

/**
 * Resolve catalog/translation data and computed fields for a row-shaped
 * character. Pure with respect to the `characters` table — only reads
 * catalog/translation tables. Used for both real reads and draft previews.
 */
export async function hydrateCharacterRow(
  row: CharacterRowLike & { id: string },
  locale: string,
): Promise<CharacterSheet>;
export async function hydrateCharacterRow(
  row: CharacterRowLike,
  locale: string,
): Promise<DraftPreview>;
export async function hydrateCharacterRow(
  row: CharacterRowLike,
  locale: string,
): Promise<DraftPreview> {
  const input = collectSheetInputs(row);
  const { allItemKeys, abilityKeys } = input;
  const [weapons, armors, equips, pets, cls, abilityTables, abilityModifiers] = await Promise.all([
    catalogRepository.findWeaponsByKeys(allItemKeys),
    catalogRepository.findArmorsByKeys(allItemKeys),
    catalogRepository.findEquipmentByKeys(allItemKeys),
    catalogRepository.findPetsByKeys(allItemKeys),
    row.classId !== null
      ? catalogRepository.findClassById(row.classId)
      : Promise.resolve(null),
    catalogRepository.findAbilityTables(abilityKeys),
    row.classId !== null && abilityKeys.length > 0
      ? catalogRepository.findClassAbilityModifiers(row.classId, abilityKeys)
      : [],
  ]);
  const keys = sheetTranslationKeys(input, cls, abilityTables);
  const translations = await findTranslationsWithAuthoredFallback(locale, cls?.languages ?? [], keys);
  const prepared = assembleSheet(input, locale, {
    weapons, armors, equips, pets, cls, abilityTables, abilityModifiers, translations,
  });
  const labels = prepared.missingKeys.length
    ? await catalogRepository.findTranslations(locale, prepared.missingKeys)
    : [];
  return localizeSheet(prepared, translations, labels);
}
