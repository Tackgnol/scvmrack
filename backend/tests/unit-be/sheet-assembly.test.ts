import assert from 'node:assert/strict';
import test from 'node:test';
import { assembleSheet, collectSheetInputs, localizeSheet, type CharacterRowLike } from '../../src/lib/sheet-assembly.js';
import type { ClassCatalogRow } from '../../src/lib/sheet-catalog.js';

const row: CharacterRowLike = {
  id: 'hero', classId: null, name: 'Ash', origin: null,
  strength: 10, agility: 10, presence: 10, toughness: 10,
  maxHp: 5, currentHp: 4, omens: null, maxOmens: null, silver: null,
  habit: null, tale: null, bodyDescription: null, trait1: null, trait2: null,
  abilities: [], equipment: [], equippedWeapons: [], equippedArmor: null, modifiers: [],
  createdAt: new Date(0), updatedAt: new Date(0),
};

const book: ClassCatalogRow = {
  id: 1, name: 'Stored name', nameKey: 'book.name', descriptionKey: 'book.description',
  appendix: null, languages: ['en', 'pl'], source: 'main_book', visibility: 'public',
  ownerName: null, creditWork: null, creditAuthor: null, contentRemovedAt: null, takenDownAt: null,
};
const pinned: ClassCatalogRow = {
  ...book, id: 7, nameKey: 'cc.7.name', descriptionKey: 'cc.7.description',
  source: 'user', ownerName: 'Ada', languages: ['en'],
};

test('only active gear contributes modifiers, in armor, weapon, pet, ability and burden order', () => {
  const bonus = { value: 1, source: 'Balance', statistic: 'agility' };
  const malformed = [null, 3, ['bad modifier']];
  const input = collectSheetInputs({
    ...row,
    classId: book.id,
    abilities: [{ key: 'ability.grace' }],
    equippedArmor: { key: 'armor.mail', modifiers: [...malformed, bonus] },
    equippedWeapons: [{ name: 'Spear', modifiers: [...malformed, bonus] }],
    equipment: [
      { key: 'pets.hawk' },
      { name: 'Spare spear', modifiers: [bonus] },
      ...Array.from({ length: 6 }, () => ({ name: 'Rope' })),
    ],
    storage: [{ key: 'pets.hawk' }],
  });
  const translations = new Map<string, string>();
  const prepared = assembleSheet(input, 'en', {
    cls: book, translations, weapons: [], armors: [], equips: [], abilityTables: [],
    pets: [{ key: 'pets.hawk', hp: 2, tags: [], actionDie: [], buff: [...malformed, bonus] }],
    abilityModifiers: [{ classId: book.id, abilityKey: 'ability.grace', ...bonus, exclude: ['defence'] }],
  });
  const sheet = localizeSheet(prepared, translations, []);
  assert.equal(sheet.encumbrance, 9);
  assert.equal(sheet.maxEncumbrance, 8);
  assert.deepEqual(sheet.computedModifiers.map(m => m.originKey), [
    'armor.mail', 'custom.weapon', 'pet.pets.hawk', 'class_ability.ability.grace',
    'system.encumbrance.over_capacity',
  ]);
  // The ability excludes defence. Three active +1 bonuses and the -2 penalty remain.
  assert.equal(sheet.drToDodge, 11);
});

for (const locale of ['en', 'pl'] as const) {
  test('pure assembly uses the supplied class version and text in ' + locale, () => {
    const translations = new Map([
      ['book.name', locale === 'pl' ? 'Pustelnik' : 'Hermit'],
      ['cc.7.name', 'Bog Witch'], ['cc.7.description', 'Pinned text'],
      ['cc.8.name', 'New roll only'],
    ]);
    for (const cls of [null, book, pinned]) {
      const input = collectSheetInputs({ ...row, classId: cls?.id ?? null });
      const prepared = assembleSheet(input, locale, {
        cls, translations, weapons: [], armors: [], equips: [], pets: [], abilityTables: [], abilityModifiers: [],
      });
      const sheet = localizeSheet(prepared, translations, []);
      assert.deepEqual(sheet.storage, []);
      if (cls === pinned) {
        assert.equal(sheet.classId, 7);
        assert.equal(sheet.className, 'Bog Witch');
        assert.equal(sheet.classDescription, 'Pinned text');
        assert.equal(sheet.classAuthoredLanguage, locale === 'pl' ? 'en' : null);
        assert.equal(sheet.classAttribution, locale === 'pl' ? 'stworzona przez Ada' : 'created by Ada');
      } else if (cls === book) {
        assert.equal(sheet.className, locale === 'pl' ? 'Pustelnik' : 'Hermit');
        assert.equal(sheet.classCustom, false);
      } else {
        assert.equal(sheet.className, null);
        assert.equal(sheet.classAttribution, null);
      }
    }
  });
}
