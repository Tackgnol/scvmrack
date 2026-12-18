/**
 * The ability stat and roll-context lists the API schemas accept. Free of
 * imports and functions so a schema may depend on it (ADR 0002); re-exported
 * by `ability-modifiers.ts` for existing callers.
 */

export const ABILITY_STATS = [
  'strength',
  'agility',
  'presence',
  'toughness',
] as const;

export type AbilityStat = (typeof ABILITY_STATS)[number];

/** Roll contexts a modifier's `exclude` list can name. */
export const MODIFIER_CONTEXTS = [
  'melee',
  'ranged',
  'defence',
  'cast',
  'ability',
  'test',
  'heal',
  'buff',
  'item',
] as const;
