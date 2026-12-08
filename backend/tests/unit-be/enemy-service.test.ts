import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEnemyService,
  type EnemyServiceDeps,
} from '../../src/services/enemy-service.js';

const ROOM = 'room-1';
const PARTY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHARACTER_ID = '11111111-1111-4111-8111-111111111111';
const ENEMY_ID = '22222222-2222-4222-8222-222222222222';
const PARTY = { id: PARTY_ID, ownerUserId: 'gm-1' };

const enemyRow = {
  id: ENEMY_ID,
  partyId: PARTY_ID,
  name: 'Goblin',
  type: '',
  habitat: '',
  description: 'GM note',
  playerDescription: 'Player note',
  currentHealth: 4,
  maxHealth: 8,
  morale: 7,
  armorDie: '',
  armorDescription: '',
  attacks: [],
  specials: [],
  loot: [],
  statuses: [{ id: 'h', percent: 100, label: 'Healthy' }],
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const body = {
  name: 'Goblin',
  description: 'GM note',
  playerDescription: 'Player note',
  currentHealth: 4,
  maxHealth: 8,
  morale: 7,
  statuses: [{ id: 'h', percent: 100, label: 'Healthy' }],
};

type HarnessOptions = {
  party?: { id: string; ownerUserId: string } | null;
  characterVisible?: boolean;
  enemyRepository?: Partial<EnemyServiceDeps['enemyRepository']>;
};

function makeHarness(options: HarnessOptions = {}) {
  const repoCalls: string[] = [];
  const loggedErrors: unknown[] = [];
  const party = options.party === undefined ? PARTY : options.party;
  const characterVisible = options.characterVisible ?? true;

  const deps: EnemyServiceDeps = {
    partyRepository: {
      getPartyByObrRoomId: async () => party as never,
    },
    isCharacterVisibleInObrRoom: async () => characterVisible,
    enemyRepository: {
      listByParty: async () => {
        repoCalls.push('list');
        return [enemyRow] as never;
      },
      create: async () => {
        repoCalls.push('create');
        return enemyRow as never;
      },
      update: async () => {
        repoCalls.push('update');
        return enemyRow as never;
      },
      setHealth: async () => {
        repoCalls.push('setHealth');
        return enemyRow as never;
      },
      delete: async () => {
        repoCalls.push('delete');
        return 1;
      },
      ...options.enemyRepository,
    },
  };

  const log = {
    error: (err: unknown) => {
      loggedErrors.push(err);
    },
  };

  return {
    service: createEnemyService(log, deps),
    repoCalls,
    loggedErrors,
  };
}

test('listForOwner returns full enemies to any caller who knows the room', async () => {
  const { service, repoCalls } = makeHarness();
  const res = await service.listForOwner({ roomId: ROOM });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.value[0].morale, 7);
  }
  assert.deepEqual(repoCalls, ['list']);
});

test('listForOwner 404s when no room party exists and 400s on blank roomId', async () => {
  const missing = await makeHarness({ party: null }).service.listForOwner({
    roomId: ROOM,
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.error.statusCode, 404);
    assert.equal(missing.error.code, 'PARTY_NOT_FOUND');
  }

  const blank = await makeHarness().service.listForOwner({ roomId: '   ' });
  assert.equal(blank.ok, false);
  if (!blank.ok) {
    assert.equal(blank.error.statusCode, 400);
    assert.equal(blank.error.code, 'INVALID_OBR_ROOM_ID');
  }
});

test('listCardsForPlayer returns safe cards when characterId is bound to the room', async () => {
  const { service } = makeHarness({ characterVisible: true });
  const res = await service.listCardsForPlayer({
    roomId: ROOM,
    characterId: CHARACTER_ID,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    const card = res.value[0] as unknown as Record<string, unknown>;
    assert.equal('description' in card, false);
    assert.equal(card.playerDescription, 'Player note');
    assert.equal('morale' in card, false);
    assert.equal('loot' in card, false);
    assert.equal(card.statusLabel, 'Healthy');
  }
});

test('listCardsForPlayer returns [] when the character is not bound to the room', async () => {
  const { service } = makeHarness({ characterVisible: false });
  const res = await service.listCardsForPlayer({
    roomId: ROOM,
    characterId: CHARACTER_ID,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.value, []);
  }
});

test('listCardsForPlayer returns safe cards when characterId has a durable room binding', async () => {
  const { service } = makeHarness({ characterVisible: true });
  const res = await service.listCardsForPlayer({
    roomId: ROOM,
    characterId: CHARACTER_ID,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    const card = res.value[0] as unknown as Record<string, unknown>;
    assert.equal(card.playerDescription, 'Player note');
    assert.equal('description' in card, false);
  }
});

test('create writes when the room party exists', async () => {
  const { service, repoCalls } = makeHarness();
  const res = await service.create({ roomId: ROOM, body });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.value.name, 'Goblin');
  }
  assert.deepEqual(repoCalls, ['create']);
});

test('update and remove validate enemyId UUIDs and return 404 when missing', async () => {
  const invalidUpdate = await makeHarness().service.update({
    roomId: ROOM,
    enemyId: 'not-a-uuid',
    body,
  });
  assert.equal(invalidUpdate.ok, false);
  if (!invalidUpdate.ok) {
    assert.equal(invalidUpdate.error.statusCode, 400);
    assert.equal(invalidUpdate.error.code, 'INVALID_ENEMY_ID');
  }

  const missingUpdate = await makeHarness({
    enemyRepository: { update: async () => null },
  }).service.update({ roomId: ROOM, enemyId: ENEMY_ID, body });
  assert.equal(missingUpdate.ok, false);
  if (!missingUpdate.ok) {
    assert.equal(missingUpdate.error.statusCode, 404);
    assert.equal(missingUpdate.error.code, 'ENEMY_NOT_FOUND');
  }

  const missingDelete = await makeHarness({
    enemyRepository: { delete: async () => 0 },
  }).service.remove({ roomId: ROOM, enemyId: ENEMY_ID });
  assert.equal(missingDelete.ok, false);
  if (!missingDelete.ok) {
    assert.equal(missingDelete.error.statusCode, 404);
    assert.equal(missingDelete.error.code, 'ENEMY_NOT_FOUND');
  }
});

test('setHealth clamps and writes for the room', async () => {
  let writtenHealth: number | null = null;
  const { service } = makeHarness({
    enemyRepository: {
      setHealth: async (_id, _partyId, currentHealth) => {
        writtenHealth = currentHealth;
        return enemyRow as never;
      },
    },
  });
  const res = await service.setHealth({
    roomId: ROOM,
    enemyId: ENEMY_ID,
    currentHealth: 1500,
  });
  assert.equal(res.ok, true);
  assert.equal(writtenHealth, 999);
});

test('enemy mutations are gated by the room party only (room-trust by design)', async () => {
  const { service } = makeHarness();
  const res = await service.create({ roomId: ROOM, body });
  assert.equal(res.ok, true);
});

test('repository failures are logged and mapped to 500 service errors', async () => {
  const { service, loggedErrors } = makeHarness({
    enemyRepository: {
      listByParty: async () => {
        throw new Error('db down');
      },
    },
  });
  const res = await service.listForOwner({ roomId: ROOM });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.error.statusCode, 500);
    assert.equal(res.error.code, 'ENEMY_LIST_FAILED');
  }
  assert.equal(loggedErrors.length, 1);
});
