import { type Character, type EquipmentItem, type Statistic } from '@/hooks/models';

export const STAT_KEYS: Statistic[] = ['strength', 'agility', 'presence', 'toughness'];

export function valueOrDash(value: string | number | null | undefined): string {
    if (value === null || value === undefined || value === '') {
        return '-';
    }
    return String(value);
}

export function modifier(value: number | null | undefined): string {
    if (value === null || value === undefined) {
        return '-';
    }
    return value > 0 ? `+${value}` : String(value);
}

export function itemName(item: EquipmentItem): string {
    const amount = item.amount && item.amount > 1 ? `${item.amount}x ` : '';
    return `${amount}${item.name ?? item.key ?? '-'}`;
}

function stableKeyPart(value: unknown): string {
    if (Array.isArray(value)) {
        return value.map(stableKeyPart).join(',');
    }

    if (value && typeof value === 'object') {
        return JSON.stringify(value) ?? '';
    }

    return String(value ?? '');
}

export function equipmentIdentityKey(item: EquipmentItem): string {
    if (item.key?.trim()) {
        return `key:${item.key.trim()}`;
    }

    return [
        item.name?.trim() || 'item',
        stableKeyPart(item.source),
        stableKeyPart(item.category),
        stableKeyPart(item.value),
        stableKeyPart(item.maxTier),
        stableKeyPart(item.ammoType),
        stableKeyPart(item.dice),
        stableKeyPart(item.modifiers),
    ].join('|');
}

export function usesIdentityKey(item: EquipmentItem): string {
    return [
        equipmentIdentityKey(item),
        stableKeyPart(item.description),
        stableKeyPart(item.comments),
        stableKeyPart(item.tags),
        stableKeyPart(item.uses),
    ].join('|');
}

export function getAbilityIdentityKey(
    ability: NonNullable<Character['abilities']>[number],
): string {
    return [
        ability.key?.trim() || ability.name?.trim() || 'ability',
        stableKeyPart(ability.description),
        stableKeyPart(ability.comment),
    ].join('|');
}

export function withOccurrenceKeys<T>(
    items: T[],
    getBaseKey: (item: T) => string,
): Array<{ item: T; key: string }> {
    const seen = new Map<string, number>();

    return items.map((item) => {
        const baseKey = getBaseKey(item);
        const occurrence = seen.get(baseKey) ?? 0;
        seen.set(baseKey, occurrence + 1);

        return {
            item,
            key: occurrence === 0 ? baseKey : `${baseKey}#${occurrence + 1}`,
        };
    });
}
