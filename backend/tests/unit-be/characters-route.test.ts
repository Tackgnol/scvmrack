import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

import Fastify from 'fastify';

type Session = { user: { id: string } } | null;

const generatedCharacterId = '7b9fdd7d-5c5d-475c-9352-b38c0f02dc0d';

const fullCharacter = {
  id: generatedCharacterId,
  name: 'Ash',
  classId: 2,
  className: 'Class',
  classDescription: 'Description',
  origin: 'Origin',
  strength: 10,
  agility: 10,
  presence: 10,
  toughness: 10,
  maxHp: 4,
  currentHp: 4,
  omens: 2,
  maxOmens: 2,
  silver: 30,
  habit: 'Habit',
  tale: 'Tale',
  bodyDescription: 'Body',
  trait1: 'Trait one',
  trait2: 'Trait two',
  notes: '',
  abilities: [],
  equipment: [],
  storage: [],
  equippedWeapons: [],
  equippedArmor: null,
  modifiers: [],
  computedModifiers: [],
  encumbrance: 0,
  maxEncumbrance: 8,
  drToDodge: 12,
  drToMelee: 12,
  drToRanged: 12,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
};

const classlessCharacter = {
  ...fullCharacter,
  classId: null,
  className: null,
  classDescription: null,
  origin: null,
  habit: null,
  tale: null,
  bodyDescription: null,
  trait1: null,
  trait2: null,
};

const generateCalls: Array<{ classId: number | null; roller: unknown; userId?: string }> = [];
const createFromDraftCalls: Array<{ draft: unknown; userId: string }> = [];
const draftCalls: Array<{
  session: unknown;
  classId?: number | null;
  classless?: boolean;
  name?: string;
  seeds?: unknown;
  dropLowestAbilities?: string[];
  locale: string;
}> = [];
const rerollCalls: Array<{ session: unknown; draft: unknown; section: string; locale: string }> = [];
const listClassCalls: Array<{ locale: string }> = [];
const improvementCalls: Array<{ method: string; input: Record<string, unknown> }> = [];
const updateCalls: unknown[] = [];
const getFullCalls: Array<{ id: string; locale: string }> = [];
let currentSession: Session = null;
let getFullResult: Record<string, unknown> | null = fullCharacter;
let improvementPreviewResult: unknown;
let improvementRerollResult: unknown;
let improvementApplyResult: unknown;

function resetState(): void {
  generateCalls.length = 0;
  createFromDraftCalls.length = 0;
  draftCalls.length = 0;
  rerollCalls.length = 0;
  listClassCalls.length = 0;
  improvementCalls.length = 0;
  updateCalls.length = 0;
  getFullCalls.length = 0;
  currentSession = null;
  getFullResult = fullCharacter;
  draftResult = defaultDraftResult();
  improvementPreviewResult = { ok: true, value: defaultImprovementPreview() };
  improvementRerollResult = { ok: true, value: defaultImprovementPreview() };
  improvementApplyResult = { ok: true, value: fullCharacter };
}

const validSeeds = Object.fromEntries(
  ['name', 'stats', 'omens', 'silver', 'origin', 'abilities', 'gear', 'personality']
    .map((section) => [section, 'a'.repeat(64)])
);
const validDraftPayload = { classId: 1, classless: false, seeds: validSeeds };
type DraftServiceResult = {
  draft: {
    classId: number | null;
    classless: boolean;
    seeds: Record<string, string>;
    dropLowestAbilities?: string[];
  };
  preview: Record<string, unknown>;
};

function defaultDraftResult(): DraftServiceResult {
  return {
    draft: validDraftPayload,
    preview: {
      ...fullCharacter,
      id: null,
      classId: 1,
    },
  };
}

function defaultAbilityImprovement(fromScore = 10) {
  return {
    roll: { source: 'server', total: 2 },
    fromScore,
    fromModifier: 0,
    toModifier: 1,
    toScore: 13,
    outcome: 'increase',
  };
}

function defaultImprovementDraft() {
  return {
    sequence: 1,
    snapshot: {
      characterUpdatedAt: '2026-03-01T10:00:00.000Z',
      maxHp: 4,
      silver: 30,
      abilities: {
        strength: 10,
        agility: 10,
        presence: 10,
        toughness: 10,
      },
      abilityKeys: [],
      equipmentFingerprint: 'empty-equipment',
      snapshotHash: 'snapshot-hash',
    },
    hp: {
      check: { source: 'server', total: 10 },
      fromMaxHp: 4,
      succeeds: true,
      increase: { source: 'server', total: 2 },
      toMaxHp: 6,
    },
    debris: {
      roll: { source: 'server', total: 1 },
      kind: 'nothing',
    },
    abilities: {
      strength: defaultAbilityImprovement(),
      agility: defaultAbilityImprovement(),
      presence: defaultAbilityImprovement(),
      toughness: defaultAbilityImprovement(),
    },
    classAbility: { kind: 'none' },
  };
}

function defaultImprovementPreview() {
  return {
    id: 'd24ac091-af57-47b8-9a1f-003cf4f274b9',
    characterId: generatedCharacterId,
    sequence: 1,
    rolledDraft: defaultImprovementDraft(),
    abilityNames: {},
    rulesNote: null,
    scrollNames: {},
    snapshotHash: 'snapshot-hash',
    createdAt: '2026-03-01T10:00:00.000Z',
    updatedAt: '2026-03-01T10:00:00.000Z',
  };
}

let draftResult = defaultDraftResult();

const prismaMock = {
  character: {
    update: async (args: unknown) => {
      updateCalls.push(args);
      return {};
    },
    count: async () => 0,
    findUnique: async () => null,
    findMany: async () => [],
    deleteMany: async () => ({ count: 0 }),
  },
  class: {
    findMany: async () => [],
  },
  translation: {
    findMany: async () => [],
  },
};

mock.module('../../src/lib/prisma.js', {
  defaultExport: prismaMock,
});

mock.module('../../src/services/character-generation.js', {
  namedExports: {
    characterCreateDataFromDraft: async (draft: unknown, userId: string) => ({ fromDraft: draft, userId }),
    randomCharacterCreateData: async (classId: number, roller: unknown, userId?: string) => ({ fromRandom: classId, roller, userId }),
  },
});

mock.module('../../src/repositories/character-repository.js', {
  namedExports: {
    characterRepository: {
      transaction: async (work: (ops: unknown) => Promise<unknown>) =>
        work({
          createCharacter: async (data: { fromDraft?: unknown; fromRandom?: number; roller?: unknown; userId: string }) => {
            if ('fromDraft' in data) {
              createFromDraftCalls.push({ draft: data.fromDraft, userId: data.userId });
            } else {
              generateCalls.push({ classId: data.fromRandom ?? null, roller: data.roller, userId: data.userId });
            }
            return generatedCharacterId;
          },
        }),
    },
  },
});

const scopeTokens: Array<{ kind: string; inviteToken?: string; obrRoomId?: string }> = [];
mock.module('../../src/services/party-class-pool-service.js', {
  namedExports: {
    classPoolScopeFromQuery: (inviteToken?: string | null, obrRoomId?: string | null) => {
      if (inviteToken) {
        return { kind: 'invite', inviteToken };
      }
      if (obrRoomId) {
        return { kind: 'obrRoom', obrRoomId };
      }
      return { kind: 'book' };
    },
    resolvePartyClassPool: async (scope: { kind: string; inviteToken?: string; obrRoomId?: string }) => {
      scopeTokens.push(scope);
      return { ok: true, value: { classIds: [1, 2, 3, 4, 5, 6], acceptedClassIds: [1, 2, 3, 4, 5, 6], classlessEnabled: true, party: null } };
    },
  },
});

mock.module('../../src/services/get-character-full.js', {
  namedExports: {
    getCharacterFull: async (id: string, locale: string) => {
      getFullCalls.push({ id, locale });
      return getFullResult;
    },
  },
});

mock.module('../../src/services/character-draft-service.js', {
  namedExports: {
    createCharacterDraftService: () => ({
      createDraft: async (input: {
        session: unknown;
        classId?: number | null;
        classless?: boolean;
        name?: string;
        seeds?: unknown;
        dropLowestAbilities?: string[];
        locale: string;
      }) => {
        draftCalls.push(input);
        return { ok: true, value: draftResult };
      },
      rerollSection: async (input: {
        session: unknown;
        draft: unknown;
        section: string;
        locale: string;
      }) => {
        rerollCalls.push(input);
        return { ok: true, value: draftResult };
      },
      listClasses: async (input: { locale: string }) => {
        listClassCalls.push(input);
        return {
          ok: true,
          value: { classes: [{ id: 1, name: 'Gutterborn Scvm', description: null }], classlessEnabled: true },
        };
      },
    }),
  },
});

mock.module('../../src/services/character-improvement-service.js', {
  namedExports: {
    createCharacterImprovementService: () => ({
      getOrCreatePreview: async (input: Record<string, unknown>) => {
        improvementCalls.push({ method: 'preview', input });
        return improvementPreviewResult;
      },
      rerollSection: async (input: Record<string, unknown>) => {
        improvementCalls.push({ method: 'reroll', input });
        return improvementRerollResult;
      },
      apply: async (input: Record<string, unknown>) => {
        improvementCalls.push({ method: 'apply', input });
        return improvementApplyResult;
      },
    }),
  },
});

mock.module('@tackgnol/rpg-tools-roller', {
  namedExports: {
    OSRandomEngine: class OSRandomEngine {},
    Roller: class Roller {
      async roll() {
        return { total: 1 };
      }
    },
  },
});

const { default: errorHandlerPlugin } = await import('../../src/plugins/error-handler.js');
const { default: characterRoutes } = await import('../../src/routes/characters/index.js');

async function buildApp() {
  const app = Fastify({ logger: false });
  app.decorateRequest('appSession', null);
  app.addHook('onRequest', async (request) => {
    (request as typeof request & { appSession: Session }).appSession = currentSession;
  });
  await app.register(errorHandlerPlugin);
  await app.register(characterRoutes);
  await app.ready();
  return app;
}

test('POST /new generates, binds, and returns a session-owned character', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/new?locale=pl',
    payload: { classId: 2 },
  });

  assert.equal(response.statusCode, 201);
  assert.equal(response.json().id, generatedCharacterId);
  assert.equal(generateCalls.length, 1);
  assert.equal(generateCalls[0].classId, 2);
  assert.equal(typeof (generateCalls[0].roller as { roll?: unknown }).roll, 'function');
  // Ownership is bound atomically when the row is inserted (no orphan
  // window), so there must be NO separate character.update bind call.
  assert.equal(generateCalls[0].userId, 'user-1');
  assert.deepEqual(createFromDraftCalls, []);
  assert.deepEqual(updateCalls, []);
  assert.deepEqual(getFullCalls, [
    { id: generatedCharacterId, locale: 'pl' },
  ]);

  await app.close();
});

test('POST /draft forwards class choice and locale to the draft service', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/draft?locale=en',
    payload: { classId: 2, name: 'Rotmaw' },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().draft.classId, 1);
  assert.equal(draftCalls[0].classId, 2);
  assert.equal(draftCalls[0].name, 'Rotmaw');
  assert.equal(draftCalls[0].locale, 'en');

  await app.close();
});

test('POST /draft serializes classless previews with null class fields', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  draftResult = {
    draft: { classId: null, classless: true, seeds: validSeeds },
    preview: {
      ...classlessCharacter,
      id: null,
    },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/draft?locale=en',
    payload: { classless: true },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().draft.classId, null);
  assert.equal(response.json().preview.classId, null);
  assert.equal(response.json().preview.className, null);
  assert.equal(response.json().preview.origin, null);

  await app.close();
});

test('POST /draft forwards classless drop-lowest choices', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  draftResult = {
    draft: {
      classId: null,
      classless: true,
      seeds: validSeeds,
      dropLowestAbilities: ['strength', 'presence'],
    },
    preview: {
      ...classlessCharacter,
      id: null,
    },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/draft?locale=en',
    payload: {
      classId: null,
      classless: true,
      dropLowestAbilities: ['strength', 'presence'],
    },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(draftCalls[0].dropLowestAbilities, ['strength', 'presence']);
  assert.deepEqual(response.json().draft.dropLowestAbilities, ['strength', 'presence']);

  await app.close();
});

test('POST /new hands the invite to the class scope', async () => {
  resetState();
  scopeTokens.length = 0;
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/new?locale=en&invite=invite-token-1',
    payload: { classId: 2 },
  });

  assert.equal(response.statusCode, 201);
  assert.deepEqual(scopeTokens, [{ kind: 'invite', inviteToken: 'invite-token-1' }]);

  await app.close();
});

test('POST /draft/reroll/:section rejects unknown sections with 400', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/draft/reroll/luck',
    payload: { draft: validDraftPayload },
  });

  assert.equal(response.statusCode, 400);
  assert.deepEqual(rerollCalls, []);

  await app.close();
});

test('POST /draft/reroll/stats forwards draft and section', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/draft/reroll/stats?locale=en',
    payload: { draft: validDraftPayload },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(rerollCalls[0].section, 'stats');
  assert.deepEqual(rerollCalls[0].draft, validDraftPayload);

  await app.close();
});

test('GET /classes returns the localized class list', async () => {
  resetState();
  const app = await buildApp();

  const response = await app.inject({
    method: 'GET',
    url: '/classes?locale=en',
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { classes: [{ id: 1, name: 'Gutterborn Scvm', description: null }], classlessEnabled: true });
  assert.deepEqual(listClassCalls, [{ locale: 'en', inviteToken: undefined, obrRoomId: undefined }]);

  await app.close();
});

test('POST /new accepts a draft body', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/new?locale=en',
    payload: { draft: validDraftPayload },
  });

  assert.equal(response.statusCode, 201);
  assert.deepEqual(generateCalls, []);
  assert.deepEqual(createFromDraftCalls, [{ draft: validDraftPayload, userId: 'user-1' }]);
  assert.deepEqual(getFullCalls, [{ id: generatedCharacterId, locale: 'en' }]);

  await app.close();
});

test('POST /new returns a classless draft character', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  getFullResult = classlessCharacter;
  const classlessDraftPayload = {
    classId: null,
    classless: true,
    seeds: validSeeds,
    dropLowestAbilities: ['strength', 'presence'],
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/new?locale=en',
    payload: { draft: classlessDraftPayload },
  });

  assert.equal(response.statusCode, 201);
  assert.equal(response.json().classId, null);
  assert.equal(response.json().className, null);
  assert.equal(response.json().origin, null);
  assert.deepEqual(createFromDraftCalls, [{ draft: classlessDraftPayload, userId: 'user-1' }]);

  await app.close();
});

test('POST /new requires a session before generation runs', async () => {
  resetState();
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/new',
    payload: { classId: 2 },
  });

  assert.equal(response.statusCode, 401);
  assert.equal(response.json().code, 'SESSION_REQUIRED');
  assert.deepEqual(generateCalls, []);
  assert.deepEqual(updateCalls, []);
  assert.deepEqual(getFullCalls, []);

  await app.close();
});

test('POST /:id/improvements/preview forwards character id and session', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  improvementPreviewResult = {
    ok: true,
    value: {
      ...defaultImprovementPreview(),
      abilityNames: { 'abilities.gutterborn_scum.jab': 'Frajerskie Dźgnięcie' },
    },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/preview?locale=pl`,
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().id, 'd24ac091-af57-47b8-9a1f-003cf4f274b9');
  assert.equal(
    response.json().abilityNames['abilities.gutterborn_scum.jab'],
    'Frajerskie Dźgnięcie'
  );
  assert.equal(improvementCalls[0].method, 'preview');
  assert.equal(improvementCalls[0].input.id, generatedCharacterId);
  assert.deepEqual(improvementCalls[0].input.session, currentSession);
  assert.equal(improvementCalls[0].input.rawLocale, 'pl');

  await app.close();
});

test('POST /:id/improvements/:improvementId/reroll/:section rejects unknown sections', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/d24ac091-af57-47b8-9a1f-003cf4f274b9/reroll/luck`,
  });

  assert.equal(response.statusCode, 400);
  assert.deepEqual(improvementCalls, []);

  await app.close();
});

test('POST /:id/improvements/:improvementId/reroll/:section forwards reroll section', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/d24ac091-af57-47b8-9a1f-003cf4f274b9/reroll/abilities?locale=en`,
  });

  assert.equal(response.statusCode, 200);
  assert.equal(improvementCalls[0].method, 'reroll');
  assert.equal(improvementCalls[0].input.id, generatedCharacterId);
  assert.equal(improvementCalls[0].input.improvementId, 'd24ac091-af57-47b8-9a1f-003cf4f274b9');
  assert.equal(improvementCalls[0].input.section, 'abilities');
  assert.deepEqual(improvementCalls[0].input.session, currentSession);
  assert.equal(improvementCalls[0].input.rawLocale, 'en');

  await app.close();
});

test('POST /:id/improvements/:improvementId/apply maps service conflicts', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  improvementApplyResult = {
    ok: false,
    error: {
      statusCode: 409,
      code: 'STALE_IMPROVEMENT_PREVIEW',
      message: 'The character changed after this preview was rolled',
    },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/d24ac091-af57-47b8-9a1f-003cf4f274b9/apply?locale=pl`,
    payload: { draft: defaultImprovementDraft() },
  });

  assert.equal(response.statusCode, 409);
  assert.equal(response.json().code, 'STALE_IMPROVEMENT_PREVIEW');
  assert.equal(improvementCalls[0].method, 'apply');
  assert.equal(improvementCalls[0].input.rawLocale, 'pl');

  await app.close();
});

test('POST /:id/improvements/:improvementId/apply accepts populated improvement variants', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();
  const draft = {
    ...defaultImprovementDraft(),
    debris: {
      roll: { source: 'table', total: 4 },
      kind: 'silver',
      silver: { source: 'table', total: 3 },
      amount: 3,
    },
    classAbility: {
      kind: 'firstSpecialty',
      existing: [{ key: 'old-specialty', rollValue: 1 }],
      added: {
        key: 'new-specialty',
        rollValue: 2,
        roll: { source: 'table', total: 2 },
      },
    },
  };

  const response = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/d24ac091-af57-47b8-9a1f-003cf4f274b9/apply?locale=en`,
    payload: { draft },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(improvementCalls[0].input.draft, draft);

  await app.close();
});

test('POST /:id/improvements/:improvementId/apply accepts per-specialty toggles', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();
  const draft = {
    ...defaultImprovementDraft(),
    classAbility: {
      kind: 'specialties',
      specialties: [
        {
          current: { key: 'held-one', rollValue: 1 },
          replacement: { key: 'free-one', rollValue: 3, roll: { source: 'server', total: 3 } },
          reroll: true,
        },
        { current: { key: 'held-two', rollValue: 2 }, replacement: null, reroll: false },
      ],
    },
  };

  const response = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/d24ac091-af57-47b8-9a1f-003cf4f274b9/apply?locale=en`,
    payload: { draft },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(improvementCalls[0].input.draft, draft);

  await app.close();
});

test('POST /:id/improvements/:improvementId/apply rejects fields from another improvement variant', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/d24ac091-af57-47b8-9a1f-003cf4f274b9/apply?locale=en`,
    payload: {
      draft: {
        ...defaultImprovementDraft(),
        debris: {
          roll: { source: 'table', total: 1 },
          kind: 'nothing',
          silver: { source: 'table', total: 3 },
          amount: 3,
        },
      },
    },
  });

  assert.equal(response.statusCode, 400);
  assert.deepEqual(improvementCalls, []);

  await app.close();
});

test('Getting Better routes forward Owlbear character access headers to the improvement service', async () => {
  resetState();
  currentSession = { user: { id: 'user-1' } };
  const app = await buildApp();
  const headers = {
    'x-obr-room-id': 'room-42',
    'x-obr-player-id': 'player-7',
    'x-obr-connection-id': 'conn-9',
  };
  const expectedObrAccess = {
    roomId: 'room-42',
    playerId: 'player-7',
    connectionId: 'conn-9',
  };

  const previewRes = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/preview?locale=en`,
    headers,
  });
  assert.equal(previewRes.statusCode, 200);

  const rerollRes = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/d24ac091-af57-47b8-9a1f-003cf4f274b9/reroll/hp?locale=en`,
    headers,
  });
  assert.equal(rerollRes.statusCode, 200);

  const applyRes = await app.inject({
    method: 'POST',
    url: `/${generatedCharacterId}/improvements/d24ac091-af57-47b8-9a1f-003cf4f274b9/apply?locale=en`,
    headers,
    payload: { draft: defaultImprovementDraft() },
  });
  assert.equal(applyRes.statusCode, 200);

  assert.equal(improvementCalls.length, 3);
  for (const call of improvementCalls) {
    assert.deepEqual(call.input.obrAccess, expectedObrAccess);
  }

  await app.close();
});
