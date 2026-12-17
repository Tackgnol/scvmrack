/**
 * The value lists and editing limits the Custom Class draft schema accepts.
 * Kept free of imports and functions on purpose: `schemas/custom-class.ts` may
 * depend on a dependency-free value module, but not on a mixed one (ADR 0002).
 * Re-exported by `class-draft.ts` so existing callers are unaffected.
 */

export const LIMIT_LIST = 20;
export const LIMIT_TEXT = 1500;
export const LIMIT_NAME = 100;

/** Dice an ability's reference table can use; the table has one row per face. */
export const TABLE_DICE = [2, 3, 4, 6, 8, 10, 12] as const;
export type TableDie = (typeof TABLE_DICE)[number];
/** Dice a weapon, gear effect or hit points can roll. */
export const DIE_FACES = [2, 4, 6, 8, 10, 12] as const;
/** Dice a stat can roll. */
export const STAT_DIE_FACES = [4, 6, 8, 10, 12] as const;
/** Dice the omen roll can use. */
export const OMEN_DICE = [2, 4, 6] as const;
/** Dice a starting weapon roll can use. */
export const WEAPON_DICE = [4, 6, 8, 10] as const;
/** Dice a starting armor roll can use. */
export const ARMOR_DICE = [2, 3, 4] as const;
/** Dice the starting silver roll can use. */
export const SILVER_DICE = [4, 6] as const;
/** Dice a pet's action can roll. */
export const PET_ACTION_DICE = [2, 4, 6, 8, 10] as const;
/** Armor tiers: light, medium, heavy. */
export const ARMOR_TIERS = [1, 2, 3] as const;

export const CLASS_ITEM_TYPES = ['weapon', 'armor', 'gear', 'pet'] as const;
export type ClassItemType = (typeof CLASS_ITEM_TYPES)[number];
export const WEAPON_REACHES = ['melee', 'ranged'] as const;
export const WEAPON_AMMO = ['none', 'counted', 'endless'] as const;
export const GEAR_KINDS = ['consumable', 'wearable', 'carried'] as const;
export const GEAR_EFFECTS = ['text', 'damage', 'die'] as const;
export const PET_ACTIONS = ['attack', 'buff'] as const;
