import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const PARTY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const GM_USER_ID = 'gm-user-id';
const PLAYER_USER_ID = 'player-user-id';
const FIRST_CHARACTER = '11111111-1111-4111-8111-111111111111';
const SECOND_CHARACTER = '22222222-2222-4222-8222-222222222222';

type StreamMember = { id: string; userId: string | null; sessionId: string | null };

const state = {
  /** Every repository method the service reached for, in order. */
  calls: [] as string[],
  party: null as { ownerUserId: string; members: StreamMember[] } | null,
  throws: null as unknown,
};

const spy =
  (name: string) =>
  async (...args: unknown[]) => {
    state.calls.push(name);
    void args;
    throw new Error(`${name} must not be reached while opening a stream`);
  };

// Other party operations import repositories that initialize Prisma at module load.
// Stream tests allow only the party repository calls below.
mock.module('../../src/lib/prisma.js', { defaultExport: {} });

mock.module('../../src/repositories/party-repository.js', {
  namedExports: {
    partyRepository: {
      getPartyStreamRow: async (id: string) => {
        state.calls.push('getPartyStreamRow');
        if (state.throws) {
          throw state.throws;
        }
        return id === PARTY_ID ? state.party : null;
      },
      // The heavy reads `getParty` performs. Opening a stream must touch none
      // of them, so each one fails loudly rather than returning a usable value.
      getPartyById: spy('getPartyById'),
      findClassVersions: spy('findClassVersions'),
      getPartyByObrRoomId: spy('getPartyByObrRoomId'),
      getPartyByInviteToken: spy('getPartyByInviteToken'),
    },
  },
});

const { createPartyService } = await import('../../src/services/party-service.js');

const log = { error: () => {} };
const service = () => createPartyService(log);

const session = (userId: string | null, sessionId: string | null = null) =>
  ({ session: { id: sessionId ?? 'session-id' }, user: userId === null ? null : { id: userId } }) as never;

const members: StreamMember[] = [
  { id: FIRST_CHARACTER, userId: PLAYER_USER_ID, sessionId: null },
  { id: SECOND_CHARACTER, userId: 'someone-else', sessionId: null },
];

beforeEach(() => {
  state.calls = [];
  state.throws = null;
  state.party = { ownerUserId: GM_USER_ID, members: [...members] };
});

test('opening a stream reads the party once and resolves no class versions', async () => {
  const result = await service().openStream({ session: session(PLAYER_USER_ID), id: PARTY_ID });

  assert.ok(result.ok);
  assert.deepEqual(state.calls, ['getPartyStreamRow']);
});

test('a member holds presence for the first character it owns, in join order', async () => {
  const result = await service().openStream({ session: session(PLAYER_USER_ID), id: PARTY_ID });

  assert.ok(result.ok);
  assert.deepEqual(result.value, {
    characterIds: [FIRST_CHARACTER, SECOND_CHARACTER],
    presenceCharacterId: FIRST_CHARACTER,
  });
});

test('an anonymous member is recognised by its session id', async () => {
  state.party = {
    ownerUserId: GM_USER_ID,
    members: [{ id: FIRST_CHARACTER, userId: null, sessionId: 'anon-session' }],
  };

  const result = await service().openStream({ session: session(null, 'anon-session'), id: PARTY_ID });

  assert.ok(result.ok);
  assert.equal(result.value.presenceCharacterId, FIRST_CHARACTER);
});

test('a GM sees every member in the snapshot but registers no presence', async () => {
  const result = await service().openStream({ session: session(GM_USER_ID), id: PARTY_ID });

  assert.ok(result.ok);
  assert.deepEqual(result.value, {
    characterIds: [FIRST_CHARACTER, SECOND_CHARACTER],
    presenceCharacterId: null,
  });
});

test('a GM who also owns a character in the party still registers no presence', async () => {
  state.party = {
    ownerUserId: GM_USER_ID,
    members: [{ id: FIRST_CHARACTER, userId: GM_USER_ID, sessionId: null }],
  };

  const result = await service().openStream({ session: session(GM_USER_ID), id: PARTY_ID });

  assert.ok(result.ok);
  assert.equal(result.value.presenceCharacterId, null);
});

test('an unrelated caller is told nothing beyond a 404', async () => {
  const result = await service().openStream({ session: session('stranger'), id: PARTY_ID });

  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 404);
  assert.equal(result.error.code, 'PARTY_NOT_FOUND');
});

test('a missing party is the same 404 as one the caller cannot see', async () => {
  const result = await service().openStream({
    session: session(PLAYER_USER_ID),
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  });

  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 404);
  assert.equal(result.error.code, 'PARTY_NOT_FOUND');
});

test('a malformed party id is refused before the party is read', async () => {
  const result = await service().openStream({ session: session(PLAYER_USER_ID), id: 'not-a-uuid' });

  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 400);
  assert.equal(result.error.code, 'INVALID_PARTY_ID');
  assert.deepEqual(state.calls, []);
});

test('a storage failure becomes the existing 500', async () => {
  state.throws = new Error('database is away');

  const result = await service().openStream({ session: session(PLAYER_USER_ID), id: PARTY_ID });

  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 500);
  assert.equal(result.error.code, 'PARTY_FETCH_FAILED');
});

test('an empty party yields an empty snapshot and no presence', async () => {
  state.party = { ownerUserId: GM_USER_ID, members: [] };

  const result = await service().openStream({ session: session(GM_USER_ID), id: PARTY_ID });

  assert.ok(result.ok);
  assert.deepEqual(result.value, { characterIds: [], presenceCharacterId: null });
});

test('an unauthenticated caller is refused the same way as a stranger', async () => {
  const result = await service().openStream({ session: null, id: PARTY_ID });

  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 404);
  assert.equal(result.error.code, 'PARTY_NOT_FOUND');
});
