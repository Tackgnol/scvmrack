import { statToModifier } from '@/utils/stats';

export interface CatalogUsesInput {
  itemType?: string;
  key?: string | null;
  tags?: string[];
  hp?: unknown;
  defaultAmount?: number | null;
  default_amount?: number | null;
}

const PRESENCE_SCALED_CONSUMABLES = new Set([
  'equipment.lantern-oil',
  'equipment.medicine-chest',
]);

/**
 * Mirrors backend `hydrateInventoryUses` so manually added catalog items
 * (such as Waterskin with 4 days of water) show their use pips immediately
 * before the debounced PATCH completes.
 */
export function resolveCatalogInitialUses(
  item: CatalogUsesInput,
  presence?: number,
): boolean[] {
  const tags = Array.isArray(item.tags) ? item.tags : [];
  const key = typeof item.key === 'string' ? item.key : '';
  const isPet = item.itemType === 'pet' || tags.includes('pet');

  if (isPet) {
    const petHp = Number(item.hp);
    if (Number.isFinite(petHp) && petHp > 0) {
      return Array.from({ length: Math.min(Math.floor(petHp), 50) }, () => true);
    }
    return [];
  }

  if (key.startsWith('scroll.')) {
    return [false, false, false, false];
  }

  const rawDefault = item.defaultAmount ?? item.default_amount;
  const baseUses = Number(rawDefault);
  if (tags.includes('consumable') && Number.isFinite(baseUses) && baseUses > 0) {
    const modifier = PRESENCE_SCALED_CONSUMABLES.has(key)
      ? statToModifier(presence)
      : 0;
    const count = Math.max(0, Math.floor(baseUses) + modifier);
    return Array.from({ length: count }, () => false);
  }

  return [];
}
