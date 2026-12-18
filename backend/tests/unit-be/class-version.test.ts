import assert from 'node:assert/strict';
import { test } from 'node:test';

import { blankClassDraft, type ClassDraft } from '../../src/lib/class-draft.ts';
import { blankedContent, draftFromVersion, planVersionWrite, type VersionRow } from '../../src/repositories/class-version-mapper.ts';
import { CLASSLESS_DEFAULTS } from '../../src/lib/classless-defaults.ts';

const ability = (key: string | undefined, name: string): ClassDraft['abilities'][number] => ({
  ...(key ? { key } : {}),
  random: false,
  name: { en: name, pl: '' },
  text: { en: `${name} text`, pl: '' },
  modifiers: [{ statistic: 'strength', value: 1, exclude: [] }],
  grantItem: null,
  grantPet: null,
  table: null,
});

test('a save keeps saved keys, gives new entries unused ones, and replaces only the keys it writes', () => {
  const draft: ClassDraft = {
    ...blankClassDraft(),
    name: { en: 'Witch', pl: '' },
    abilities: [ability('cc.7.ability.2', 'Kept'), ability(undefined, 'New')],
  };
  // ability.1 was removed from the draft, but a character that rolled it still reads its text and modifiers.
  const plan = planVersionWrite(7, draft, {
    textKeys: ['cc.7.ability.1', 'cc.7.ability.2'],
    modifierAbilityKeys: ['cc.7.ability.1', 'cc.7.ability.2'],
    itemKeys: [],
  });

  assert.deepEqual(plan.abilities.map((a) => a.key), ['cc.7.ability.2', 'cc.7.ability.3']);
  assert.deepEqual(plan.replaced.modifierAbilityKeys, ['cc.7.ability.2', 'cc.7.ability.3']);
  assert.ok(!plan.replaced.textKeys.includes('cc.7.ability.1'), 'a removed ability keeps its text');
  assert.ok(plan.replaced.textKeys.includes('cc.7.getting_better_note'), 'a cleared note is always replaced');
  assert.equal(plan.columns.gettingBetterNoteKey, null);
  assert.equal(plan.abilities[0].modifiers[0].source, 'Kept');
});

test('planVersionWrite shares table-row text keys, maps item grants, and preserves retired keys', () => {
  const newWeapon: ClassDraft['items'][number] = {
    ref: 'new:flail',
    type: 'weapon',
    name: { en: '  Bone Flail  ', pl: 'Kościany Korbacz' },
    description: { en: 'Jagged', pl: '' },
    silver: 0,
    modifiers: [],
    weapon: {
      diceCount: 1,
      diceFaces: 6,
      damageModifier: 0,
      reach: 'melee',
      ammo: 'none',
      ammoCount: 0,
      ammoName: '',
    },
  };
  const newPet: ClassDraft['items'][number] = {
    ref: 'new:crow',
    type: 'pet',
    name: { en: 'Crow', pl: 'Kruk' },
    description: { en: 'Watches', pl: 'Patrzy' },
    silver: 0,
    modifiers: [],
    pet: { hp: 3, action: 'attack', actionDie: 4, humanoid: false },
  };
  const draft: ClassDraft = {
    ...blankClassDraft(),
    languages: ['en', 'pl'],
    name: { en: 'Witch', pl: 'Wiedźma' },
    description: { en: 'Cursed', pl: 'Przeklęta' },
    gettingBetterNote: { en: '  Extra omen  ', pl: '' },
    origins: [
      { key: 'cc.7.origin.2', en: 'Swamp', pl: 'Bagno' },
      { en: 'Mire', pl: 'Trzęsawisko' },
    ],
    items: [newWeapon, newPet],
    abilities: [
      {
        ...ability('cc.7.ability.2', 'Hex'),
        random: true,
        grantItem: 'new:flail',
        grantPet: 'new:crow',
        table: {
          die: 4,
          rows: [
            { text: { en: 'Row one', pl: 'Wiersz jeden' }, itemRef: 'new:flail' },
            { text: { en: 'Row two', pl: '' }, itemRef: 'catalog.dagger' },
          ],
        },
      },
    ],
  };

  const plan = planVersionWrite(7, draft, {
    textKeys: ['cc.7.origin.1', 'cc.7.origin.2', 'cc.7.ability.1', 'cc.7.ability.2'],
    modifierAbilityKeys: ['cc.7.ability.1', 'cc.7.ability.2'],
    itemKeys: ['weapons.cc-7-1'],
  });

  assert.deepEqual(plan.originKeys, ['cc.7.origin.2', 'cc.7.origin.3']);
  assert.deepEqual(plan.items.map((i) => ({ key: i.key, source: i.source, position: i.position })), [
    { key: 'weapons.cc-7-2', source: 'Bone Flail', position: 1 },
    { key: 'pets.cc-7-3', source: 'Crow', position: 2 },
  ]);
  assert.equal(plan.columns.gettingBetterNoteKey, 'cc.7.getting_better_note');

  const [plannedAbility] = plan.abilities;
  assert.equal(plannedAbility.grantItemKey, 'weapons.cc-7-2');
  assert.equal(plannedAbility.grantPetKey, 'pets.cc-7-3');
  assert.deepEqual(plannedAbility.tableRows, [
    { roll: 1, textKey: 'cc.7.ability.2.table.1', itemKey: 'weapons.cc-7-2' },
    { roll: 2, textKey: 'cc.7.ability.2.table.2', itemKey: 'catalog.dagger' },
  ]);

  const translationKeys = new Set(plan.translations.map((t) => `${t.locale}:${t.key}`));
  assert.ok(translationKeys.has('en:cc.7.ability.2.table.1'));
  assert.ok(translationKeys.has('pl:cc.7.ability.2.table.1'));
  assert.ok(translationKeys.has('en:cc.7.ability.2.table.2'));
  assert.ok(!translationKeys.has('pl:cc.7.ability.2.table.2'), 'blank translations are omitted');
  assert.ok(
    plan.translations.some((t) => t.key === 'cc.7.getting_better_note' && t.value === 'Extra omen')
  );
  assert.ok(!plan.replaced.textKeys.includes('cc.7.origin.1'), 'retired origin stays unreplaced');
  assert.ok(!plan.replaced.textKeys.includes('cc.7.ability.1'), 'retired ability stays unreplaced');
});

test('a version saved without dice reads back with the classless defaults', () => {
  const cls = {
    id: 7,
    languages: ['en'],
    nameKey: null,
    descriptionKey: null,
    statDice: {},
    hpDie: null,
    omenDie: 2,
    weaponDie: null,
    armorDie: null,
    silverDice: [],
    silverModifier: null,
    randomAbilityCount: null,
    gettingBetterRule: 'standard',
    gettingBetterNoteKey: null,
  } as unknown as VersionRow;
  const draft = draftFromVersion(cls, { origins: [], abilities: [], modifiers: [], translations: [], items: [], itemTexts: [] });

  assert.equal(draft.hpDie, CLASSLESS_DEFAULTS.hpDie);
  assert.equal(draft.weaponDie, CLASSLESS_DEFAULTS.weaponDie);
  assert.equal(draft.silver.count, CLASSLESS_DEFAULTS.silverDice.length);
  assert.equal(draft.silver.multiplier, CLASSLESS_DEFAULTS.silverModifier);
  assert.equal(draft.randomAbilityCount, 0);
});

test('a removal blanks every user-written string but keeps the name column and the modifiers themselves', () => {
  const blanked = blankedContent(
    {
      versions: [
        {
          id: 7,
          name: 'Witch',
          appendix: 'Notes',
          translations: [{ locale: 'en', key: 'cc.7.name', value: 'Witch' }],
          modifiers: [{ id: 1, source: 'Grip' }],
          items: [{ table: 'weapon', key: 'weapon.cc-7-1', modifiers: [{ source: 'Hook', statistic: 'agility' }] }],
        },
      ],
    },
    'X'
  );
  const [version] = blanked.versions;

  assert.equal(version.name, 'Witch');
  assert.equal(version.appendix, 'X');
  assert.equal(version.translations[0].value, 'X');
  assert.equal(version.modifiers[0].source, 'X');
  assert.deepEqual(version.items?.[0].modifiers, [{ source: 'X', statistic: 'agility' }]);
});
