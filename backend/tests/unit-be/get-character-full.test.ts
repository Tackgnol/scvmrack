import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { AbilityTable } from '../../src/lib/sheet-catalog.js';

type CharacterRow = Record<string, unknown> & {
  id: string;
  classId: number | null;
};

type WeaponRow = {
  key: string;
  dice: number[];
  tags: string[];
  value: number | null;
  ammoType: string | null;
  modifiers: unknown;
};

type ArmorRow = {
  key: string;
  dice: number[];
  tags: string[];
  value: number | null;
  maxTier: number | null;
  modifiers: unknown;
};

type EquipmentRow = {
  key: string;
  tags: string[];
  value: number | null;
  ammoType: string | null;
};

type PetRow = {
  key: string;
  tags: string[];
  actionDie: number[];
  buff: unknown;
};

type ClassRow = {
  id: number;
  name: string;
  appendix: string;
  nameKey: string | null;
  descriptionKey: string | null;
  languages: string[];
};

type TranslationRow = {
  locale: string;
  key: string;
  value: string;
};

type ClassAbilityModifierRow = {
  classId: number;
  abilityKey: string;
  value: number;
  source: string;
  statistic: string;
  exclude: string[];
};

type Fixture = {
  characters: CharacterRow[];
  weapons: WeaponRow[];
  armors: ArmorRow[];
  equipment: EquipmentRow[];
  pets: PetRow[];
  classes: ClassRow[];
  translations: TranslationRow[];
  classAbilityModifiers: ClassAbilityModifierRow[];
  abilityTables?: AbilityTable[];
};

function baseFixture(): Fixture {
  const createdAt = new Date('2026-03-01T10:00:00.000Z');
  const updatedAt = new Date('2026-03-02T11:00:00.000Z');

  return {
    characters: [
      {
        id: 'character-1',
        name: 'Ash',
        classId: 1,
        origin: 'origin.one',
        strength: 9,
        agility: 10,
        presence: 13,
        toughness: 7,
        maxHp: 5,
        currentHp: 4,
        omens: 2,
        maxOmens: 3,
        silver: 60,
        habit: 'habit.one',
        tale: 'tale.one',
        bodyDescription: 'body.one',
        trait1: 'trait.one',
        trait2: 'trait.two',
        notes: 'still breathing',
        miseryCount: 3,
        abilities: [
          { key: 'abilities.fixed', comment: 'once per day' },
          { custom: 'loose-note' },
        ],
        equipment: [
          {
            key: 'equipment.rope',
            comments: 'frayed',
            tags: ['custom'],
            dice: [2],
            use_count_rule: { type: 'fixed', count: 1 },
          },
          { key: 'pets.hawk', suppress_pet_buff: false },
          { key: 'weapons.shortbow', amount: 3, tags: ['found'], dice: [2] },
          { key: 'equipment.backpack' },
          { key: 'equipment.arrows', amount: 2 },
          { key: 'custom.bundle.one', name: 'Bundle one' },
          { key: 'custom.bundle.two', name: 'Bundle two' },
          { key: 'custom.bundle.three', name: 'Bundle three' },
          { key: 'custom.bundle.four', name: 'Bundle four' },
        ],
        storage: [{ key: 'equipment.rope' }],
        equippedWeapons: [
          { key: 'weapons.shortbow', comments: 'drawn' },
          {
            key: 'custom.weapon',
            name: 'Rust Pike',
            description: 'A bent spike',
            dice: [6],
            tags: ['weapon'],
            value: '12',
            modifiers: [
              {
                value: 2,
                source: 'Crude leverage',
                statistic: 'strength',
                exclude: [],
              },
            ],
          },
        ],
        equippedArmor: { key: 'armor.mail', max_tier: 2 },
        modifiers: [
          { value: 1, statistic: 'strength', exclude: ['melee'], source: 'Manual grip' },
          { value: -1, statistic: 'presence', exclude: [], source: 'Distracted' },
        ],
        createdAt,
        updatedAt,
      },
    ],
    weapons: [
      {
        key: 'weapons.shortbow',
        dice: [6],
        tags: ['weapon', 'ranged'],
        value: 15,
        ammoType: 'Arrow',
        modifiers: [
          {
            value: 1,
            source: 'Sighted bow',
            statistic: 'presence',
            exclude: ['ranged'],
          },
        ],
      },
    ],
    armors: [
      {
        key: 'armor.mail',
        dice: [4],
        tags: ['armor', 'metal'],
        value: 20,
        maxTier: 2,
        modifiers: [
          {
            value: -1,
            source: 'Heavy mail',
            statistic: 'agility',
            exclude: [],
          },
        ],
      },
    ],
    equipment: [
      { key: 'equipment.rope', tags: ['equipment', 'tool'], value: 5, ammoType: null },
      { key: 'equipment.backpack', tags: ['carry'], value: 6, ammoType: null },
      { key: 'equipment.arrows', tags: ['ammo'], value: 1, ammoType: 'Arrow' },
    ],
    pets: [
      {
        key: 'pets.hawk',
        tags: ['pet', 'companion'],
        actionDie: [6],
        buff: [
          {
            value: 1,
            source: 'Hawk eyes',
            statistic: 'presence',
            exclude: [],
          },
        ],
      },
    ],
    classes: [
      {
        id: 1,
        name: 'Fanged Deserter',
        appendix: 'Fallback class text',
        nameKey: 'classes.fanged.name',
        descriptionKey: 'classes.fanged.description',
        languages: ['en', 'pl'],
      },
    ],
    translations: [
      { locale: 'en', key: 'classes.fanged.name', value: 'Klowy dezerter' },
      { locale: 'en', key: 'classes.fanged.description', value: 'Opis klasy' },
      { locale: 'en', key: 'origin.one', value: 'Z rowu' },
      { locale: 'en', key: 'habit.one', value: 'Zaciska zeby' },
      { locale: 'en', key: 'tale.one', value: 'Widzial koniec' },
      { locale: 'en', key: 'body.one', value: 'Blady' },
      { locale: 'en', key: 'trait.one', value: 'Ponury' },
      { locale: 'en', key: 'trait.two', value: 'Glodny' },
      { locale: 'en', key: 'equipment.rope', value: 'Lina' },
      { locale: 'en', key: 'equipment.rope.description', value: 'Postrzepiony sznur' },
      { locale: 'en', key: 'pets.hawk', value: 'Jastrzab' },
      { locale: 'en', key: 'pets.hawk.description', value: 'Czujne ptaszysko' },
      { locale: 'en', key: 'weapons.shortbow', value: 'Krotki luk' },
      { locale: 'en', key: 'weapons.shortbow.description', value: 'Luk na bliski dystans' },
      { locale: 'en', key: 'equipment.backpack', value: 'Plecak' },
      { locale: 'en', key: 'equipment.backpack.description', value: 'Trzyma graty' },
      { locale: 'en', key: 'equipment.arrows', value: 'Strzaly' },
      { locale: 'en', key: 'equipment.arrows.description', value: 'Krzywe pociski' },
      { locale: 'en', key: 'armor.mail', value: 'Kolczuga' },
      { locale: 'en', key: 'armor.mail.description', value: 'Ciezkie ogniwa' },
      { locale: 'en', key: 'abilities.fixed', value: 'Stala zdolnosc' },
      { locale: 'en', key: 'abilities.fixed.description', value: 'Zawsze dziala' },
    ],
    classAbilityModifiers: [
      {
        classId: 1,
        abilityKey: 'abilities.fixed',
        value: 2,
        source: 'Fixed Ability',
        statistic: 'strength',
        exclude: [],
      },
    ],
  };
}

let fixture = baseFixture();

function resetFixture(next: Fixture = baseFixture()): void {
  fixture = next;
}

function filterByKey<T extends { key: string }>(
  rows: T[],
  args: { where?: { key?: { in?: string[] } } } = {},
): T[] {
  const keys = args.where?.key?.in;
  return keys ? rows.filter((row) => keys.includes(row.key)) : rows;
}

const characterRepositoryMock = {
  findFullRow: async (id: string) =>
    fixture.characters.find((row) => row.id === id) ?? null,
};

const catalogRepositoryMock = {
  findWeaponsByKeys: async (keys: string[]) => filterByKey(fixture.weapons, { where: { key: { in: keys } } }),
  findArmorsByKeys: async (keys: string[]) => filterByKey(fixture.armors, { where: { key: { in: keys } } }),
  findEquipmentByKeys: async (keys: string[]) => filterByKey(fixture.equipment, { where: { key: { in: keys } } }),
  findPetsByKeys: async (keys: string[]) => filterByKey(fixture.pets, { where: { key: { in: keys } } }),
  findClassById: async (id: number) =>
    fixture.classes.find((row) => row.id === id) ?? null,
  findTranslations: async (locale: string, keys: string[]) =>
    fixture.translations.filter((row) => row.locale === locale && keys.includes(row.key)),
  findAbilityTables: async (keys: string[]) =>
    (fixture.abilityTables ?? []).filter((table) => keys.includes(table.abilityKey)),
  findClassAbilityModifiers: async (classId: number, abilityKeys: string[]) =>
    fixture.classAbilityModifiers.filter(
      (row) => row.classId === classId && abilityKeys.includes(row.abilityKey)
    ),
};

mock.module('../../src/repositories/character-repository.js', {
  namedExports: { characterRepository: characterRepositoryMock },
});

mock.module('../../src/repositories/catalog-repository.js', {
  namedExports: { catalogRepository: catalogRepositoryMock },
});

const { getCharacterFull, hydrateCharacterRow } = await import('../../src/services/get-character-full.js');
const { CharacterSchema } = await import('../../src/schemas/character.js');

test('getCharacterFull returns null for a missing character', async () => {
  resetFixture();

  const result = await getCharacterFull('missing-character', 'en');

  assert.equal(result, null);
});

test('getCharacterFull resolves catalog data, translations, modifiers, and derived fields', async () => {
  resetFixture();

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  assert.equal(result.id, 'character-1');
  assert.equal(result.name, 'Ash');
  assert.equal(result.className, 'Klowy dezerter');
  assert.equal(result.classDescription, 'Opis klasy');
  assert.equal(result.origin, 'Z rowu');
  assert.equal(result.habit, 'Zaciska zeby');
  assert.equal(result.tale, 'Widzial koniec');
  assert.equal(result.bodyDescription, 'Blady');
  assert.equal(result.trait1, 'Ponury');
  assert.equal(result.trait2, 'Glodny');
  assert.equal(result.miseryCount, 3);
  assert.equal(result.createdAt, '2026-03-01T10:00:00.000Z');
  assert.equal(result.updatedAt, '2026-03-02T11:00:00.000Z');

  const equipment = result.equipment;
  assert.deepEqual(equipment[0], {
    key: 'equipment.rope',
    name: 'Lina',
    description: 'Postrzepiony sznur',
    comments: 'frayed',
    value: 5,
    tags: ['custom', 'equipment', 'tool'],
    dice: [2],
    uses: [],
    useCountRule: { type: 'fixed', count: 1 },
    modifiers: [],
  });
  assert.deepEqual(equipment[1], {
    key: 'pets.hawk',
    name: 'Jastrzab',
    description: 'Czujne ptaszysko',
    tags: ['companion', 'pet'],
    dice: [6],
    uses: [],
    modifiers: [],
  });
  assert.deepEqual(equipment[2], {
    key: 'weapons.shortbow',
    name: 'Krotki luk',
    description: 'Luk na bliski dystans',
    value: 15,
    tags: ['found', 'ranged', 'weapon'],
    dice: [2, 6],
    uses: [],
    ammoType: 'Arrow',
    amount: 3,
    modifiers: [],
  });

  assert.deepEqual(result.storage, [
    {
      key: 'equipment.rope',
      name: 'Lina',
      description: 'Postrzepiony sznur',
      value: 5,
      tags: ['equipment', 'tool'],
      dice: [],
      uses: [],
      modifiers: [],
    },
  ]);

  assert.deepEqual(result.equippedWeapons, [
    {
      key: 'weapons.shortbow',
      name: 'Krotki luk',
      description: 'Luk na bliski dystans',
      comments: 'drawn',
      value: 15,
      dice: [6],
      tags: ['ranged', 'weapon'],
      ammoType: 'Arrow',
      modifiers: [],
    },
    {
      key: 'custom.weapon',
      name: 'Rust Pike',
      description: 'A bent spike',
      value: 12,
      dice: [6],
      tags: ['weapon'],
      modifiers: [
        {
          value: 2,
          source: 'Crude leverage',
          statistic: 'strength',
          exclude: [],
        },
      ],
    },
  ]);

  assert.deepEqual(result.equippedArmor, {
    key: 'armor.mail',
    name: 'Kolczuga',
    description: 'Ciezkie ogniwa',
    value: 20,
    dice: [4],
    maxTier: 2,
    currentTier: 2,
    tags: ['armor', 'metal'],
    modifiers: [],
  });

  assert.deepEqual(result.abilities, [
    {
      key: 'abilities.fixed',
      name: 'Stala zdolnosc',
      description: 'Zawsze dziala',
      comment: 'once per day',
    },
    { custom: 'loose-note' },
  ]);

  // The carried `weapons.shortbow` counts even though its ammoType is 'Arrow': on a
  // weapon that names what it fires. The arrows themselves stay exempt.
  assert.equal(result.encumbrance, 9);
  assert.equal(result.maxEncumbrance, 8);
  assert.equal(result.drToDodge, 15);
  assert.equal(result.drToMelee, 8);
  assert.equal(result.drToRanged, 11);

  assert.deepEqual(result.computedModifiers, [
    {
      value: -1,
      source: 'Heavy mail',
      statistic: 'agility',
      exclude: [],
      origin: 'armor',
      originKey: 'armor.armor.mail',
      originName: 'Kolczuga',
    },
    {
      value: 1,
      source: 'Sighted bow',
      statistic: 'presence',
      exclude: ['ranged'],
      origin: 'weapon',
      originKey: 'weapon.weapons.shortbow',
      originName: 'Krotki luk',
    },
    {
      value: 2,
      source: 'Crude leverage',
      statistic: 'strength',
      exclude: [],
      origin: 'weapon',
      originKey: 'custom.weapon',
      originName: 'Rust Pike',
    },
    {
      value: 1,
      source: 'Hawk eyes',
      statistic: 'presence',
      exclude: [],
      origin: 'pet',
      originKey: 'pet.pets.hawk',
      originName: 'Jastrzab',
    },
    {
      value: 2,
      source: 'Fixed Ability',
      statistic: 'strength',
      exclude: [],
      origin: 'system',
      originKey: 'class_ability.abilities.fixed',
      originName: 'Fixed Ability',
    },
    {
      value: -2,
      source: 'Over capacity: -2 Agility to all tests',
      statistic: 'agility',
      exclude: [],
      origin: 'system',
      originKey: 'system.encumbrance.over_capacity',
      originName: 'Encumbrance',
    },
  ]);
});

test('getCharacterFull localizes computed modifier source labels', async () => {
  const fixtureWithPolishModifierSources = baseFixture();
  fixtureWithPolishModifierSources.translations.push(
    { locale: 'pl', key: 'armor.mail', value: 'Kolczuga' },
    { locale: 'pl', key: 'weapons.shortbow', value: 'Krotki luk' },
    { locale: 'pl', key: 'pets.hawk', value: 'Jastrzab' },
    { locale: 'pl', key: 'modifier.source.heavy_mail', value: 'Ciezka kolczuga' },
    { locale: 'pl', key: 'modifier.source.sighted_bow', value: 'Wycelowany luk' },
    { locale: 'pl', key: 'modifier.source.hawk_eyes', value: 'Sokoli wzrok' },
    { locale: 'pl', key: 'modifier.source.fixed_ability', value: 'Stala zdolnosc' },
  );
  resetFixture(fixtureWithPolishModifierSources);

  const result = await getCharacterFull('character-1', 'pl');

  assert.ok(result);
  const computedModifiers = result.computedModifiers;
  assert.equal(computedModifiers[0].source, 'Ciezka kolczuga');
  assert.equal(computedModifiers[0].originName, 'Kolczuga');
  assert.equal(computedModifiers[1].source, 'Wycelowany luk');
  assert.equal(computedModifiers[1].originName, 'Krotki luk');
  assert.equal(computedModifiers[3].source, 'Sokoli wzrok');
  assert.equal(computedModifiers[3].originName, 'Jastrzab');
  assert.equal(computedModifiers[4].source, 'Stala zdolnosc');
  assert.equal(computedModifiers[4].originName, 'Stala zdolnosc');
});

test("getCharacterFull falls back to a class's authored language when the reader's locale has no row", async () => {
  const next = baseFixture();
  next.classes = [{ ...next.classes[0], languages: ['en'] }];
  next.translations.push(
    { locale: 'pl', key: 'abilities.fixed', value: 'Zdolnosc po polsku' },
    { locale: 'pl', key: 'pets.hawk', value: 'Jastrzab PL' },
  );
  resetFixture(next);

  const result = await getCharacterFull('character-1', 'pl');

  assert.ok(result);
  assert.equal(result.className, 'Klowy dezerter');
  assert.equal(result.origin, 'Z rowu');
  const [ability] = result.abilities;
  assert.equal(ability.name, 'Zdolnosc po polsku', 'reader locale wins when it has a row');
  assert.equal(ability.description, 'Zawsze dziala');
  const pet = result.equipment.find((i) => i.key === 'pets.hawk');
  assert.equal(pet?.name, 'Jastrzab PL');
});

test("getCharacterFull does not fall back for a class written in the reader's locale", async () => {
  resetFixture();

  const result = await getCharacterFull('character-1', 'pl');

  assert.ok(result);
  assert.equal(result.className, 'Fanged Deserter');
  assert.equal(result.origin, 'origin.one');
});

test('getCharacterFull preserves the saved order of existing abilities', async () => {
  const next = baseFixture();
  next.characters[0] = {
    ...next.characters[0],
    abilities: [{ key: 'abilities.b' }, { custom: 'loose-note' }, { key: 'abilities.a' }],
  };
  resetFixture(next);

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  assert.deepEqual(
    (result.abilities as Array<Record<string, unknown>>).map((ability) => ability.key ?? ability.custom),
    ['abilities.b', 'loose-note', 'abilities.a'],
  );
});

test("getCharacterFull attaches an ability's reference table with translated rows and linked item names", async () => {
  const next = baseFixture();
  next.abilityTables = [
    {
      abilityKey: 'abilities.fixed',
      die: 2,
      rows: [
        { roll: 1, textKey: 'table.row.one', itemKey: 'equipment.rope' },
        { roll: 2, textKey: 'table.row.two', itemKey: null },
      ],
    },
  ];
  next.translations.push(
    { locale: 'en', key: 'table.row.one', value: 'Jeden' },
    { locale: 'en', key: 'table.row.two', value: 'Dwa' },
  );
  resetFixture(next);

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  const [ability, loose] = result.abilities as Array<Record<string, unknown>>;
  assert.deepEqual(ability.table, {
    die: 2,
    rows: [
      { roll: 1, text: 'Jeden', itemKey: 'equipment.rope', itemName: 'Lina' },
      { roll: 2, text: 'Dwa', itemKey: null, itemName: null },
    ],
  });
  assert.equal('table' in loose, false);
});

test('a hydrated sheet carries every response-schema key but viewerAccess, in schema order', async () => {
  resetFixture();

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  assert.deepEqual(
    Object.keys(result),
    Object.keys(CharacterSchema.properties).filter((key) => key !== 'viewerAccess'),
  );
});

test('getCharacterFull pins the sheet fields of a representative row', async () => {
  resetFixture();

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  const { abilities, equipment, storage, equippedWeapons, equippedArmor, computedModifiers, ...fields } = result;
  assert.deepEqual(fields, {
    id: 'character-1',
    name: 'Ash',
    classId: 1,
    className: 'Klowy dezerter',
    classDescription: 'Opis klasy',
    classAttribution: null,
    classAuthoredLanguage: null,
    classContentRemoved: false,
    classReportable: true,
    classCustom: false,
    origin: 'Z rowu',
    strength: 9,
    agility: 10,
    presence: 13,
    toughness: 7,
    maxHp: 5,
    currentHp: 4,
    omens: 2,
    maxOmens: 3,
    silver: 60,
    habit: 'Zaciska zeby',
    tale: 'Widzial koniec',
    bodyDescription: 'Blady',
    trait1: 'Ponury',
    trait2: 'Glodny',
    notes: 'still breathing',
    miseryCount: 3,
    modifiers: [
      { value: 1, statistic: 'strength', exclude: ['melee'], source: 'Manual grip' },
      { value: -1, statistic: 'presence', exclude: [], source: 'Distracted' },
    ],
    encumbrance: 9,
    maxEncumbrance: 8,
    drToDodge: 15,
    drToMelee: 8,
    drToRanged: 11,
    partyId: null,
    joinedAt: null,
    createdAt: '2026-03-01T10:00:00.000Z',
    updatedAt: '2026-03-02T11:00:00.000Z',
  });
  assert.equal(abilities.length, 2);
  assert.equal(storage.length, 1);
  assert.equal(equippedWeapons.length, 2);
  assert.ok(equippedArmor);
  assert.equal(computedModifiers.length, 6);
  assert.deepEqual(equipment.slice(3), [
    {
      key: 'equipment.backpack',
      name: 'Plecak',
      description: 'Trzyma graty',
      value: 6,
      tags: ['carry'],
      dice: [],
      uses: [],
      modifiers: [],
    },
    {
      key: 'equipment.arrows',
      name: 'Strzaly',
      description: 'Krzywe pociski',
      value: 1,
      tags: ['ammo'],
      dice: [],
      uses: [],
      ammoType: 'Arrow',
      amount: 2,
      modifiers: [],
    },
    ...['one', 'two', 'three', 'four'].map((n) => ({
      key: `custom.bundle.${n}`,
      name: `Bundle ${n}`,
      description: '',
      tags: [],
      dice: [],
      uses: [],
      modifiers: [],
    })),
  ]);
});

test('an unsaved row with nothing stored hydrates to an empty preview with defaults', async () => {
  resetFixture();
  const at = new Date('2026-03-01T10:00:00.000Z');

  const preview = await hydrateCharacterRow(
    {
      id: null, name: 'Bare', classId: null, origin: null,
      strength: 10, agility: 10, presence: 10, toughness: 10, maxHp: 1, currentHp: 1,
      omens: null, maxOmens: null, silver: null,
      habit: null, tale: null, bodyDescription: null, trait1: null, trait2: null, notes: null, miseryCount: null,
      abilities: null, equipment: null, equippedWeapons: null, equippedArmor: null,
      createdAt: at, updatedAt: at,
    },
    'en',
  );

  assert.deepEqual(preview, {
    id: null,
    name: 'Bare',
    classId: null,
    className: null,
    classDescription: null,
    classAttribution: null,
    classAuthoredLanguage: null,
    classContentRemoved: false,
    classReportable: false,
    classCustom: false,
    origin: null,
    strength: 10,
    agility: 10,
    presence: 10,
    toughness: 10,
    maxHp: 1,
    currentHp: 1,
    omens: 0,
    maxOmens: 0,
    silver: 0,
    habit: null,
    tale: null,
    bodyDescription: null,
    trait1: null,
    trait2: null,
    notes: '',
    miseryCount: 0,
    abilities: [],
    equipment: [],
    storage: [],
    equippedWeapons: [],
    equippedArmor: { description: '', dice: [], maxTier: 0, currentTier: 0, tags: [], modifiers: [] },
    modifiers: [],
    computedModifiers: [],
    encumbrance: 0,
    maxEncumbrance: 8,
    drToDodge: 12,
    drToMelee: 12,
    drToRanged: 12,
    partyId: null,
    joinedAt: null,
    createdAt: '2026-03-01T10:00:00.000Z',
    updatedAt: '2026-03-01T10:00:00.000Z',
  });
});

test('a party member hydrates its party and an ISO join date', async () => {
  const next = baseFixture();
  next.characters[0] = {
    ...next.characters[0],
    partyId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    joinedAt: new Date('2026-03-03T12:00:00.000Z'),
  };
  resetFixture(next);

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  assert.equal(result.partyId, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
  assert.equal(result.joinedAt, '2026-03-03T12:00:00.000Z');
});

test('a class written in one other language names it as the authored language', async () => {
  const next = baseFixture();
  next.classes = [{ ...next.classes[0], languages: ['en'] }];
  resetFixture(next);

  assert.equal((await getCharacterFull('character-1', 'pl'))?.classAuthoredLanguage, 'en');
  assert.equal((await getCharacterFull('character-1', 'en'))?.classAuthoredLanguage, null);
});

test('a stored weapon modifier without a statistic hydrates with an empty one', async () => {
  const next = baseFixture();
  next.characters[0] = {
    ...next.characters[0],
    equippedWeapons: [{ key: 'custom.club', name: 'Club', modifiers: [{ value: 1, source: 'Heft' }] }],
  };
  resetFixture(next);

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  assert.deepEqual(result.computedModifiers.find((m) => m.originKey === 'custom.club'), {
    value: 1,
    source: 'Heft',
    statistic: '',
    origin: 'weapon',
    originKey: 'custom.club',
    originName: 'Club',
  });
});

test('keyless armor skips stored modifiers, but a keyless weapon uses them', async () => {
  const next = baseFixture();
  const modifiers = [{ value: 1, source: 'Smithwork', statistic: 'strength' }];
  next.characters[0] = {
    ...next.characters[0],
    equippedArmor: { name: 'Plate', modifiers },
    equippedWeapons: [{ name: 'Club', modifiers }],
  };
  resetFixture(next);

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  assert.deepEqual(result.computedModifiers.filter((m) => m.source === 'Smithwork'), [
    { ...modifiers[0], origin: 'weapon', originKey: 'custom.weapon', originName: 'Club' },
  ]);
});

test('catalog modifiers win over stored modifiers and suppressed pets contribute no buff', async () => {
  const next = baseFixture();
  const modifiers = [{ value: 5, source: 'Stored bonus', statistic: 'strength' }];
  next.characters[0] = {
    ...next.characters[0],
    equippedArmor: { key: 'armor.mail', modifiers },
    equippedWeapons: [{ key: 'weapons.shortbow', modifiers }],
    equipment: [{ key: 'pets.hawk', suppressPetBuff: true }],
  };
  resetFixture(next);

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  assert.deepEqual(result.computedModifiers.map((m) => m.source), [
    'Heavy mail',
    'Sighted bow',
    'Fixed Ability',
  ]);
});

test('GM-authored modifier labels survive a matching Book source translation', async () => {
  const next = baseFixture();
  const abilityKey = 'cc.1.ability.1';
  next.characters[0] = {
    ...next.characters[0],
    abilities: [{ key: 'abilities.fixed' }, { key: abilityKey }],
  };
  next.classAbilityModifiers.push({
    ...next.classAbilityModifiers[0],
    abilityKey,
    source: 'Fallback label',
  });
  next.translations.push(
    { locale: 'en', key: abilityKey, value: 'Heavy mail' },
    { locale: 'en', key: 'modifier.source.heavy_mail', value: 'Book translation' },
  );
  resetFixture(next);

  const result = await getCharacterFull('character-1', 'en');

  assert.ok(result);
  assert.equal(result.computedModifiers.find((m) => m.origin === 'armor')?.source, 'Book translation');
  const authored = result.computedModifiers.find((m) => m.originKey === `class_ability.${abilityKey}`);
  assert.equal(authored?.source, 'Heavy mail');
  assert.equal(authored?.originName, 'Heavy mail');
});

test('preview never loads a character and batches repeated inventory and abilities', async (t) => {
  resetFixture();
  const persisted = t.mock.method(characterRepositoryMock, 'findFullRow');
  const expected = {
    findWeaponsByKeys: 1, findArmorsByKeys: 1, findEquipmentByKeys: 1, findPetsByKeys: 1,
    findClassById: 1, findTranslations: 2, findAbilityTables: 1, findClassAbilityModifiers: 1,
  };
  const batches = Object.entries(expected).map(([name, count]) => ({
    name, count, lookup: t.mock.method(catalogRepositoryMock, name as keyof typeof catalogRepositoryMock),
  }));
  const row = { ...fixture.characters[0], id: null };
  await hydrateCharacterRow(row, 'en');
  for (const { name, count, lookup } of batches) {
    assert.equal(lookup.mock.callCount(), count, name);
  }

  await hydrateCharacterRow({
    ...row,
    equipment: Array.from({ length: 20 }, () => ({ key: 'equipment.rope' })),
    abilities: Array.from({ length: 20 }, () => ({ key: 'abilities.fixed' })),
  }, 'en');
  for (const { name, count, lookup } of batches) {
    assert.equal(lookup.mock.callCount(), count * 2, name);
  }
  assert.equal(persisted.mock.callCount(), 0);
  await getCharacterFull(fixture.characters[0].id, 'en');
  assert.equal(persisted.mock.callCount(), 1);
  for (const { name, count, lookup } of batches) {
    assert.equal(lookup.mock.callCount(), count * 3, name);
  }
});

test('PATCH and stored armor keys yield identical serialized previews in both locales', async () => {
  resetFixture();
  const row = { ...fixture.characters[0], id: null };
  for (const locale of ['en', 'pl']) {
    const stored = await hydrateCharacterRow(row, locale);
    const patch = await hydrateCharacterRow({ ...row, equippedArmor: { key: 'armor.mail', maxTier: 2 } }, locale);
    assert.equal(JSON.stringify(patch), JSON.stringify(stored));
  }
});

test('a failed catalog batch rejects the whole read', async (t) => {
  resetFixture();
  t.mock.method(catalogRepositoryMock, 'findAbilityTables', async () => {
    throw new Error('catalog unavailable');
  });
  await assert.rejects(getCharacterFull('character-1', 'pl'), /catalog unavailable/);
});
