import { expect, test } from 'vitest';
import { CharacterResponse } from '../../../src/hooks/models.ts';
import { applyOptimisticPatch } from '../../../src/hooks/applyOptimisticPatch.ts';

const baseCharacter: CharacterResponse = {
  id: 'char-1',
  name: 'Test',
  equipment: [{ key: 'torch', name: 'Torch' }],
  storage: [{ key: 'gold', name: 'Gold' }],
  equippedWeapons: [{ key: 'dagger', name: 'Dagger' }, null as any],
  equippedArmor: { key: 'rags', name: 'Rags' },
  abilities: [],
  modifiers: [{ id: 'mod-1', name: 'Bonus' }]
} as any;

test('applyOptimisticPatch handles simple patches', () => {
  const result = applyOptimisticPatch(baseCharacter, { kind: 'simple', field: 'name', value: 'New Name' });
  expect(result.name).toBe('New Name');
});

test('applyOptimisticPatch handles armor field patches', () => {
  const result = applyOptimisticPatch(baseCharacter, { kind: 'armor', field: 'name', value: 'Studded' });
  expect(result.equippedArmor?.name).toBe('Studded');
  
  const noArmorChar = { ...baseCharacter, equippedArmor: null };
  expect(applyOptimisticPatch(noArmorChar, { kind: 'armor', field: 'name', value: 'X' })).toBe(noArmorChar);
});

test.each([null, {}, { description: '', dice: [], maxTier: 0, currentTier: 0 }])(
  'equipping armor into an empty projection (%j) does not create a carried item',
  (equippedArmor) => {
    const armor = { key: 'armor.leather', name: 'Leather Armor' };
    const rope = { key: 'equipment.rope', name: 'Rope' };
    const character: CharacterResponse = {
      ...baseCharacter, equippedArmor, equipment: [armor, rope],
    };
    const result = applyOptimisticPatch(character, { kind: 'equip-armor', equipmentIndex: 0 });
    expect(result.equippedArmor).toEqual(armor);
    expect(result.equipment).toEqual([rope]);
    expect(character.equipment).toEqual([armor, rope]);
  }
);

test('applyOptimisticPatch handles weapon field patches', () => {
  const result = applyOptimisticPatch(baseCharacter, { kind: 'weapon', index: 0, field: 'name', value: 'Silver Dagger' });
  expect(result.equippedWeapons![0]?.name).toBe('Silver Dagger');
  
  expect(applyOptimisticPatch(baseCharacter, { kind: 'weapon', index: 1, field: 'name', value: 'X' })).toBe(baseCharacter);
});

test('applyOptimisticPatch handles equipment management', () => {
  // item update
  const item = { key: 'rope', name: 'Rope' };
  const r1 = applyOptimisticPatch(baseCharacter, { kind: 'equipment-item', index: 0, item });
  expect(r1.equipment![0]).toEqual(item);

  // add
  const r2 = applyOptimisticPatch(baseCharacter, { kind: 'equipment-add', item });
  expect(r2.equipment).toHaveLength(2);
  expect(r2.equipment![1]).toEqual(item);

  // remove
  const r3 = applyOptimisticPatch(baseCharacter, { kind: 'equipment-remove', index: 0 });
  expect(r3.equipment).toHaveLength(0);

  // move
  const r4 = applyOptimisticPatch({ ...baseCharacter, equipment: [item, { key: 'a' }] as any }, { kind: 'equipment-move', from: 0, to: 1 });
  expect(r4.equipment![1]).toEqual(item);
});

test('applyOptimisticPatch ignores out-of-bounds equipment operations', () => {
  expect(
    applyOptimisticPatch(baseCharacter, {
      kind: 'equipment-item',
      index: 4,
      item: { key: 'rope', name: 'Rope' },
    })
  ).toBe(baseCharacter);

  expect(
    applyOptimisticPatch(baseCharacter, { kind: 'equipment-remove', index: -1 })
  ).toBe(baseCharacter);

  expect(
    applyOptimisticPatch(baseCharacter, { kind: 'equipment-move', from: 2, to: 0 })
  ).toBe(baseCharacter);
});

test('applyOptimisticPatch handles storage management', () => {
    const item = { key: 'gem', name: 'Gem' };
    const r1 = applyOptimisticPatch(baseCharacter, { kind: 'storage-item', index: 0, item });
    expect(r1.storage![0]).toEqual(item);

    const r2 = applyOptimisticPatch(baseCharacter, { kind: 'storage-add', item });
    expect(r2.storage).toHaveLength(2);

    const r3 = applyOptimisticPatch(baseCharacter, { kind: 'storage-remove', index: 0 });
    expect(r3.storage).toHaveLength(0);
});

test('applyOptimisticPatch ignores out-of-bounds storage operations', () => {
    expect(
        applyOptimisticPatch(baseCharacter, {
            kind: 'storage-item',
            index: 2,
            item: { key: 'gem', name: 'Gem' },
        })
    ).toBe(baseCharacter);

    expect(
        applyOptimisticPatch(baseCharacter, { kind: 'storage-remove', index: -1 })
    ).toBe(baseCharacter);
});

test('applyOptimisticPatch handles move between equipment and storage', () => {
    // to storage
    const r1 = applyOptimisticPatch(baseCharacter, { kind: 'move-to-storage', equipmentIndex: 0 });
    expect(r1.equipment).toHaveLength(0);
    expect(r1.storage).toHaveLength(2);
    expect(r1.storage![1].key).toBe('torch');

    // to equipment
    const r2 = applyOptimisticPatch(baseCharacter, { kind: 'move-to-equipment', storageIndex: 0, equipmentPosition: 0 });
    expect(r2.storage).toHaveLength(0);
    expect(r2.equipment).toHaveLength(2);
    expect(r2.equipment![0].key).toBe('gold');
    
    // swap
    const r3 = applyOptimisticPatch(baseCharacter, { kind: 'swap-equipment-storage', equipmentIndex: 0, storageIndex: 0 });
    expect(r3.equipment![0].key).toBe('gold');
    expect(r3.storage![0].key).toBe('torch');
});

test('applyOptimisticPatch appends moved storage items when equipmentPosition is invalid and ignores bad source indices', () => {
    const appended = applyOptimisticPatch(baseCharacter, {
        kind: 'move-to-equipment',
        storageIndex: 0,
        equipmentPosition: -1,
    });
    expect(appended.equipment![appended.equipment!.length - 1].key).toBe('gold');

    const result = applyOptimisticPatch(baseCharacter, {
        kind: 'move-to-equipment',
        storageIndex: 9,
        equipmentPosition: 0,
    });
    expect(result).toBe(baseCharacter);
});

test('applyOptimisticPatch handles weapon equip/unequip', () => {
    // equip
    const r1 = applyOptimisticPatch(baseCharacter, { kind: 'equip-weapon', equipmentIndex: 0, slotIndex: 1 });
    expect(r1.equipment).toHaveLength(0); // moved torch to weapons[1]
    expect(r1.equippedWeapons![1]?.key).toBe('torch');
    
    // unequip
    const r2 = applyOptimisticPatch(baseCharacter, { kind: 'unequip-weapon', slotIndex: 0 });
    expect(r2.equippedWeapons).toHaveLength(0); // removed dagger
    expect(r2.equipment).toHaveLength(2); // dagger added to equipment
    expect(r2.equipment![1].key).toBe('dagger');
});

test('applyOptimisticPatch ignores invalid weapon slot targets', () => {
    expect(
        applyOptimisticPatch(baseCharacter, {
            kind: 'equip-weapon',
            equipmentIndex: 0,
            slotIndex: -1,
        })
    ).toBe(baseCharacter);
});

test('applyOptimisticPatch handles armor equip/unequip', () => {
    // equip
    const r1 = applyOptimisticPatch(baseCharacter, { kind: 'equip-armor', equipmentIndex: 0 });
    expect(r1.equippedArmor?.key).toBe('torch');
    expect(r1.equipment![0].key).toBe('rags'); // old armor moved back

    // unequip
    const r2 = applyOptimisticPatch(baseCharacter, { kind: 'unequip-armor' });
    expect(r2.equippedArmor).toBeNull();
    expect(r2.equipment).toHaveLength(2);
    expect(r2.equipment![1].key).toBe('rags');
});

test('unequipping an empty armor slot adds nothing to inventory', () => {
    const emptySlot = { ...baseCharacter, equippedArmor: { description: '', uses: [], tags: [] } as any };
    expect(applyOptimisticPatch(emptySlot, { kind: 'unequip-armor' }).equipment).toEqual(baseCharacter.equipment);
});

test('applyOptimisticPatch handles modifiers', () => {
    const mod = { id: 'mod-2', name: 'New' };
    const r1 = applyOptimisticPatch(baseCharacter, { kind: 'modifier-add', modifier: mod as any });
    expect(r1.modifiers).toHaveLength(2);

    const r2 = applyOptimisticPatch(baseCharacter, { kind: 'modifier-update', modifierId: 'mod-1', modifier: { name: 'Updated' } as any });
    expect(r1.modifiers![0].name).toBe('Bonus');
    expect(r2.modifiers![0].name).toBe('Updated');

    const r3 = applyOptimisticPatch(baseCharacter, { kind: 'modifier-remove', modifierId: 'mod-1' });
    expect(r3.modifiers).toHaveLength(0);
});

test('applyOptimisticPatch handles ammo-use', () => {
    const charWithAmmo = {
        ...baseCharacter,
        equipment: [
            { key: 'equipment.arrows', name: 'Arrows', ammoType: 'Arrow', tags: ['ammo'], amount: 3 },
            { key: 'equipment.rope', name: 'Rope' },
        ]
    } as any;

    const r1 = applyOptimisticPatch(charWithAmmo, { kind: 'ammo-use', equipmentIndex: 0 });
    expect(r1.equipment).toHaveLength(2);
    expect(r1.equipment![0].amount).toBe(2);

    const r2 = applyOptimisticPatch(
        {
            ...charWithAmmo,
            equipment: [
                { key: 'equipment.arrows', name: 'Arrows', ammoType: 'Arrow', tags: ['ammo'], amount: 1 },
                { key: 'equipment.rope', name: 'Rope' },
            ],
        } as any,
        { kind: 'ammo-use', equipmentIndex: 0 }
    );

    expect(r2.equipment).toHaveLength(1);
    expect(r2.equipment![0].name).toBe('Rope');
});

test('applyOptimisticPatch handles ammo-use for duplicate single-arrow items', () => {
    const charWithAmmo = {
        ...baseCharacter,
        equipment: [
            { key: 'equipment.arrows', name: 'Arrows', ammoType: 'Arrow', tags: ['ammo'] },
            { key: 'equipment.rope', name: 'Rope' },
        ]
    } as any;

    const r1 = applyOptimisticPatch(charWithAmmo, { kind: 'ammo-use', equipmentIndex: 0 });
    expect(r1.equipment).toHaveLength(1);
    expect(r1.equipment![0].name).toBe('Rope');
});

test('applyOptimisticPatch handles scrolls', () => {
    const charWithScroll = {
        ...baseCharacter,
        equipment: [{ key: 'scroll', name: 'Scroll' }]
    } as any;
    
    const r1 = applyOptimisticPatch(charWithScroll, { kind: 'toggle-scroll-use', equipmentIndex: 0, useIndex: 1 });
    expect(r1.equipment![0].uses).toHaveLength(4);
    expect(r1.equipment![0].uses![1]).toBe(true);
    
    const r2 = applyOptimisticPatch(r1, { kind: 'toggle-scroll-use', equipmentIndex: 0, useIndex: 1 });
    expect(r2.equipment![0].uses![1]).toBe(false);
});

test('applyOptimisticPatch leaves original snapshots immutable across inventory, equip, scroll, and ammo patches', () => {
    const uses = [false, true, false, false];
    const snapshot = {
        id: 'char-1',
        name: 'Snapshot',
        equipment: [
            { key: 'weapons.axe', name: 'Axe' },
            { key: 'scroll.rot', name: 'Rot', uses },
            { key: 'equipment.arrows', name: 'Arrows', amount: 2 },
            { key: 'armor.chain', name: 'Chain' },
        ],
        storage: [
            { key: 'equipment.rope', name: 'Rope' },
            { key: 'equipment.lantern', name: 'Lantern' },
        ],
        equippedWeapons: [
            { key: 'weapons.dagger', name: 'Dagger' },
            { key: 'weapons.club', name: 'Club' },
        ],
        equippedArmor: { key: 'armor.leather', name: 'Leather' },
        abilities: [],
        modifiers: [],
    } as any as CharacterResponse;
    const before = structuredClone(snapshot);

    applyOptimisticPatch(snapshot, { kind: 'move-to-storage', equipmentIndex: 0 });
    applyOptimisticPatch(snapshot, { kind: 'move-to-equipment', storageIndex: 0, equipmentPosition: 1 });
    applyOptimisticPatch(snapshot, { kind: 'swap-equipment-storage', equipmentIndex: 1, storageIndex: 1 });
    applyOptimisticPatch(snapshot, { kind: 'toggle-scroll-use', equipmentIndex: 1, useIndex: 0 });
    applyOptimisticPatch(snapshot, { kind: 'ammo-use', equipmentIndex: 2 });
    applyOptimisticPatch(snapshot, { kind: 'equip-weapon', equipmentIndex: 0, slotIndex: 0 });
    applyOptimisticPatch(snapshot, { kind: 'unequip-weapon', slotIndex: 0 });
    applyOptimisticPatch(snapshot, { kind: 'equip-armor', equipmentIndex: 3 });
    applyOptimisticPatch(snapshot, { kind: 'unequip-armor' });

    expect(snapshot).toEqual(before);
    expect(uses).toEqual([false, true, false, false]);
});

test('applyOptimisticPatch returns the exact snapshot on no-op inventory, scroll, ammo, and equip operations', () => {
    const emptyProjection = {
        ...baseCharacter,
        equippedWeapons: [null, {}, { description: '', tags: [] }],
        equippedArmor: {},
    } as any as CharacterResponse;

    expect(applyOptimisticPatch(baseCharacter, { kind: 'move-to-storage', equipmentIndex: -1 })).toBe(baseCharacter);
    expect(applyOptimisticPatch(baseCharacter, { kind: 'move-to-storage', equipmentIndex: 5 })).toBe(baseCharacter);
    expect(applyOptimisticPatch(baseCharacter, { kind: 'swap-equipment-storage', equipmentIndex: 9, storageIndex: 0 })).toBe(baseCharacter);
    expect(applyOptimisticPatch(baseCharacter, { kind: 'swap-equipment-storage', equipmentIndex: 0, storageIndex: -1 })).toBe(baseCharacter);
    expect(applyOptimisticPatch(baseCharacter, { kind: 'toggle-scroll-use', equipmentIndex: 9, useIndex: 0 })).toBe(baseCharacter);
    expect(applyOptimisticPatch(baseCharacter, { kind: 'ammo-use', equipmentIndex: 9 })).toBe(baseCharacter);
    expect(applyOptimisticPatch(baseCharacter, { kind: 'equip-weapon', equipmentIndex: 9, slotIndex: 0 })).toBe(baseCharacter);
    expect(applyOptimisticPatch(baseCharacter, { kind: 'equip-armor', equipmentIndex: 9 })).toBe(baseCharacter);
    expect(applyOptimisticPatch(emptyProjection, { kind: 'unequip-weapon', slotIndex: 0 })).toBe(emptyProjection);
    expect(applyOptimisticPatch(emptyProjection, { kind: 'unequip-weapon', slotIndex: 1 })).toBe(emptyProjection);
    expect(applyOptimisticPatch(emptyProjection, { kind: 'unequip-weapon', slotIndex: 2 })).toBe(emptyProjection);
    expect(applyOptimisticPatch(emptyProjection, { kind: 'unequip-armor' })).toBe(emptyProjection);
});

test('applyOptimisticPatch preserves item ordering and compacts empty weapon slots on unequip', () => {
    const dagger = { key: 'weapons.dagger', name: 'Dagger' };
    const sword = { key: 'weapons.sword', name: 'Sword' };
    const mace = { key: 'weapons.mace', name: 'Mace' };
    const rope = { key: 'equipment.rope', name: 'Rope' };
    const lantern = { key: 'equipment.lantern', name: 'Lantern' };

    const character = {
        ...baseCharacter,
        equipment: [mace, rope],
        storage: [lantern],
        equippedWeapons: [dagger, null, {}, sword],
    } as any as CharacterResponse;

    // Equipping into an occupied slot returns the displaced weapon to the end of equipment.
    const replaced = applyOptimisticPatch(character, {
        kind: 'equip-weapon',
        equipmentIndex: 0,
        slotIndex: 0,
    });
    expect(replaced.equipment).toEqual([rope, dagger]);
    expect(replaced.equippedWeapons?.[0]).toEqual(mace);
    expect(replaced.equippedWeapons?.[3]).toEqual(sword);

    // Equipping into an empty placeholder slot does not push the placeholder into equipment.
    const intoPlaceholder = applyOptimisticPatch(character, {
        kind: 'equip-weapon',
        equipmentIndex: 0,
        slotIndex: 2,
    });
    expect(intoPlaceholder.equipment).toEqual([rope]);
    expect(intoPlaceholder.equippedWeapons?.[2]).toEqual(mace);

    // Unequipping compacts null and {} slots out of equippedWeapons and appends the weapon to equipment.
    const unequipped = applyOptimisticPatch(character, {
        kind: 'unequip-weapon',
        slotIndex: 0,
    });
    expect(unequipped.equippedWeapons).toEqual([sword]);
    expect(unequipped.equipment).toEqual([mace, rope, dagger]);

    // Moving from storage with omitted position or position === length appends after existing items.
    const appendedOmitted = applyOptimisticPatch(character, {
        kind: 'move-to-equipment',
        storageIndex: 0,
    });
    expect(appendedOmitted.equipment).toEqual([mace, rope, lantern]);
    const appendedAtLength = applyOptimisticPatch(character, {
        kind: 'move-to-equipment',
        storageIndex: 0,
        equipmentPosition: 2,
    });
    expect(appendedAtLength.equipment).toEqual([mace, rope, lantern]);
});
