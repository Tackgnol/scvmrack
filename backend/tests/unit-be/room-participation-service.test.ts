import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';
import type { AppSession } from '../../src/services/session.js';

const characterId = '822cdfa1-1d09-4504-94e7-1d5bb2efcb11';
const operationId = 'dbce1a10-49a8-4c23-bb7e-141d23d073ff';
const gm: AppSession = { user: { id: 'gm' } };
const state = {
  member: true,
  bound: true,
  receipt: null as { actorId: string; characterId: string } | null,
  writes: [] as string[],
  cleanup: [] as Array<{ generation: string; tokenId: string }>,
  events: [] as unknown[],
  error: null as Error | null,
  logs: [] as unknown[],
};
const ops = {
  getParty: async () => ({
    id: 'party',
    ownerUserId: 'gm',
    members: state.member ? [{ id: characterId }] : [],
  }),
  getCharacter: async () => ({
    id: characterId,
    userId: 'player',
    sessionId: null,
    partyId: state.member ? 'party' : null,
  }),
  getBindings: async () => ({
    players: state.bound
      ? [
          {
            obrPlayerId: 'player',
            characterId,
            obrConnectionId: null,
            assignedByPlayerId: 'player',
          },
        ]
      : [],
    tokens: state.bound
      ? [
          {
            obrTokenId: 'token',
            characterId,
            assignedPlayerId: null,
            generation: 'old-generation',
          },
        ]
      : [],
  }),
  getCleanup: async () => state.cleanup,
  getRemoval: async () => state.receipt,
  recordRemoval: async (receipt: { actorId: string; characterId: string }) => {
    state.receipt = receipt;
    state.writes.push('receipt');
  },
  addCleanup: async (item: { generation: string; tokenId: string }) => {
    state.cleanup.push(item);
    state.writes.push('cleanup');
  },
  setToken: async () => {
    state.writes.push('token');
    return {
      obrTokenId: 'token',
      characterId,
      assignedPlayerId: null,
      generation: 'fresh-generation',
    };
  },
  setPlayer: async () => {
    state.writes.push('player');
    return {
      obrPlayerId: 'player',
      characterId,
      obrConnectionId: null,
      assignedByPlayerId: 'player',
    };
  },
  clearToken: async () => {
    state.writes.push('clear-token');
  },
  clearPlayer: async () => {
    state.writes.push('clear-player');
  },
};
mock.module('../../src/repositories/room-participation-repository.js', {
  namedExports: {
    roomParticipationRepository: {
      transaction: async (
        _roomId: string,
        run: (value: typeof ops) => Promise<unknown>
      ) => {
        if (state.error) {
          throw state.error;
        }
        return run(ops);
      },
    },
  },
});
// Giving up the seat (membership, bindings, the roster event) is the membership
// module's job (party-membership.test.ts); here it is a stub over the same fake room.
mock.module('../../src/services/party-membership.js', {
  namedExports: {
    createPartyMembership: () => ({
      inRoom: async (
        _roomId: string,
        work: (room: typeof ops, seat: unknown) => Promise<unknown>
      ) => {
        if (state.error) {
          throw state.error;
        }
        return work(ops, {
          giveUp: async (_characterId: string, reason: string) => {
            state.member = false;
            state.bound = false;
            state.writes.push(`give up seat (${reason})`);
          },
        });
      },
    }),
  },
});
mock.module('../../src/services/get-character-full.js', {
  namedExports: { getCharacterFull: async () => null },
});
const { createRoomParticipationService } =
  await import('../../src/services/room-participation-service.js');
const service = () =>
  createRoomParticipationService(
    {
      error: (error) => {
        state.logs.push(error);
      },
    },
    {
      publish: (_partyId: string, event: unknown) => {
        state.events.push(event);
      },
    } as Parameters<typeof createRoomParticipationService>[1]
  );
const removal = { roomId: 'room', characterId, operationId, session: gm };

beforeEach(() => {
  state.member = true;
  state.bound = true;
  state.receipt = null;
  state.writes = [];
  state.cleanup = [];
  state.events = [];
  state.logs = [];
  state.error = null;
});

test('removing a member records the receipt and captured generation cleanup, then gives up the seat as a kick', async () => {
  const result = await service().remove(removal);
  assert.ok(result.ok);
  assert.deepEqual(result.value.memberIds, []);
  assert.deepEqual(result.value.players, []);
  assert.deepEqual(result.value.tokens, []);
  assert.deepEqual(state.writes, [
    'receipt',
    'cleanup',
    'give up seat (kicked)',
  ]);
  assert.equal(state.cleanup[0].generation, 'old-generation');
  // The roster event comes from the membership module.
  assert.deepEqual(state.events, []);
});

test('a self-leave through room removal gives up the seat as a leave', async () => {
  const result = await service().remove({ ...removal, reason: 'left' });
  assert.ok(result.ok);
  assert.deepEqual(state.writes, ['receipt', 'cleanup', 'give up seat (left)']);
});

test('a scvm only bound in the room is still removed from it', async () => {
  state.member = false;
  const result = await service().remove(removal);
  assert.ok(result.ok);
  assert.deepEqual(state.writes, ['receipt', 'cleanup', 'give up seat (kicked)']);
});

test('a scvm neither seated nor bound is not in the room', async () => {
  state.member = false;
  state.bound = false;
  const result = await service().remove(removal);
  assert.ok(!result.ok);
  assert.equal(result.error.code, 'ROOM_PARTICIPATION_NOT_FOUND');
  assert.deepEqual(state.writes, []);
});

test('a party-side removal is refused when the room no longer holds that party', async () => {
  const result = await service().remove({ ...removal, expectedPartyId: 'another-party' });
  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 409);
  assert.equal(result.error.code, 'ROOM_PARTY_CHANGED');
  assert.deepEqual(state.writes, []);
});

test('a stored receipt makes a retry preserve a deliberate rejoin without another event', async () => {
  state.receipt = { actorId: 'gm', characterId };
  const result = await service().remove(removal);
  assert.ok(result.ok);
  assert.deepEqual(result.value.memberIds, [characterId]);
  assert.equal(result.value.tokens[0].generation, 'old-generation');
  assert.deepEqual(state.writes, []);
  assert.deepEqual(state.events, []);
});

test('an unrelated signed-in account cannot remove or update a binding', async () => {
  const session = { user: { id: 'outsider' } };
  const removed = await service().remove({ ...removal, session });
  const bound = await service().updateBinding({
    roomId: 'room',
    kind: 'token',
    id: 'token',
    characterId,
    session,
  });
  for (const result of [removed, bound]) {
    assert.ok(!result.ok);
    assert.equal(result.error.statusCode, 403);
  }
  assert.deepEqual(state.writes, []);
});

test('rebinding returns the repository fresh generation rather than its stale snapshot', async () => {
  const result = await service().updateBinding({
    roomId: 'room',
    kind: 'token',
    id: 'token',
    characterId,
    session: gm,
  });
  assert.ok(result.ok && result.value && 'generation' in result.value);
  assert.equal(result.value.generation, 'fresh-generation');
  assert.deepEqual(state.writes, ['token']);
});

test('an old GM assignment cannot be rebound after its member has left', async () => {
  state.member = false;
  const result = await service().updateBinding({
    roomId: 'room',
    kind: 'token',
    id: 'token',
    characterId,
    session: gm,
  });
  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 403);
  assert.equal(result.error.code, 'BINDING_ACCESS_DENIED');
  assert.deepEqual(state.writes, []);
});

test('updateBinding pins both player and token response shapes for character owner and GM', async () => {
  const owner: AppSession = { user: { id: 'player' } };
  const playerResult = await service().updateBinding({
    roomId: 'room',
    kind: 'player',
    id: 'player',
    characterId,
    session: owner,
  });
  assert.ok(playerResult.ok);
  assert.deepEqual(playerResult.value, {
    roomId: 'room',
    playerId: 'player',
    connectionId: null,
    characterId,
    assignedByPlayerId: 'player',
  });

  const tokenResult = await service().updateBinding({
    roomId: 'room',
    kind: 'token',
    id: 'token',
    characterId,
    session: owner,
  });
  assert.ok(tokenResult.ok);
  assert.deepEqual(tokenResult.value, {
    roomId: 'room',
    tokenId: 'token',
    playerId: null,
    characterId,
    generation: 'fresh-generation',
  });
  assert.deepEqual(state.writes, ['player', 'token']);
});

test('updateBinding clears existing player and token bindings for owner or GM and no-ops when missing', async () => {
  const owner: AppSession = { user: { id: 'player' } };
  const clearedPlayer = await service().updateBinding({
    roomId: 'room',
    kind: 'player',
    id: 'player',
    session: owner,
  });
  assert.ok(clearedPlayer.ok);
  assert.equal(clearedPlayer.value, null);

  // Even after the character leaves the party, the room GM may clear a stale token binding.
  state.member = false;
  const clearedToken = await service().updateBinding({
    roomId: 'room',
    kind: 'token',
    id: 'token',
    session: gm,
  });
  assert.ok(clearedToken.ok);
  assert.equal(clearedToken.value, null);
  assert.deepEqual(state.writes, ['clear-player', 'clear-token']);

  // Clearing a binding that does not exist is a no-op with zero writes.
  state.bound = false;
  state.writes = [];
  const noOp = await service().updateBinding({
    roomId: 'room',
    kind: 'token',
    id: 'token',
    session: null,
  });
  assert.ok(noOp.ok);
  assert.equal(noOp.value, null);
  assert.deepEqual(state.writes, []);
});

test('updateBinding rejects unauthenticated writes with 401 BINDING_ACCESS_DENIED', async () => {
  const result = await service().updateBinding({
    roomId: 'room',
    kind: 'player',
    id: 'player',
    characterId,
    session: null,
  });
  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 401);
  assert.equal(result.error.code, 'BINDING_ACCESS_DENIED');
  assert.deepEqual(state.writes, []);
});

test('a repository failure becomes a logged server error without giving up a seat', async () => {
  state.error = new Error('database unavailable');
  const result = await service().remove(removal);
  assert.ok(!result.ok);
  assert.equal(result.error.statusCode, 500);
  assert.equal(result.error.code, 'ROOM_REMOVAL_FAILED');
  assert.equal(state.logs.length, 1);
  assert.deepEqual(state.writes, []);
});
