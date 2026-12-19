import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import { randomSectionSeeds } from '../../src/adapters/seed-source.js';

const VALID_ID = '11111111-1111-4111-8111-111111111111';
const PARTY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

// ---- Mutable mock state ----
type OwnerRow = { userId: string | null } | null;
type Insert = {
  partyId?: string;
  data: Record<string, unknown>;
  obrBinding?: { roomId: string; playerId: string };
  replaceUserId?: string;
};

const state = {
  ownerRow: null as OwnerRow,
  accessRow: null as Record<string, unknown> | null,
  presenceRow: null as { presence: number } | null,
  partyIdRow: null as { partyId: string | null } | null,
  notificationLookupError: null as Error | null,
  notificationPublishError: null as Error | null,
  deleteResult: { count: 1 },
  countValue: 0,
  listRows: [] as Array<Record<string, unknown>>,
  classNameMap: new Map<number, string>(),
  classNameMapCalls: [] as Array<{ classIds: number[]; locale: string }>,
  scope: { classIds: [1, 2, 3, 4, 5, 6], acceptedClassIds: [1, 2, 3, 4, 5, 6], classlessEnabled: true, party: null } as
    | { classIds: number[]; acceptedClassIds: number[]; classlessEnabled: boolean; party: null | { id: string; ownerUserId: string } }
    | { gone: true },
  scopeCalls: [] as Array<{ kind: string; inviteToken?: string; obrRoomId?: string }>,
  inserts: [] as Insert[],
  transactionRooms: [] as Array<string | undefined>,
  partyFull: false,
  seatCalls: [] as Array<Record<string, unknown>>,
  giveUpCalls: [] as Array<{ partyId: string; characterId: string; reason: string }>,
  giveUpResult: true,
  updateError: null as unknown,
  updateOutcome: 'saved' as 'saved' | 'missing' | 'stale' | 'replayed',
  updateGuards: [] as Array<{ expectedUpdatedAt?: Date; saveId?: string } | undefined>,
  generateError: null as unknown,
  fullError: null as unknown,
  countError: null as unknown,
  listError: null as unknown,
  deleteError: null as unknown,
  deleteOthersError: null as unknown,
  deleteOthersResult: { count: 0 },
  deleteOthersCalls: [] as Array<{ userId: string; keepId: string }>,
  obrAccessAllowed: false,
  obrAccessCalls: [] as Array<{
    characterId: string;
    context: unknown;
  }>,
  userHasCharactersResult: false,
  generatedId: 'generated-id',
  fullResult: { id: VALID_ID, name: 'Hero' } as Record<string, unknown> | null,
  updateCalls: [] as Array<{ id: string; data: unknown }>,
  /** Scvm created in a party, as the transaction wrote them. */
  get memberCalls() {
    return this.inserts.filter((i) => i.partyId);
  },
  /** Scvm bound to an Owlbear player outside a party. */
  get roomCreateCalls() {
    return this.inserts.filter((i) => !i.partyId && i.obrBinding);
  },
  /** Scvm confirmed from a draft on their own. */
  get createFromDraftCalls() {
    return this.inserts
      .filter((i) => !i.partyId && !i.obrBinding && 'fromDraft' in i.data)
      .map((i) => ({ draft: i.data.fromDraft, userId: i.data.userId }));
  },
  /** Scvm rolled at random on their own. */
  get generateCalls() {
    return this.inserts
      .filter((i) => !i.partyId && !i.obrBinding && 'fromRandom' in i.data)
      .map((i) => ({ classId: i.data.fromRandom, userId: i.data.userId }));
  },
  fullReads: 0,
  hydrateCalls: 0,
};

function resetState(): void {
  state.ownerRow = { userId: 'user-1' };
  state.accessRow = null;
  state.presenceRow = { presence: 10 };
  state.partyIdRow = { partyId: null };
  state.notificationLookupError = null;
  state.notificationPublishError = null;
  state.deleteResult = { count: 1 };
  state.countValue = 0;
  state.listRows = [];
  state.classNameMap = new Map();
  state.classNameMapCalls = [];
  state.scope = { classIds: [1, 2, 3, 4, 5, 6], acceptedClassIds: [1, 2, 3, 4, 5, 6], classlessEnabled: true, party: null };
  state.scopeCalls = [];
  state.inserts = [];
  state.transactionRooms = [];
  state.partyFull = false;
  state.seatCalls = [];
  state.giveUpCalls = [];
  state.giveUpResult = true;
  state.updateError = null;
  state.updateOutcome = 'saved';
  state.updateGuards = [];
  state.generateError = null;
  state.fullError = null;
  state.countError = null;
  state.listError = null;
  state.deleteError = null;
  state.deleteOthersError = null;
  state.deleteOthersResult = { count: 0 };
  state.deleteOthersCalls = [];
  state.obrAccessAllowed = false;
  state.obrAccessCalls = [];
  state.userHasCharactersResult = false;
  state.generatedId = 'generated-id';
  state.fullResult = { id: VALID_ID, name: 'Hero' };
  state.updateCalls = [];
  state.fullReads = 0;
  state.hydrateCalls = 0;
}

mock.module('../../src/repositories/character-repository.js', {
  namedExports: {
    characterRepository: {
      getOwnerId: async () => state.ownerRow,
      getPartyAccessContext: async () => {
        if (state.accessRow !== null) {
          return state.accessRow;
        }
        if (!state.ownerRow) {
          return null;
        }
        return {
          userId: state.ownerRow.userId,
          sessionId: null,
          partyId: state.partyIdRow?.partyId ?? null,
          party: null,
        };
      },
      getPresence: async () => state.presenceRow,
      getPartyId: async () => state.partyIdRow,
      getUpdateAudiences: async (characterIds: string[]) => {
        if (state.notificationLookupError) {
          throw state.notificationLookupError;
        }
        return characterIds.map(characterId => ({ characterId, partyIds: state.partyIdRow?.partyId ? [state.partyIdRow.partyId] : [] }));
      },
      update: async (id: string, data: unknown, guard?: { expectedUpdatedAt?: Date; saveId?: string }) => {
        state.updateCalls.push({ id, data });
        state.updateGuards.push(guard);
        if (state.updateError) {
          throw state.updateError;
        }
        return state.updateOutcome;
      },
      deleteById: async () => {
        if (state.deleteError) {
          throw state.deleteError;
        }
        return state.deleteResult;
      },
      deleteOthersForUser: async (userId: string, keepId: string) => {
        state.deleteOthersCalls.push({ userId, keepId });
        if (state.deleteOthersError) {
          throw state.deleteOthersError;
        }
        return state.deleteOthersResult;
      },
      userHasCharacters: async () => state.userHasCharactersResult,
      transaction: async (
        work: (ops: unknown) => Promise<unknown>,
        options?: { roomId?: string }
      ) => {
        state.transactionRooms.push(options?.roomId);
        const insert: Partial<Insert> = {};
        const result = await work({
          deleteCharactersOf: async (userId: string) => {
            insert.replaceUserId = userId;
          },
          createCharacter: async (data: Record<string, unknown>) => {
            if (state.generateError) {
              throw state.generateError;
            }
            insert.data = data;
            return state.generatedId;
          },
          bindObrPlayer: async (obrBinding: { roomId: string; playerId: string }) => {
            insert.obrBinding = obrBinding;
          },
        });
        if (insert.data) {
          state.inserts.push(insert as Insert);
        }
        return result;
      },
      count: async () => {
        if (state.countError) {
          throw state.countError;
        }
        return state.countValue;
      },
      listSummariesByUser: async () => {
        if (state.listError) {
          throw state.listError;
        }
        return state.listRows;
      },
      getClassNameMap: async (classIds: number[], locale: string) => {
        state.classNameMapCalls.push({ classIds, locale });
        return state.classNameMap;
      },
    },
  },
});

// Seats are the membership module's job (party-membership.test.ts); this stub
// records a forge into a party as an insert, the way the transaction fake does.
mock.module('../../src/services/party-membership.js', {
  namedExports: {
    ownerCannotJoin: (party: { ownerUserId: string }, userId: string | null) =>
      userId && party.ownerUserId === userId
        ? { statusCode: 403, code: 'PARTY_OWNER_CANNOT_JOIN', message: 'A game master cannot join their own party' }
        : null,
    createPartyMembership: () => ({
      takeSeat: async (input: {
        partyId: string;
        userId: string | null;
        create: Record<string, unknown>;
        obrBinding?: { roomId: string; playerId: string };
        replacingGuest?: string;
      }) => {
        state.seatCalls.push(input);
        if (state.generateError) {
          throw state.generateError;
        }
        if (state.partyFull) {
          return { ok: false, error: { statusCode: 409, code: 'PARTY_FULL', message: 'This party is full' } };
        }
        state.inserts.push({
          partyId: input.partyId,
          data: input.create,
          ...(input.obrBinding ? { obrBinding: input.obrBinding } : {}),
          ...(input.replacingGuest ? { replaceUserId: input.replacingGuest } : {}),
        });
        return { ok: true, value: 'member-id' };
      },
      giveUpSeat: async (input: { partyId: string; characterId: string; reason: string }) => {
        state.giveUpCalls.push(input);
        if (state.deleteError) {
          throw state.deleteError;
        }
        return state.giveUpResult;
      },
    }),
  },
});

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
      state.scopeCalls.push(scope);
      if ('gone' in state.scope) {
        return { ok: false, error: { statusCode: 410, code: 'PARTY_INVITE_INVALID', message: 'gone' } };
      }
      return { ok: true, value: state.scope };
    },
  },
});

mock.module('../../src/services/character-generation.js', {
  namedExports: {
    randomCharacterCreateData: async (classId: number, _roller: unknown, userId?: string) => ({ fromRandom: classId, userId }),
    characterCreateDataFromDraft: async (draft: unknown, userId: string) => ({ fromDraft: draft, userId }),
  },
});

mock.module('../../src/services/get-character-full.js', {
  namedExports: {
    getCharacterFull: async () => {
      state.fullReads++;
      if (state.fullError) {
        throw state.fullError;
      }
      return state.fullResult;
    },
  },
});

mock.module('../../src/services/inventory-uses.js', {
  namedExports: {
    hydrateInventoryUses: async (items: unknown[]) => {
      state.hydrateCalls++;
      return items;
    },
  },
});

mock.module('../../src/services/obr-character-access-service.js', {
  namedExports: {
    hasObrPlayerCharacterAccess: async (
      characterId: string,
      context: unknown
    ) => {
      state.obrAccessCalls.push({ characterId, context });
      return state.obrAccessAllowed;
    },
  },
});

const { createCharacterService } = await import('../../src/services/character-service.js');

const noopLog = { error: () => {} };
const service = () => createCharacterService(noopLog);
const publishedEvents: Array<{
  partyId: string;
  event: { type: string; [key: string]: unknown };
}> = [];
const serviceWithBus = (log = noopLog) =>
  createCharacterService(log, {
    publish: (
      partyId: string,
      event: { type: string; [key: string]: unknown }
    ) => {
      if (state.notificationPublishError) {
        throw state.notificationPublishError;
      }
      publishedEvents.push({ partyId, event });
    },
    subscribe: () => () => {},
  });
const session = (id: string | null) => (id ? { user: { id } } : null);
const guestSession = (id: string) => ({ user: { id, isAnonymous: true } });

beforeEach(() => {
  resetState();
  publishedEvents.length = 0;
});

// ---- generate ----
test('generate requires a session', async () => {
  const r = await service().generate({ session: null, locale: 'en' });
  assert.equal(r.ok, false);
  assert.equal((r as { error: { statusCode: number; code: string } }).error.statusCode, 401);
  assert.equal(state.generateCalls.length, 0);
});

test('generate binds ownership at creation and returns the full character', async () => {
  const r = await service().generate({ session: session('user-1'), classId: 2, locale: 'pl' });
  assert.equal(r.ok, true);
  assert.deepEqual(state.generateCalls, [{ classId: 2, userId: 'user-1' }]);
  assert.deepEqual(state.createFromDraftCalls, []);
  assert.deepEqual((r as { value: unknown }).value, state.fullResult);
});

test('a roll without a class picks from the pool it was handed', async () => {
  state.scope = { classIds: [4], acceptedClassIds: [4], classlessEnabled: true, party: null };

  const r = await service().generate({ session: session('user-1'), locale: 'en' });

  assert.equal(r.ok, true);
  assert.deepEqual(state.generateCalls, [{ classId: 4, userId: 'user-1' }]);
});

test('a roll from an empty pool creates nothing', async () => {
  state.scope = { classIds: [], acceptedClassIds: [], classlessEnabled: true, party: null };

  const r = await service().generate({ session: session('user-1'), locale: 'en' });

  assert.equal((r as any).error.code, 'CLASS_NOT_AVAILABLE');
  assert.deepEqual(state.inserts, []);
});

test('generate with a draft rebuilds from seeds and persists via createCharacterFromDraft', async () => {
  const seeds = randomSectionSeeds();
  const draft = { classId: 1, classless: false, seeds };

  const result = await service().generate({
    session: session('user-1'),
    draft,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.generateCalls, []);
  assert.deepEqual(state.createFromDraftCalls, [{ draft, userId: 'user-1' }]);
});

test('generate with an incomplete classless draft returns 400', async () => {
  const result = await service().generate({
    session: session('user-1'),
    draft: {
      classId: null,
      classless: true,
      seeds: randomSectionSeeds(),
      dropLowestAbilities: ['strength'],
    },
    locale: 'en',
  });

  assert.equal(result.ok, false);
  assert.equal((result as any).error.statusCode, 400);
  assert.equal((result as any).error.code, 'CLASSLESS_STATS_INCOMPLETE');
  assert.deepEqual(state.createFromDraftCalls, []);
});

test('generate with a complete classless draft persists via createCharacterFromDraft', async () => {
  const seeds = randomSectionSeeds();
  const draft = {
    classId: null,
    classless: true,
    seeds,
    dropLowestAbilities: ['strength', 'presence'] as const,
  };

  const result = await service().generate({
    session: session('user-1'),
    draft,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.generateCalls, []);
  assert.deepEqual(state.createFromDraftCalls, [{ draft, userId: 'user-1' }]);
});

test('generate with a draft rejects a class outside the scope with 409', async () => {
  const result = await service().generate({
    session: session('user-1'),
    draft: { classId: 42, classless: false, seeds: randomSectionSeeds() },
    locale: 'en',
  });

  assert.equal(result.ok, false);
  assert.equal((result as any).error.code, 'CLASS_NOT_AVAILABLE');
  assert.deepEqual(state.createFromDraftCalls, []);
});

const partyScope = () => ({
  classIds: [1, 7], acceptedClassIds: [1, 7],
  classlessEnabled: true,
  party: { id: 'party-1', ownerUserId: 'gm-1' },
});

test('generate with an invite creates the scvm inside its party in one step', async () => {
  state.scope = partyScope();
  const draft = { classId: 7, classless: false, seeds: randomSectionSeeds() };

  const result = await serviceWithBus().generate({
    session: session('user-1'),
    inviteToken: 'invite-1',
    draft,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.scopeCalls, [{ kind: 'invite', inviteToken: 'invite-1' }]);
  assert.deepEqual(state.memberCalls, [
    { partyId: 'party-1', data: { fromDraft: draft, userId: 'user-1' } },
  ]);
  assert.deepEqual(state.createFromDraftCalls, []);
  assert.deepEqual(state.seatCalls, [
    {
      partyId: 'party-1',
      userId: 'user-1',
      create: { fromDraft: draft, userId: 'user-1' },
      obrBinding: undefined,
      replacingGuest: undefined,
    },
  ]);
  // The character.joined event comes from the membership module.
  assert.deepEqual(publishedEvents, []);
});


test('generate binds a room-scoped forge to its Owlbear player in the party transaction', async () => {
  state.scope = partyScope();
  const draft = { classId: 7, classless: false, seeds: randomSectionSeeds() };

  const result = await service().generate({
    session: session('user-1'),
    obrRoomId: 'obr-room-1',
    obrPlayerId: 'obr-player-1',
    draft,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.memberCalls, [
    {
      partyId: 'party-1',
      data: { fromDraft: draft, userId: 'user-1' },
      obrBinding: { roomId: 'obr-room-1', playerId: 'obr-player-1' },
    },
  ]);
});
test('a room roll creates, joins, and binds in one transaction', async () => {
  state.scope = partyScope();

  const result = await service().generate({
    session: session('user-1'),
    obrRoomId: 'obr-room-1',
    obrPlayerId: 'obr-player-1',
    classId: 7,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.memberCalls, [{
    partyId: 'party-1',
    data: { fromRandom: 7, userId: 'user-1' },
    obrBinding: { roomId: 'obr-room-1', playerId: 'obr-player-1' },
  }]);
});

test('a room roll without a party binds a Book Class scvm', async () => {
  const result = await service().generate({
    session: session('user-1'),
    obrRoomId: 'obr-room-1',
    obrPlayerId: 'obr-player-1',
    classId: 1,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.roomCreateCalls, [{
    data: { fromRandom: 1, userId: 'user-1' },
    obrBinding: { roomId: 'obr-room-1', playerId: 'obr-player-1' },
  }]);
});

test('a guest room roll without a party replaces the old scvm inside the room transaction', async () => {
  const result = await service().generate({
    session: guestSession('guest-1'),
    obrRoomId: 'obr-room-1',
    obrPlayerId: 'obr-player-1',
    classId: 1,
    replace: true,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.scopeCalls, [{ kind: 'obrRoom', obrRoomId: 'obr-room-1' }]);
  assert.deepEqual(state.roomCreateCalls, [{
    data: { fromRandom: 1, userId: 'guest-1' },
    obrBinding: { roomId: 'obr-room-1', playerId: 'obr-player-1' },
    replaceUserId: 'guest-1',
  }]);
  assert.deepEqual(state.deleteOthersCalls, []);
});

test('an invite destination ignores Owlbear room/player query parameters', async () => {
  state.scope = partyScope();
  const draft = { classId: 7, classless: false, seeds: randomSectionSeeds() };

  const result = await service().generate({
    session: session('user-1'),
    inviteToken: 'invite-1',
    obrRoomId: 'obr-room-1',
    obrPlayerId: 'obr-player-1',
    draft,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.scopeCalls, [{ kind: 'invite', inviteToken: 'invite-1' }]);
  assert.equal(state.seatCalls[0]?.obrBinding, undefined);
});

test('a linked room without an Owlbear player requires a draft and writes nothing on blind roll', async () => {
  state.scope = partyScope();

  const result = await service().generate({
    session: session('user-1'),
    obrRoomId: 'obr-room-1',
    classId: 7,
    locale: 'en',
  });

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.error.statusCode, 400);
    assert.equal(result.error.code, 'DRAFT_REQUIRED');
  }
  assert.deepEqual(state.scopeCalls, [{ kind: 'obrRoom', obrRoomId: 'obr-room-1' }]);
  assert.deepEqual(state.generateCalls, []);
  assert.deepEqual(state.memberCalls, []);
  assert.deepEqual(state.seatCalls, []);
  assert.deepEqual(state.roomCreateCalls, []);
});

test('a guest room roll replaces the old scvm inside the party transaction', async () => {
  state.scope = partyScope();

  const result = await service().generate({
    session: guestSession('guest-1'),
    obrRoomId: 'obr-room-1',
    obrPlayerId: 'obr-player-1',
    classId: 7,
    replace: true,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.equal(state.memberCalls[0]?.replaceUserId, 'guest-1');
  assert.deepEqual(state.deleteOthersCalls, []);
});

test('a full room party creates no direct roll', async () => {
  state.scope = partyScope();
  state.partyFull = true;

  const result = await service().generate({
    session: session('user-1'),
    obrRoomId: 'obr-room-1',
    obrPlayerId: 'obr-player-1',
    classId: 7,
    locale: 'en',
  });

  assert.equal(result.ok, false);
  assert.equal((result as any).error.code, 'PARTY_FULL');
  assert.deepEqual(state.roomCreateCalls, []);
});
test('a draft rolled on a version the GM has since replaced still joins on that version', async () => {
  state.scope = {
    classIds: [11],
    acceptedClassIds: [10, 11],
    classlessEnabled: true,
    party: { id: 'party-1', ownerUserId: 'gm-1' },
  };
  const draft = { classId: 10, classless: false, seeds: randomSectionSeeds() };

  const result = await service().generate({
    session: session('user-1'),
    inviteToken: 'invite-1',
    draft,
    locale: 'en',
  });

  assert.equal(result.ok, true);
  assert.deepEqual(state.memberCalls.map((call) => call.data), [{ fromDraft: draft, userId: 'user-1' }]);
});

test('a full party creates nothing', async () => {
  state.scope = partyScope();
  state.partyFull = true;

  const result = await service().generate({
    session: session('user-1'),
    inviteToken: 'invite-1',
    draft: { classId: 1, classless: false, seeds: randomSectionSeeds() },
    locale: 'en',
  });

  assert.equal(result.ok, false);
  assert.equal((result as any).error.code, 'PARTY_FULL');
  assert.deepEqual(state.createFromDraftCalls, []);
});

test('a rotated invite creates nothing', async () => {
  state.scope = { gone: true };

  const result = await service().generate({
    session: session('user-1'),
    inviteToken: 'rotated',
    draft: { classId: 1, classless: false, seeds: randomSectionSeeds() },
    locale: 'en',
  });

  assert.equal(result.ok, false);
  assert.equal((result as any).error.statusCode, 410);
  assert.deepEqual(state.memberCalls, []);
});

test('a class switched off mid-forge is re-checked on confirm and creates nothing', async () => {
  state.scope = partyScope();

  const result = await service().generate({
    session: session('user-1'),
    inviteToken: 'invite-1',
    draft: { classId: 3, classless: false, seeds: randomSectionSeeds() },
    locale: 'en',
  });

  assert.equal(result.ok, false);
  assert.equal((result as any).error.code, 'CLASS_NOT_AVAILABLE');
  assert.deepEqual(state.memberCalls, []);
});

test('a GM cannot forge into their own party', async () => {
  state.scope = partyScope();

  const result = await service().generate({
    session: session('gm-1'),
    inviteToken: 'invite-1',
    draft: { classId: 1, classless: false, seeds: randomSectionSeeds() },
    locale: 'en',
  });

  assert.equal(result.ok, false);
  assert.equal((result as any).error.code, 'PARTY_OWNER_CANNOT_JOIN');
  assert.deepEqual(state.memberCalls, []);
  assert.deepEqual(state.seatCalls, []);
});

test("the GM refusal comes before the forge's draft is checked", async () => {
  state.scope = partyScope();

  const result = await service().generate({
    session: session('gm-1'),
    inviteToken: 'invite-1',
    draft: { classId: null, classless: true, dropLowestAbilities: [], seeds: randomSectionSeeds() },
    locale: 'en',
  });

  assert.equal((result as any).error.statusCode, 403);
  assert.equal((result as any).error.code, 'PARTY_OWNER_CANNOT_JOIN');
});

test('joining a party needs a forged draft, not a blind roll', async () => {
  state.scope = partyScope();

  const result = await service().generate({
    session: session('user-1'),
    inviteToken: 'invite-1',
    locale: 'en',
  });

  assert.equal(result.ok, false);
  assert.equal((result as any).error.statusCode, 400);
  assert.deepEqual(state.generateCalls, []);
  assert.deepEqual(state.memberCalls, []);
});

test('generate returns 409 when a guest already owns a scvm and did not opt into replacing', async () => {
  state.userHasCharactersResult = true;
  const r = await service().generate({ session: guestSession('guest-1'), classId: 2, locale: 'en' });
  assert.equal(r.ok, false);
  assert.equal((r as any).error.statusCode, 409);
  assert.equal((r as any).error.code, 'SCVM_ALREADY_EXISTS');
  // Conflict is decided before any write.
  assert.deepEqual(state.generateCalls, []);
  assert.deepEqual(state.deleteOthersCalls, []);
});

test('generate lets a guest forge their first scvm (no existing, no replace)', async () => {
  state.userHasCharactersResult = false;
  const r = await service().generate({ session: guestSession('guest-1'), classId: 2, locale: 'en' });
  assert.equal(r.ok, true);
  assert.equal(state.generateCalls.length, 1);
  assert.deepEqual(state.deleteOthersCalls, []);
});

test('generate replaces a guest\'s scvm when replace is opted in (create first, then prune)', async () => {
  state.userHasCharactersResult = true;
  state.generatedId = 'new-guest-char';
  const r = await service().generate({
    session: guestSession('guest-1'),
    classId: 2,
    replace: true,
    locale: 'en',
  });
  assert.equal(r.ok, true);
  assert.equal(state.generateCalls.length, 1);
  assert.deepEqual(state.deleteOthersCalls, [
    { userId: 'guest-1', keepId: 'new-guest-char' },
  ]);
});

test('generate never blocks or prunes an authenticated account (keeps the full roster)', async () => {
  state.userHasCharactersResult = true;
  const r = await service().generate({ session: session('user-1'), classId: 2, locale: 'en' });
  assert.equal(r.ok, true);
  assert.deepEqual(state.deleteOthersCalls, []);
});

test('generate still succeeds for a guest when pruning the prior scvm fails', async () => {
  state.userHasCharactersResult = true;
  state.deleteOthersError = new Error('prune boom');
  const r = await service().generate({ session: guestSession('guest-1'), replace: true, locale: 'en' });
  assert.equal(r.ok, true);
  assert.deepEqual((r as { value: unknown }).value, state.fullResult);
});

test('generate fails 500 when the generated character cannot be fetched', async () => {
  state.fullResult = null;
  const r = await service().generate({ session: session('user-1'), locale: 'en' });
  assert.equal(r.ok, false);
  assert.equal((r as any).error.statusCode, 500);
  assert.equal((r as any).error.code, 'CHARACTER_GENERATION_FETCH_FAILED');
});

// ---- ownership matrix (via getById) ----
test('getById rejects an invalid UUID with 400', async () => {
  const r = await service().getById({ id: 'not-a-uuid', session: session('user-1'), locale: 'en' });
  assert.equal(r.ok, false);
  assert.equal((r as any).error.code, 'INVALID_CHARACTER_ID');
});

test('getById requires a session', async () => {
  const r = await service().getById({ id: VALID_ID, session: null, locale: 'en' });
  assert.equal((r as any).error.statusCode, 401);
});

test('getById returns 404 when the character does not exist', async () => {
  state.ownerRow = null;
  const r = await service().getById({ id: VALID_ID, session: session('user-1'), locale: 'en' });
  assert.equal((r as any).error.statusCode, 404);
  assert.equal((r as any).error.code, 'CHARACTER_NOT_FOUND');
});

test('getById returns 403 when the session does not own the character', async () => {
  state.ownerRow = { userId: 'someone-else' };
  const r = await service().getById({ id: VALID_ID, session: session('user-1'), locale: 'en' });
  assert.equal((r as any).error.statusCode, 403);
  assert.equal((r as any).error.code, 'CHARACTER_ACCESS_DENIED');
});

test('getById returns the character for its owner', async () => {
  const r = await service().getById({ id: VALID_ID, session: session('user-1'), locale: 'en' });
  assert.equal(r.ok, true);
  assert.deepEqual((r as any).value, {
    ...state.fullResult,
    viewerAccess: 'owner',
  });
});

test('getById returns an owner-capable view for an OBR-assigned player', async () => {
  state.ownerRow = { userId: 'gm-1' };
  state.obrAccessAllowed = true;
  const obrAccess = { roomId: 'room-1', playerId: 'player-1' };

  const r = await service().getById({
    id: VALID_ID,
    session: guestSession('guest-1'),
    locale: 'en',
    obrAccess,
  });

  assert.equal(r.ok, true);
  assert.equal((r as any).value.viewerAccess, 'owner');
  assert.deepEqual(state.obrAccessCalls, [
    { characterId: VALID_ID, context: obrAccess },
  ]);
});

test('getById returns a read-only party view for the party GM', async () => {
  state.accessRow = {
    userId: 'player-1',
    sessionId: null,
    partyId: PARTY_ID,
    party: {
      ownerUserId: 'gm-1',
      members: [{ userId: 'player-1', sessionId: null }],
    },
  };

  const r = await service().getById({
    id: VALID_ID,
    session: session('gm-1'),
    locale: 'en',
  });

  assert.equal(r.ok, true);
  assert.equal((r as any).value.viewerAccess, 'party');
});

test('getById returns a read-only party view for another party member', async () => {
  state.accessRow = {
    userId: 'player-1',
    sessionId: null,
    partyId: PARTY_ID,
    party: {
      ownerUserId: 'gm-1',
      members: [
        { userId: 'player-1', sessionId: null },
        { userId: 'player-2', sessionId: null },
      ],
    },
  };

  const r = await service().getById({
    id: VALID_ID,
    session: session('player-2'),
    locale: 'en',
  });

  assert.equal(r.ok, true);
  assert.equal((r as any).value.viewerAccess, 'party');
});

// ---- update ----
test('update rejects an empty patch with 400', async () => {
  const r = await service().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { unknownField: 1 },
    rawLocale: 'en',
  });
  assert.equal((r as any).error.code, 'EMPTY_CHARACTER_UPDATE');
  assert.equal(state.updateCalls.length, 0);
});

test('update hydrates inventory uses and persists', async () => {
  const r = await service().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { equipment: [{ key: 'weapons.sword', name: 'Sword' }] },
    rawLocale: 'en',
  });
  assert.equal(r.ok, true);
  assert.equal(state.hydrateCalls, 1);
  assert.equal(state.fullReads, 1);
  assert.equal(state.updateCalls.length, 1);
});

test('update preserves plain punctuation instead of html-encoding saved text', async () => {
  const r = await service().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { notes: "It's quite obnoxious really" },
    rawLocale: 'en',
  });

  assert.equal(r.ok, true);
  assert.deepEqual(state.updateCalls[0], {
    id: VALID_ID,
    data: { notes: "It's quite obnoxious really" },
  });
});

test('update publishes changed fields when the character belongs to a party', async () => {
  state.partyIdRow = { partyId: PARTY_ID };
  const r = await serviceWithBus().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { name: 'Hero II', currentHp: 3 },
    rawLocale: 'en',
  });

  assert.equal(r.ok, true);
  assert.deepEqual(publishedEvents, [
    {
      partyId: PARTY_ID,
      event: {
        type: 'character.updated',
        characterId: VALID_ID,
        fields: ['name', 'currentHp'],
      },
    },
  ]);
});

for (const failure of ['audience lookup', 'publish'] as const) {
  test(`a committed HP save stays successful when notification ${failure} fails`, async () => {
    state.partyIdRow = { partyId: PARTY_ID };
    state.fullResult = { id: VALID_ID, currentHp: 3 };
    const error = new Error('Notification unavailable');
    state.notificationLookupError = failure === 'audience lookup' ? error : null;
    state.notificationPublishError = failure === 'publish' ? error : null;
    const logged = mock.fn();
    const result = await serviceWithBus({ error: logged }).update({
      id: VALID_ID, session: session('user-1'), body: { currentHp: 3 }, rawLocale: 'en',
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.ok && result.value, { id: VALID_ID, currentHp: 3 });
    assert.deepEqual(state.updateCalls, [{ id: VALID_ID, data: { currentHp: 3 } }]);
    assert.equal(logged.mock.calls.length, 1);
    const reopened = await service().getById({ id: VALID_ID, session: session('user-1'), locale: 'en' });
    assert.deepEqual(reopened.ok && reopened.value, { id: VALID_ID, currentHp: 3, viewerAccess: 'owner' });
    assert.equal(state.updateCalls.length, 1);
  });
}

test('update allows an OBR-assigned player to edit the bound character', async () => {
  state.ownerRow = { userId: 'gm-1' };
  state.obrAccessAllowed = true;
  const obrAccess = { roomId: 'room-1', playerId: 'player-1' };

  const r = await service().update({
    id: VALID_ID,
    session: guestSession('guest-1'),
    body: { name: 'Assigned Hero' },
    rawLocale: 'en',
    obrAccess,
  });

  assert.equal(r.ok, true);
  assert.equal(state.updateCalls.length, 1);
  assert.deepEqual(state.obrAccessCalls, [
    { characterId: VALID_ID, context: obrAccess },
  ]);
});

test('update does not publish when the character is not in a party', async () => {
  const r = await serviceWithBus().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { name: 'Hero II' },
    rawLocale: 'en',
  });

  assert.equal(r.ok, true);
  assert.deepEqual(publishedEvents, []);
});

test('a save the repository finds no character for is a 404 not-found', async () => {
  state.updateOutcome = 'missing';
  state.partyIdRow = { partyId: PARTY_ID };
  const r = await serviceWithBus().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { name: 'Hero' },
    rawLocale: 'en',
  });
  assert.equal((r as any).error.statusCode, 404);
  assert.equal((r as any).error.code, 'CHARACTER_NOT_FOUND');
  assert.equal((r as any).error.message, 'Character not found');
  assert.deepEqual(publishedEvents, []);
});

test('a guarded save passes its version and save id to the repository', async () => {
  const r = await service().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { name: 'Hero', expectedUpdatedAt: '2026-10-16T09:00:00.000Z', saveId: 'this-save' },
    rawLocale: 'en',
  });
  assert.equal(r.ok, true);
  assert.deepEqual(state.updateCalls, [{ id: VALID_ID, data: { name: 'Hero' } }]);
  assert.deepEqual(state.updateGuards, [
    { expectedUpdatedAt: new Date('2026-10-16T09:00:00.000Z'), saveId: 'this-save' },
  ]);
});

test('an unguarded save passes no version or save id', async () => {
  await service().update({ id: VALID_ID, session: session('user-1'), body: { name: 'Hero' }, rawLocale: 'en' });
  assert.deepEqual(state.updateGuards, [{ expectedUpdatedAt: undefined, saveId: undefined }]);
});

test('a stale save is a 409 conflict and is not announced', async () => {
  state.updateOutcome = 'stale';
  state.partyIdRow = { partyId: PARTY_ID };
  const r = await serviceWithBus().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { equipment: [], expectedUpdatedAt: '2026-10-16T09:00:00.000Z', saveId: 'this-save' },
    rawLocale: 'en',
  });
  assert.equal((r as any).error.statusCode, 409);
  assert.equal((r as any).error.code, 'CHARACTER_CHANGED');
  assert.equal((r as any).error.message, 'Character changed in another tab. Reload before editing again.');
  assert.deepEqual(publishedEvents, []);
});

test('retrying a save that already landed returns the character instead of a conflict', async () => {
  state.updateOutcome = 'replayed';
  state.partyIdRow = { partyId: PARTY_ID };
  const r = await serviceWithBus().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { equipment: [], expectedUpdatedAt: '2026-10-16T09:00:00.000Z', saveId: 'this-save' },
    rawLocale: 'en',
  });
  assert.equal(r.ok, true);
  assert.deepEqual((r as any).value, state.fullResult);
  // The first, landed attempt announced the change; the replay does not announce it twice.
  assert.deepEqual(publishedEvents, []);
});

test('a replayed save whose character is gone on re-read is a 404 not-found', async () => {
  state.updateOutcome = 'replayed';
  state.fullResult = null;
  const r = await service().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { equipment: [], expectedUpdatedAt: '2026-10-16T09:00:00.000Z', saveId: 'this-save' },
    rawLocale: 'en',
  });
  assert.equal((r as any).error.statusCode, 404);
  assert.equal((r as any).error.code, 'CHARACTER_NOT_FOUND');
});

// ---- list ----
test('list requires a session', async () => {
  const r = await service().list({ session: null, acceptLanguage: 'en' });
  assert.equal((r as any).error.statusCode, 401);
});

test('list merges localized class names', async () => {
  state.listRows = [
    {
      id: VALID_ID,
      name: 'Hero',
      classId: 2,
      currentHp: 5,
      maxHp: 8,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  state.classNameMap = new Map([[2, 'Occult Herbmaster']]);
  const r = await service().list({ session: session('user-1'), acceptLanguage: 'pl' });
  assert.equal(r.ok, true);
  assert.equal((r as any).value[0].className, 'Occult Herbmaster');
  assert.equal(state.classNameMapCalls[0]?.locale, 'pl');
});

test('list query locale overrides Accept-Language', async () => {
  state.listRows = [
    {
      id: VALID_ID,
      name: 'Hero',
      classId: 2,
      currentHp: 5,
      maxHp: 8,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const r = await service().list({
    session: session('user-1'),
    rawLocale: 'en',
    acceptLanguage: 'pl',
  });

  assert.equal(r.ok, true);
  assert.equal(state.classNameMapCalls[0]?.locale, 'en');
});

// ---- remove ----
test('remove returns 404 when nothing was deleted', async () => {
  state.deleteResult = { count: 0 };
  const r = await service().remove({ id: VALID_ID, session: session('user-1') });
  assert.equal((r as any).error.statusCode, 404);
});

test('remove succeeds for the owner', async () => {
  const r = await service().remove({ id: VALID_ID, session: session('user-1') });
  assert.equal(r.ok, true);
});

test('remove of a party member deletes it through the membership module', async () => {
  state.partyIdRow = { partyId: PARTY_ID };
  const r = await serviceWithBus().remove({
    id: VALID_ID,
    session: session('user-1'),
  });

  assert.equal(r.ok, true);
  assert.deepEqual(state.giveUpCalls, [
    { partyId: PARTY_ID, characterId: VALID_ID, reason: 'deleted' },
  ]);
  // The character.left event comes from the membership module.
  assert.deepEqual(publishedEvents, []);
});

test('remove of a party member that is already gone returns 404', async () => {
  state.partyIdRow = { partyId: PARTY_ID };
  state.giveUpResult = false;
  const r = await service().remove({ id: VALID_ID, session: session('user-1') });
  assert.equal((r as any).error.statusCode, 404);
  assert.equal((r as any).error.code, 'CHARACTER_NOT_FOUND');
});

test('remove of a scvm outside any party deletes it directly', async () => {
  const r = await service().remove({ id: VALID_ID, session: session('user-1') });
  assert.equal(r.ok, true);
  assert.deepEqual(state.giveUpCalls, []);
});

test('remove maps a failure deleting a party member to 5xx CHARACTER_DELETE_FAILED', async () => {
  state.partyIdRow = { partyId: PARTY_ID };
  state.deleteError = new Error('db down');
  const r = await service().remove({ id: VALID_ID, session: session('user-1') });
  assert.equal((r as any).error.statusCode, 500);
  assert.equal((r as any).error.code, 'CHARACTER_DELETE_FAILED');
});

// ---- count ----
test('count returns the total', async () => {
  state.countValue = 42;
  const r = await service().count();
  assert.equal(r.ok, true);
  assert.deepEqual((r as any).value, { total: 42 });
});

// ---- unexpected (5xx) error mapping per method ----
test('generate maps an unexpected failure to 5xx CHARACTER_GENERATION_FAILED', async () => {
  state.generateError = new Error('boom');
  const r = await service().generate({ session: session('user-1'), locale: 'en' });
  assert.equal((r as any).error.statusCode, 500);
  assert.equal((r as any).error.code, 'CHARACTER_GENERATION_FAILED');
});

test('getById maps an unexpected failure to 5xx CHARACTER_FETCH_FAILED', async () => {
  state.fullError = new Error('boom');
  const r = await service().getById({ id: VALID_ID, session: session('user-1'), locale: 'en' });
  assert.equal((r as any).error.statusCode, 500);
  assert.equal((r as any).error.code, 'CHARACTER_FETCH_FAILED');
});

test('update maps a failing repository write to 5xx CHARACTER_UPDATE_FAILED', async () => {
  state.updateError = new Error('boom');
  const r = await service().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { name: 'Hero' },
    rawLocale: 'en',
  });
  assert.equal((r as any).error.statusCode, 500);
  assert.equal((r as any).error.code, 'CHARACTER_UPDATE_FAILED');
});

test('update returns 404 when the character vanishes before re-fetch', async () => {
  state.fullResult = null;
  state.partyIdRow = { partyId: PARTY_ID };
  const r = await serviceWithBus().update({
    id: VALID_ID,
    session: session('user-1'),
    body: { name: 'Hero' },
    rawLocale: 'en',
  });
  assert.equal((r as any).error.statusCode, 404);
  assert.equal((r as any).error.code, 'CHARACTER_NOT_FOUND');
  assert.deepEqual(publishedEvents, []);
});

test('list maps an unexpected failure to 5xx CHARACTER_LIST_FAILED', async () => {
  state.listError = new Error('boom');
  const r = await service().list({ session: session('user-1'), acceptLanguage: 'en' });
  assert.equal((r as any).error.statusCode, 500);
  assert.equal((r as any).error.code, 'CHARACTER_LIST_FAILED');
});

test('remove maps a "Character not found" failure to a 404', async () => {
  state.deleteError = new Error('Character not found during delete');
  const r = await service().remove({ id: VALID_ID, session: session('user-1') });
  assert.equal((r as any).error.statusCode, 404);
  assert.equal((r as any).error.code, 'CHARACTER_NOT_FOUND');
});

test('remove maps an unexpected failure to 5xx CHARACTER_DELETE_FAILED', async () => {
  state.deleteError = new Error('db down');
  const r = await service().remove({ id: VALID_ID, session: session('user-1') });
  assert.equal((r as any).error.statusCode, 500);
  assert.equal((r as any).error.code, 'CHARACTER_DELETE_FAILED');
});

test('count maps an unexpected failure to 5xx CHARACTER_COUNT_FAILED', async () => {
  state.countError = new Error('boom');
  const r = await service().count();
  assert.equal((r as any).error.statusCode, 500);
  assert.equal((r as any).error.code, 'CHARACTER_COUNT_FAILED');
});

test('room-only guest replacement passes roomId to characterRepository.transaction so the room lock precedes deletion', async () => {
  state.userHasCharactersResult = true;
  const r = await service().generate({
    session: { session: { id: 'sess-guest' }, user: { id: 'guest-1', isAnonymous: true } },
    obrRoomId: 'room-lock-1',
    obrPlayerId: 'player-lock-1',
    classId: 2,
    replace: true,
    locale: 'en',
  });

  assert.equal(r.ok, true);
  assert.equal(state.roomCreateCalls.length, 1);
  assert.deepEqual(state.transactionRooms, ['room-lock-1']);
  assert.equal(state.roomCreateCalls[0]?.replaceUserId, 'guest-1');
});
