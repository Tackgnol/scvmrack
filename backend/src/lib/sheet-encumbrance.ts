import { statToModifier } from './ability-modifiers.js';
import type { CharacterSheet } from '../schemas/character.js';

// Count after catalog resolution so ammo types and tags match the inventory UI.
const AMMO_ITEM_KEYS = new Set(['equipment.arrows', 'equipment.bolts']);

function resolvedTags(item: Record<string, unknown>): string[] {
  return Array.isArray(item.tags) ? (item.tags as string[]) : [];
}

function resolvedKey(item: Record<string, unknown>): string {
  return typeof item.key === 'string' ? item.key : '';
}

function isCarriedResolvedItem(item: Record<string, unknown> | null): boolean {
  if (!item) {
    return false;
  }
  const name = typeof item.name === 'string' ? item.name : '';
  return Boolean(resolvedKey(item) || name);
}

function isAmmoResolvedItem(item: Record<string, unknown>): boolean {
  const tags = resolvedTags(item);
  const key = resolvedKey(item);
  // A weapon's ammoType names what it fires, not what it is.
  const isAmmoTyped = Boolean(item.ammoType) && !tags.includes('weapon');
  return tags.includes('ammo') || isAmmoTyped || AMMO_ITEM_KEYS.has(key);
}

function isEncumbranceExemptResolvedItem(item: Record<string, unknown>): boolean {
  const tags = resolvedTags(item);
  const key = resolvedKey(item);
  return (
    isAmmoResolvedItem(item) ||
    tags.includes('carry') ||
    tags.includes('pet') ||
    key.startsWith('pet.') ||
    key.startsWith('pets.')
  );
}

type CarriedGear = Pick<CharacterSheet, 'equipment' | 'equippedWeapons' | 'equippedArmor'>;

export function calculateEncumbrance(
  { equipment, equippedWeapons, equippedArmor }: CarriedGear,
  strength: number,
) {
  let count = 0;

  for (const item of equipment) {
    if (isCarriedResolvedItem(item) && !isEncumbranceExemptResolvedItem(item)) {
      count++;
    }
  }

  for (const weapon of equippedWeapons) {
    if (isCarriedResolvedItem(weapon)) {
      count++;
    }
  }

  if (isCarriedResolvedItem(equippedArmor)) {
    count++;
  }
  return { encumbrance: count, maxEncumbrance: Math.max(0, 8 + statToModifier(strength)) };
}
