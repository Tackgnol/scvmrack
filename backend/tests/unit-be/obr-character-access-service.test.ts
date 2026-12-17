import assert from 'node:assert/strict';
import { beforeEach, mock, test } from 'node:test';

const state = {
  binding: null as null | { characterId: string },
  calls: [] as Array<{ roomId: string; playerId: string }>,
};

mock.module('../../src/repositories/obr-bindings-repository.js', {
  namedExports: {
    obrBindingsRepository: {
      getPlayerBinding: async (roomId: string, playerId: string) => {
        state.calls.push({ roomId, playerId });
        return state.binding;
      },
    },
  },
});

const { hasObrPlayerCharacterAccess } = await import(
  '../../src/services/obr-character-access-service.js'
);

beforeEach(() => {
  state.binding = null;
  state.calls = [];
});

test('hasObrPlayerCharacterAccess returns false without querying when context is missing', async () => {
  assert.equal(await hasObrPlayerCharacterAccess('char-1', null), false);
  assert.equal(await hasObrPlayerCharacterAccess('char-1', undefined), false);
  assert.deepEqual(state.calls, []);
});

test('hasObrPlayerCharacterAccess requires the player binding to match the character', async () => {
  state.binding = { characterId: 'char-1' };

  assert.equal(
    await hasObrPlayerCharacterAccess('char-1', {
      roomId: 'room-1',
      playerId: 'player-1',
    }),
    true
  );
  assert.deepEqual(state.calls, [{ roomId: 'room-1', playerId: 'player-1' }]);

  assert.equal(
    await hasObrPlayerCharacterAccess('char-2', {
      roomId: 'room-1',
      playerId: 'player-1',
    }),
    false
  );
});

test('hasObrPlayerCharacterAccess returns false when no player binding exists', async () => {
  assert.equal(
    await hasObrPlayerCharacterAccess('char-1', {
      roomId: 'room-1',
      playerId: 'player-1',
    }),
    false
  );
  assert.deepEqual(state.calls, [{ roomId: 'room-1', playerId: 'player-1' }]);
});
