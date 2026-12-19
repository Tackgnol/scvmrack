import type { CharacterSheet } from '../schemas/character.js';
import type {
  ArmorCatalogRow as ArmorCatalog, EquipCatalogRow as EquipCatalog,
  PetCatalogRow as PetCatalog, WeaponCatalogRow as WeaponCatalog,
} from './sheet-catalog.js';
import { itemKey, translate, type Item, type TranslationMap } from './sheet-values.js';

type SheetItem = CharacterSheet['equipment'][number];
type SheetWeapon = CharacterSheet['equippedWeapons'][number];
type SheetArmor = NonNullable<CharacterSheet['equippedArmor']>;

export interface StoredGear {
  equipment: Item[];
  storage: Item[];
  equippedWeapons: Item[];
  equippedArmor: Item | null;
}

export interface GearCatalog {
  weapons: WeaponCatalog[];
  armors: ArmorCatalog[];
  equips: EquipCatalog[];
  pets: PetCatalog[];
  translations: TranslationMap;
}

export function indexGear({ weapons, armors, equips, pets, translations }: GearCatalog) {
  return {
    weaponMap: new Map(weapons.map(w => [w.key, w])),
    armorMap: new Map(armors.map(a => [a.key, a])),
    equipMap: new Map(equips.map(e => [e.key, e])),
    petMap: new Map(pets.map(p => [p.key, p])),
    translations,
  };
}

export type IndexedGear = ReturnType<typeof indexGear>;

export function resolveGear(stored: StoredGear, catalog: IndexedGear) {
  const { weaponMap, armorMap, translations } = catalog;
  const resolveItem = (item: Item) => resolveInventoryItem(item, catalog);
  return {
    equipment: stored.equipment.map(resolveItem),
    storage: stored.storage.map(resolveItem),
    equippedWeapons: stored.equippedWeapons.map(item => resolveEquippedWeapon(item, weaponMap, translations)),
    // The response preserves an empty armor slot for both SQL null and JSON null.
    equippedArmor: resolveEquippedArmor(stored.equippedArmor ?? {}, armorMap, translations),
  };
}

function safeInt(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return Math.floor(val);
  }
  if (typeof val === 'string' && /^\d+$/.test(val)) {
    return parseInt(val, 10);
  }
  return null;
}

/**
 * Merge two arrays, deduplicate, and sort alphabetically.
 * Mirrors PostgreSQL's jsonb_agg(DISTINCT x) which produces sorted output.
 */
function mergeUniqueStrings(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])].sort();
}

function mergeUniqueInts(a: number[], b: number[]): number[] {
  return [...new Set([...a, ...b])].sort((x, y) => x - y);
}

function safeIntArray(val: unknown): number[] {
  if (!Array.isArray(val)) {
    return [];
  }
  return val.filter((d): d is number => typeof d === 'number' && Number.isInteger(d));
}

function storedTags(item: Item): string[] {
  return Array.isArray(item.tags) ? (item.tags as string[]) : [];
}

/** Translated name/description plus the stored identity fields every sheet item carries. */
function baseItemFields(
  item: Item,
  key: string | null,
  translations: TranslationMap,
  resolvedValue: number | null,
) {
  const name =
    (key ? translate(translations, key) : null) ??
    (typeof item.name === 'string' ? item.name : null) ??
    key;

  const description =
    (key ? translate(translations, `${key}.description`) : null) ??
    (typeof item.description === 'string' ? item.description : null) ??
    '';

  return {
    ...(key !== null && { key }),
    ...(name !== null && { name }),
    description,
    ...(typeof item.comments === 'string' && { comments: item.comments }),
    ...(typeof item.source === 'string' && { source: item.source }),
    ...(typeof item.category === 'string' && { category: item.category }),
    ...(resolvedValue !== null && { value: resolvedValue }),
  };
}

/** Current tier falls back to the stored max tier, then the catalog's. */
function armorTiers(item: Item, armor: ArmorCatalog | null): { maxTier: number; currentTier: number } {
  const catalogMaxTier = armor?.maxTier ?? 0;
  const storedMaxTier = safeInt(item.maxTier);
  return {
    maxTier: storedMaxTier ?? catalogMaxTier,
    currentTier: safeInt(item.currentTier) ?? storedMaxTier ?? catalogMaxTier,
  };
}

function resolveInventoryItem(item: Item, catalog: IndexedGear): SheetItem {
  const { weaponMap, armorMap, equipMap, petMap, translations } = catalog;
  const key = itemKey(item);
  const weapon = key ? weaponMap.get(key) ?? null : null;
  const armor  = key ? armorMap.get(key)  ?? null : null;
  const equip  = key ? equipMap.get(key)  ?? null : null;
  const pet    = key ? petMap.get(key)    ?? null : null;

  // Value: stored numeric preferred; catalog fallback (pets excluded per SQL)
  const catalogValue = weapon?.value ?? armor?.value ?? equip?.value ?? null;
  const resolvedValue = safeInt(item.value) ?? catalogValue;

  // Tags: union of stored + all catalog tables (SQL UNION ALL + DISTINCT + sorted)
  const tags = storedTags(item);
  const resolvedTags = mergeUniqueStrings(tags, [
    ...(weapon?.tags ?? []),
    ...(armor?.tags ?? []),
    ...(equip?.tags ?? []),
    ...(pet?.tags ?? []),
  ]);

  // Dice: stored + weapon + armor + pet.action_die (SQL UNION ALL + DISTINCT + sorted; no equip.dice)
  const storedDice = safeIntArray(item.dice);
  const resolvedDice = mergeUniqueInts(storedDice, [
    ...(weapon?.dice ?? []),
    ...(armor?.dice ?? []),
    ...(pet?.actionDie ?? []),
  ]);

  // Uses: passthrough (hydration happens at write time)
  const uses = Array.isArray(item.uses) ? item.uses : [];

  // ammoType: catalog preferred, then stored
  const ammoType =
    weapon?.ammoType ??
    equip?.ammoType ??
    (typeof item.ammoType === 'string' ? item.ammoType : null);

  // amount: only emitted when item has ammo_type AND a stored integer amount
  const storedAmount = safeInt(item.amount);
  const amount = ammoType !== null && storedAmount !== null ? storedAmount : null;

  // useCountRule: passthrough if it's an object
  const useCountRule =
    typeof item.useCountRule === 'object' &&
    item.useCountRule !== null &&
    !Array.isArray(item.useCountRule)
      ? item.useCountRule
      : null;

  // modifiers: passthrough
  const modifiers = Array.isArray(item.modifiers) ? item.modifiers : [];

  // Armor tier: added when catalog match OR stored tags include 'armor'
  const isArmorItem = armor !== null || tags.includes('armor');

  return {
    ...baseItemFields(item, key, translations, resolvedValue),
    tags: resolvedTags,
    dice: resolvedDice,
    uses,
    ...(ammoType !== null && { ammoType }),
    ...(amount !== null && { amount }),
    ...(useCountRule !== null && { useCountRule }),
    modifiers,
    ...(isArmorItem && armorTiers(item, armor)),
  };
}

function resolveEquippedWeapon(
  item: Item,
  weaponMap: Map<string, WeaponCatalog>,
  translations: TranslationMap,
): SheetWeapon {
  const key = itemKey(item);
  const weapon = key ? weaponMap.get(key) ?? null : null;

  const resolvedTags = mergeUniqueStrings(storedTags(item), weapon?.tags ?? []);

  const storedDice = safeIntArray(item.dice);
  const resolvedDice = mergeUniqueInts(storedDice, weapon?.dice ?? []);

  const resolvedValue = safeInt(item.value) ?? weapon?.value ?? null;

  const ammoType =
    weapon?.ammoType ??
    (typeof item.ammoType === 'string' ? item.ammoType : null);

  const modifiers = Array.isArray(item.modifiers) ? item.modifiers : [];

  return {
    ...baseItemFields(item, key, translations, resolvedValue),
    dice: resolvedDice,
    tags: resolvedTags,
    ...(ammoType !== null && { ammoType }),
    modifiers,
  };
}

function resolveEquippedArmor(
  item: Item,
  armorMap: Map<string, ArmorCatalog>,
  translations: TranslationMap,
): SheetArmor {
  const key = itemKey(item);
  const armor = key ? armorMap.get(key) ?? null : null;

  const resolvedTags = mergeUniqueStrings(storedTags(item), armor?.tags ?? []);

  const storedDice = safeIntArray(item.dice);
  const resolvedDice = mergeUniqueInts(storedDice, armor?.dice ?? []);

  const resolvedValue = safeInt(item.value) ?? armor?.value ?? null;

  const modifiers = Array.isArray(item.modifiers) ? item.modifiers : [];

  return {
    ...baseItemFields(item, key, translations, resolvedValue),
    dice: resolvedDice,
    ...armorTiers(item, armor),
    tags: resolvedTags,
    modifiers,
  };
}
