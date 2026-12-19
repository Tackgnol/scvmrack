import { isNamedItem } from '../utils.js';
import { classAttribution } from './class-attribution.js';
import { isReportable } from './class-model.js';
import type { CharacterSheet } from '../schemas/character.js';
import type { DraftPreview } from '../schemas/draft.js';
import type { AbilityTable, ClassAbilityModifierRow, ClassCatalogRow, TranslationRow } from './sheet-catalog.js';
import { asItem, asItems, translate, type Item, type TranslationMap } from './sheet-values.js';
import { resolveAbilities } from './sheet-abilities.js';
import { indexGear, resolveGear, type GearCatalog } from './sheet-equipment.js';
import { calculateEncumbrance } from './sheet-encumbrance.js';
import { calculateDR, localizeModifiers, resolveComputedModifiers } from './sheet-modifiers.js';

/**
 * Structural shape of a character row for hydration. A real Prisma row
 * satisfies it; so does an in-memory draft preview (id: null, fresh dates).
 */
export interface CharacterRowLike {
  id: string | null;
  name: string;
  classId: number | null;
  origin: string | null;
  strength: number;
  agility: number;
  presence: number;
  toughness: number;
  maxHp: number;
  currentHp: number;
  omens: number | null;
  maxOmens: number | null;
  silver: number | null;
  habit: string | null;
  tale: string | null;
  bodyDescription: string | null;
  trait1: string | null;
  trait2: string | null;
  notes?: string | null;
  miseryCount?: number | null;
  abilities: unknown;
  equipment: unknown;
  storage?: unknown;
  equippedWeapons: unknown;
  equippedArmor: unknown;
  modifiers?: unknown;
  partyId?: string | null;
  joinedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export function collectSheetInputs(row: CharacterRowLike) {
  // Normalize stored JSONB (handles both SQL snake_case and PATCH camelCase)
  const equipment      = asItems(row.equipment).filter(isNamedItem);
  const storage        = asItems(row.storage).filter(isNamedItem);
  const equippedWeapons = asItems(row.equippedWeapons);
  const equippedArmor  = asItem(row.equippedArmor);
  const abilities      = asItems(row.abilities);
  const modifiers      = Array.isArray(row.modifiers)
    ? (row.modifiers as CharacterSheet['modifiers'])
    : [];

  const allItemParts: (Item | null)[] = [...equipment, ...storage, ...equippedWeapons, equippedArmor];
  const allItemKeys = [...new Set(
    allItemParts
      .filter((item): item is Item => item !== null)
      .map(item => typeof item.key === 'string' ? item.key : null)
      .filter((k): k is string => k !== null),
  )];

  const abilityKeys = abilities
    .map(ab => typeof ab.key === 'string' ? ab.key : null)
    .filter((k): k is string => k !== null);
  return { row, equipment, storage, equippedWeapons, equippedArmor, abilities, modifiers, allItemKeys, abilityKeys };
}

type SheetInputs = ReturnType<typeof collectSheetInputs>;

export function sheetTranslationKeys(
  { row, allItemKeys, abilityKeys }: SheetInputs,
  cls: ClassCatalogRow | null,
  abilityTables: AbilityTable[],
) {
  const transKeySet = new Set<string>();
  const textFields = [
    cls?.nameKey, cls?.descriptionKey, row.origin, row.bodyDescription,
    row.trait1, row.trait2, row.habit, row.tale,
  ];
  for (const key of textFields) {
    if (key) {
      transKeySet.add(key);
    }
  }
  for (const key of [...allItemKeys, ...abilityKeys]) {
    transKeySet.add(key);
    transKeySet.add(`${key}.description`);
  }
  for (const row of abilityTables.flatMap(table => table.rows)) {
    transKeySet.add(row.textKey);
    if (row.itemKey) {
      transKeySet.add(row.itemKey);
    }
  }
  return [...transKeySet];
}

interface LoadedSheetCatalog extends GearCatalog {
  cls: ClassCatalogRow | null;
  abilityTables: AbilityTable[];
  abilityModifiers: ClassAbilityModifierRow[];
}

function classDetails(cls: ClassCatalogRow | null, locale: string, translations: TranslationMap) {
  const language = cls?.languages.length === 1 ? cls.languages[0] : null;
  return {
    className: translate(translations, cls?.nameKey) ?? cls?.name ?? null,
    classDescription: translate(translations, cls?.descriptionKey) ?? cls?.appendix ?? null,
    classAttribution: cls ? classAttribution(cls, locale) : null,
    classAuthoredLanguage: language !== locale ? language : null,
    classContentRemoved: Boolean(cls?.contentRemovedAt),
    classReportable: cls ? isReportable(cls) : false,
    classCustom: cls?.source === 'user',
  };
}

export function assembleSheet(input: SheetInputs, locale: string, catalog: LoadedSheetCatalog) {
  const { row, abilities, modifiers } = input;
  const { cls, abilityTables, abilityModifiers, translations } = catalog;
  const gearCatalog = indexGear(catalog);
  const gear = resolveGear(input, gearCatalog);
  const resolvedAbilities = resolveAbilities(abilities, translations, abilityTables);
  const { encumbrance, maxEncumbrance } = calculateEncumbrance(gear, row.strength);

  // Modifier sources still need stored flags such as suppressPetBuff, absent on the displayed items.
  const { computedModifiers, authoredLabels, missingKeys } = resolveComputedModifiers({
    stored: input, catalog: gearCatalog, abilityModifiers, locale, encumbrance, maxEncumbrance,
  });

  const allMods = [...modifiers, ...computedModifiers];
  const drToDodge = calculateDR(row.agility, allMods, 'agility', ['defence']);
  const drToMelee = calculateDR(row.strength, allMods, 'strength', ['melee']);
  const drToRanged = calculateDR(row.presence, allMods, 'presence', ['ranged']);

  const describe = (key: string | null) => translate(translations, key) ?? key ?? null;
  const sheet = {
    id: row.id,
    name: row.name,
    classId: row.classId,
    ...classDetails(cls, locale, translations),
    origin: describe(row.origin),
    strength: row.strength,
    agility: row.agility,
    presence: row.presence,
    toughness: row.toughness,
    maxHp: row.maxHp,
    currentHp: row.currentHp,
    omens: row.omens ?? 0,
    maxOmens: row.maxOmens ?? 0,
    silver: row.silver ?? 0,
    habit: describe(row.habit),
    tale: describe(row.tale),
    bodyDescription: describe(row.bodyDescription),
    trait1: describe(row.trait1),
    trait2: describe(row.trait2),
    notes: row.notes ?? '',
    miseryCount: row.miseryCount ?? 0,
    abilities: resolvedAbilities,
    ...gear,
    modifiers,
    computedModifiers,
    encumbrance,
    maxEncumbrance,
    drToDodge,
    drToMelee,
    drToRanged,
    partyId: row.partyId ?? null,
    joinedAt: row.joinedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
  return { sheet, authoredLabels, missingKeys };
}

export function localizeSheet(
  prepared: ReturnType<typeof assembleSheet>,
  translations: TranslationMap,
  extraLabels: TranslationRow[],
): DraftPreview {
  const { sheet, authoredLabels } = prepared;
  const computedModifiers = localizeModifiers(sheet.computedModifiers, authoredLabels, translations, extraLabels);
  return { ...sheet, computedModifiers };
}
