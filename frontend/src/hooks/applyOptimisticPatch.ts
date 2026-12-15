import {CharacterResponse, OptimisticPatch} from "@/hooks/models.ts";

function isValidIndex(index: number, length: number): boolean {
    return index >= 0 && index < length;
}

function isRealItem<T extends { name?: string | null; key?: string | null }>(
    item: T | null | undefined
): item is T {
    return Boolean(item && (item.name || item.key));
}

function moveToStorage(
    character: CharacterResponse,
    equipmentIndex: number
): CharacterResponse {
    const equipment = [...(character.equipment ?? [])];
    if (!isValidIndex(equipmentIndex, equipment.length)) {
        return character;
    }

    const storage = [...(character.storage ?? [])];
    const [item] = equipment.splice(equipmentIndex, 1);
    storage.push(item);
    return {...character, equipment, storage};
}

function moveToEquipment(
    character: CharacterResponse,
    storageIndex: number,
    equipmentPosition?: number
): CharacterResponse {
    const storage = [...(character.storage ?? [])];
    if (!isValidIndex(storageIndex, storage.length)) {
        return character;
    }

    const equipment = [...(character.equipment ?? [])];
    const [item] = storage.splice(storageIndex, 1);
    if (
        equipmentPosition !== undefined &&
        isValidIndex(equipmentPosition, equipment.length)
    ) {
        equipment.splice(equipmentPosition, 0, item);
    } else {
        equipment.push(item);
    }

    return {...character, equipment, storage};
}

function swapEquipmentStorage(
    character: CharacterResponse,
    equipmentIndex: number,
    storageIndex: number
): CharacterResponse {
    const equipment = [...(character.equipment ?? [])];
    const storage = [...(character.storage ?? [])];
    if (
        !isValidIndex(equipmentIndex, equipment.length) ||
        !isValidIndex(storageIndex, storage.length)
    ) {
        return character;
    }

    const equipmentItem = equipment[equipmentIndex];
    equipment[equipmentIndex] = storage[storageIndex];
    storage[storageIndex] = equipmentItem;
    return {...character, equipment, storage};
}

function toggleScrollUse(
    character: CharacterResponse,
    equipmentIndex: number,
    useIndex: number
): CharacterResponse {
    const equipment = [...(character.equipment ?? [])];
    const item = equipment[equipmentIndex];
    if (!item) {
        return character;
    }

    // Initialize uses array if not present (default 4 uses for scrolls)
    const maxUses = 4;
    const newUses = [...(item.uses ?? Array(maxUses).fill(false))];
    if (isValidIndex(useIndex, newUses.length)) {
        newUses[useIndex] = !newUses[useIndex];
    }

    equipment[equipmentIndex] = {...item, uses: newUses};
    return {...character, equipment};
}

function consumeAmmo(
    character: CharacterResponse,
    equipmentIndex: number
): CharacterResponse {
    const equipment = [...(character.equipment ?? [])];
    const item = equipment[equipmentIndex];
    if (!item) {
        return character;
    }

    const remaining = item.amount ?? 1;
    if (remaining > 1) {
        equipment[equipmentIndex] = {...item, amount: remaining - 1};
    } else {
        equipment.splice(equipmentIndex, 1);
    }

    return {...character, equipment};
}

function equipWeapon(
    character: CharacterResponse,
    equipmentIndex: number,
    slotIndex: number
): CharacterResponse {
    if (slotIndex < 0) {
        return character;
    }

    const equipment = [...(character.equipment ?? [])];
    const newItem = equipment[equipmentIndex];
    if (!newItem) {
        return character;
    }

    const weapons = [...(character.equippedWeapons ?? [])];
    equipment.splice(equipmentIndex, 1);

    const oldItem = weapons[slotIndex];
    if (isRealItem(oldItem)) {
        equipment.push(oldItem);
    }

    weapons[slotIndex] = newItem;
    return {...character, equipment, equippedWeapons: weapons};
}

function unequipWeapon(
    character: CharacterResponse,
    slotIndex: number
): CharacterResponse {
    const weapons = [...(character.equippedWeapons ?? [])];
    const item = weapons[slotIndex];
    if (!isRealItem(item)) {
        return character;
    }

    weapons.splice(slotIndex, 1);
    return {
        ...character,
        // Filter ensures no {} or nulls ever persist in the weapon list
        equippedWeapons: weapons.filter(isRealItem),
        equipment: [...(character.equipment ?? []), item]
    };
}

function equipArmor(
    character: CharacterResponse,
    equipmentIndex: number
): CharacterResponse {
    const equipment = [...(character.equipment ?? [])];
    const newItem = equipment[equipmentIndex];
    if (!newItem) {
        return character;
    }

    equipment.splice(equipmentIndex, 1);

    const oldArmor = character.equippedArmor;
    const nextEquipment = isRealItem(oldArmor)
        ? [...equipment, oldArmor]
        : equipment;

    return {...character, equipment: nextEquipment, equippedArmor: newItem};
}

function unequipArmor(character: CharacterResponse): CharacterResponse {
    const item = character.equippedArmor;
    if (!isRealItem(item)) {
        return character;
    }

    return {
        ...character,
        equippedArmor: null,
        equipment: [...(character.equipment ?? []), item]
    };
}

export function applyOptimisticPatch(
    character: CharacterResponse,
    patch: OptimisticPatch
): CharacterResponse {
    switch (patch.kind) {
        case 'simple':
            return {
                ...character,
                [patch.field]: patch.value
            };

        case 'armor':
            if (!character.equippedArmor) {
                return character;
            }
            return {
                ...character,
                equippedArmor: {
                    ...character.equippedArmor,
                    [patch.field]: patch.value
                }
            };

        case 'weapon': {
            const next = [...(character.equippedWeapons ?? [])];
            if (!isValidIndex(patch.index, next.length) || !next[patch.index]) {
                return character;
            }

            next[patch.index] = {
                ...next[patch.index],
                [patch.field]: patch.value
            };

            return {...character, equippedWeapons: next};
        }

        case 'equipment-item': {
            const next = [...(character.equipment ?? [])];
            if (!isValidIndex(patch.index, next.length)) {
                return character;
            }
            next[patch.index] = patch.item;
            return {...character, equipment: next};
        }

        case 'equipment-add': {
            return {
                ...character,
                equipment: [...(character.equipment ?? []), patch.item]
            };
        }

        case 'equipment-remove': {
            const next = [...(character.equipment ?? [])];
            if (!isValidIndex(patch.index, next.length)) {
                return character;
            }
            next.splice(patch.index, 1);
            return {...character, equipment: next};
        }

        case 'equipment-move': {
            const next = [...(character.equipment ?? [])];
            if (!isValidIndex(patch.from, next.length) || patch.to < 0 || patch.to > next.length) {
                return character;
            }
            const [item] = next.splice(patch.from, 1);
            next.splice(patch.to, 0, item);
            return {...character, equipment: next};
        }

        case 'abilities':
            return {
                ...character,
                abilities: patch.abilities.map(a => ({...a}))
            };

        case 'storage-item': {
            const next = [...(character.storage ?? [])];
            if (!isValidIndex(patch.index, next.length)) {
                return character;
            }
            next[patch.index] = patch.item;
            return {...character, storage: next};
        }

        case 'storage-add': {
            return {
                ...character,
                storage: [...(character.storage ?? []), patch.item]
            };
        }

        case 'storage-remove': {
            const next = [...(character.storage ?? [])];
            if (!isValidIndex(patch.index, next.length)) {
                return character;
            }
            next.splice(patch.index, 1);
            return {...character, storage: next};
        }

        case 'move-to-storage':
            return moveToStorage(character, patch.equipmentIndex);

        case 'move-to-equipment':
            return moveToEquipment(character, patch.storageIndex, patch.equipmentPosition);

        case 'swap-equipment-storage':
            return swapEquipmentStorage(character, patch.equipmentIndex, patch.storageIndex);

        case 'toggle-scroll-use':
            return toggleScrollUse(character, patch.equipmentIndex, patch.useIndex);

        case 'equip-weapon':
            return equipWeapon(character, patch.equipmentIndex, patch.slotIndex);

        case 'unequip-weapon':
            return unequipWeapon(character, patch.slotIndex);

        case 'equip-armor':
            return equipArmor(character, patch.equipmentIndex);

        case 'unequip-armor':
            return unequipArmor(character);

        case 'modifier-add': {
            return {
                ...character,
                modifiers: [...(character.modifiers ?? []), patch.modifier]
            };
        }

        case 'modifier-remove': {
            const next = (character.modifiers ?? []).filter(m => m.id !== patch.modifierId);
            return {...character, modifiers: next};
        }

        case 'modifier-update': {
            const next = (character.modifiers ?? []).map(m =>
                m.id === patch.modifierId ? {...m, ...patch.modifier} : m
            );
            return {...character, modifiers: next};
        }

        case 'ammo-use':
            return consumeAmmo(character, patch.equipmentIndex);
    }
}
