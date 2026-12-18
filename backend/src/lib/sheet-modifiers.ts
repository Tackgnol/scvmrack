import type { CharacterSheet } from '../schemas/character.js';
import { statToModifier } from './ability-modifiers.js';
import { isCustomClassKey } from './class-model.js';
import type { ArmorCatalogRow as ArmorCatalog, ClassAbilityModifierRow, PetCatalogRow as PetCatalog, TranslationRow } from './sheet-catalog.js';
import type { IndexedGear, StoredGear } from './sheet-equipment.js';
import { itemKey, translate, type Item, type TranslationMap } from './sheet-values.js';

type Statistic = NonNullable<CharacterSheet['computedModifiers'][number]['statistic']>;

interface ComputedModifier {
  value: number;
  source: string;
  statistic: Statistic;
  exclude?: string[];
  origin: 'armor' | 'weapon' | 'pet' | 'system';
  originKey: string;
  originName: string;
}

interface ModifierInputs {
  stored: Omit<StoredGear, 'storage'>;
  catalog: IndexedGear;
  abilityModifiers: ClassAbilityModifierRow[];
  locale: string;
  encumbrance: number;
  maxEncumbrance: number;
}

export function resolveComputedModifiers({
  stored: { equippedArmor, equippedWeapons, equipment },
  catalog: { weaponMap, armorMap, petMap, translations },
  abilityModifiers, locale, encumbrance, maxEncumbrance,
}: ModifierInputs) {
  const armor = resolveArmorMods(equippedArmor, armorMap, translations);
  const weapons = equippedWeapons.flatMap(
    (item) => resolveItemMods(item, itemKey(item), 'weapon', weaponMap, translations),
  );
  const pets = resolvePetBuffs(equipment, petMap, translations);
  const classAbilities = resolveClassAbilityMods(abilityModifiers, translations);
  const burden = resolveEncumbranceMods(encumbrance, maxEncumbrance, locale);
  const computedModifiers = [...armor, ...weapons, ...pets, ...classAbilities.modifiers, ...burden];
  return {
    computedModifiers,
    authoredLabels: classAbilities.authoredLabels,
    missingKeys: missingModifierKeys(computedModifiers, translations),
  };
}

export function localizeModifiers(
  modifiers: ComputedModifier[],
  authoredLabels: ReadonlySet<ComputedModifier>,
  translations: TranslationMap,
  extraLabels: TranslationRow[],
) {
  const labels = new Map(translations);
  for (const { key, value } of extraLabels) {
    labels.set(key, value);
  }
  return modifiers.map((modifier) => {
    if (!modifier.source || authoredLabels.has(modifier)) {
      return modifier;
    }
    const source = translate(labels, modifierSourceTranslationKey(modifier.source));
    if (!source) {
      return modifier;
    }
    const originName = modifier.originName === modifier.source ? source : modifier.originName;
    return { ...modifier, source, originName };
  });
}

export function calculateDR(
  ability: number,
  allModifiers: Array<{ statistic?: string; exclude?: string[]; value?: number }>,
  statistic: string,
  excludedContexts: string[],
): number {
  const sum = allModifiers
    .filter(m => {
      if (m.statistic !== statistic) {
        return false;
      }
      const excl = m.exclude;
      // Include modifier only when none of its exclude entries appear in excludedContexts
      return !(Array.isArray(excl) && excl.some(ctx => excludedContexts.includes(ctx)));
    })
    .reduce((acc, m) => acc + (typeof m.value === 'number' ? m.value : 0), 0);

  return 12 - statToModifier(ability) - sum;
}

/**
 * The statistic a stored or catalog modifier names, typed as the response schema states it.
 * Known gap: a modifier stored without one hydrates as '', which the schema's enum does not list;
 * the serializer sends it unchanged. Remove once the schema or the stored data agree.
 */
function modifierStatistic(statistic: unknown): Statistic {
  return (typeof statistic === 'string' ? statistic : '') as Statistic;
}

// Computed-modifier effect sources are inline English in the catalog
// (`modifiers` JSONB / class_ability_modifiers.source). They're translated via a
// `modifier.source.<slug>` key; this slug MUST match the one used to generate the
// translation rows (see init/05-seed/011_modifier_source_translations.sql).
function modifierSourceSlug(source: string): string {
  return source
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function modifierSourceTranslationKey(source: string): string {
  return `modifier.source.${modifierSourceSlug(source)}`;
}

function buildMod(
  value: unknown,
  origin: ComputedModifier['origin'],
  originKey: string,
  originName: string,
): ComputedModifier | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const mod = value as Record<string, unknown>;
  const exclude = Array.isArray(mod.exclude) ? (mod.exclude as string[]) : undefined;
  return {
    value: typeof mod.value === 'number' ? mod.value : 0,
    source: typeof mod.source === 'string' ? mod.source : '',
    statistic: modifierStatistic(mod.statistic),
    ...(exclude !== undefined && { exclude }),
    origin,
    originKey,
    originName,
  };
}

function resolveItemMods(
  item: Item,
  key: string | null,
  origin: 'armor' | 'weapon',
  catalog: ReadonlyMap<string, { modifiers: unknown }>,
  translations: TranslationMap,
): ComputedModifier[] {
  const entry = key ? catalog.get(key) : undefined;
  const mods = entry ? entry.modifiers : item.modifiers;
  if (!Array.isArray(mods)) {
    return [];
  }

  let originKey = key ?? `custom.${origin}`;
  let originName = typeof item.name === 'string' ? item.name : key ?? `Custom ${origin}`;
  if (key && entry) {
    originKey = `${origin}.${key}`;
    originName = translate(translations, key) ?? key;
  }

  const result: ComputedModifier[] = [];
  for (const mod of mods) {
    const built = buildMod(mod, origin, originKey, originName);
    if (built) {
      result.push(built);
    }
  }
  return result;
}

function resolveArmorMods(
  armor: Item | null,
  catalog: Map<string, ArmorCatalog>,
  translations: TranslationMap,
): ComputedModifier[] {
  // Unlike weapons, armor without a key does not contribute stored modifiers.
  const key = armor && itemKey(armor);
  if (!armor || !key) {
    return [];
  }
  return resolveItemMods(armor, key, 'armor', catalog, translations);
}

function resolvePetBuffs(
  equipment: Item[],
  petMap: Map<string, PetCatalog>,
  translations: TranslationMap,
): ComputedModifier[] {
  const result: ComputedModifier[] = [];
  for (const item of equipment) {
    const key = typeof item.key === 'string' ? item.key : '';
    if (!(key.startsWith('pet.') || key.startsWith('pets.'))) {
      continue;
    }
    const suppressPetBuff = item.suppressPetBuff === true;
    if (suppressPetBuff) {
      continue;
    }

    const pet = petMap.get(key);
    if (!pet) {
      continue;
    }

    const buffs = Array.isArray(pet.buff) ? pet.buff : [];
    const petName = translate(translations, key) ?? key;
    for (const b of buffs) {
      const built = buildMod(b, 'pet', `pet.${key}`, petName);
      if (built) {
        result.push(built);
      }
    }
  }

  return result;
}

function resolveClassAbilityMods(
  rows: ClassAbilityModifierRow[],
  translations: TranslationMap,
) {
  const modifiers: ComputedModifier[] = [];
  // Keep the modifier objects themselves so only authored labels skip Book translation.
  const authoredLabels = new Set<ComputedModifier>();
  for (const row of rows) {
    const authored = isCustomClassKey(row.abilityKey);
    const label = authored ? (translate(translations, row.abilityKey) ?? row.source) : row.source;
    const modifier: ComputedModifier = {
      value: row.value,
      source: label,
      statistic: modifierStatistic(row.statistic),
      exclude: Array.isArray(row.exclude) ? (row.exclude as string[]) : [],
      origin: 'system',
      originKey: `class_ability.${row.abilityKey}`,
      originName: label,
    };
    modifiers.push(modifier);
    if (authored) {
      authoredLabels.add(modifier);
    }
  }

  return { modifiers, authoredLabels };
}

function resolveEncumbranceMods(
  encumbrance: number,
  maxEncumbrance: number,
  locale: string,
): ComputedModifier[] {
  const result: ComputedModifier[] = [];
  const encLabel = locale === 'pl' ? 'Obciążenie' : 'Encumbrance';

  if (encumbrance > maxEncumbrance) {
    result.push({
      value: -2,
      source: locale === 'pl'
        ? 'Przeciążenie: -2 do wszystkich testów Zręczności'
        : 'Over capacity: -2 Agility to all tests',
      statistic: 'agility',
      exclude: [],
      origin: 'system',
      originKey: 'system.encumbrance.over_capacity',
      originName: encLabel,
    });
  }

  if (encumbrance > maxEncumbrance * 2) {
    const doubleSource = locale === 'pl'
      ? 'Nie da się nieść więcej niż dwa razy tyle, ile wynosi twój udźwig'
      : 'It is impossible to carry more than twice your capacity';
    result.push({
      value: 0,
      source: doubleSource,
      statistic: 'strength',
      exclude: [],
      origin: 'system',
      originKey: 'system.encumbrance.double_capacity',
      originName: doubleSource,
    });
  }

  return result;
}

function missingModifierKeys(modifiers: ComputedModifier[], translations: TranslationMap) {
  const sourceKeys = [
    ...new Set(
      modifiers
        .map((m) => (m.source ? modifierSourceTranslationKey(m.source) : null))
        .filter((key): key is string => key !== null),
    ),
  ];
  return sourceKeys.filter((key) => !translations.has(key));
}
