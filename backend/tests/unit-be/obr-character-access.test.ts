import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

let repositoryImported = false;
let prismaImported = false;

mock.module('../../src/repositories/obr-bindings-repository.js', {
  namedExports: {
    get obrBindingsRepository() {
      repositoryImported = true;
      throw new Error('HTTP header parser must not touch obrBindingsRepository');
    },
  },
});

mock.module('../../src/lib/prisma.js', {
  defaultExport: new Proxy(
    {},
    {
      get() {
        prismaImported = true;
        throw new Error('HTTP header parser must not touch Prisma');
      },
    }
  ),
});

const { readObrCharacterAccessHeaders } = await import(
  '../../src/http/obr-character-access.js'
);

test('importing readObrCharacterAccessHeaders does not touch repositories or Prisma', () => {
  assert.equal(repositoryImported, false);
  assert.equal(prismaImported, false);
});

test('readObrCharacterAccessHeaders returns normalized room and player headers', () => {
  const context = readObrCharacterAccessHeaders({
    'x-obr-room-id': ' room-1 ',
    'x-obr-player-id': ' player-1 ',
    'x-obr-connection-id': ' conn-1 ',
  });

  assert.deepEqual(context, {
    roomId: 'room-1',
    playerId: 'player-1',
    connectionId: 'conn-1',
  });
});

test('readObrCharacterAccessHeaders normalizes array headers and optional connectionId', () => {
  const context = readObrCharacterAccessHeaders({
    'x-obr-room-id': [' room-1 ', 'room-2'],
    'x-obr-player-id': [' player-1 '],
    'x-obr-connection-id': '   ',
  });

  assert.deepEqual(context, {
    roomId: 'room-1',
    playerId: 'player-1',
    connectionId: null,
  });
});

test('readObrCharacterAccessHeaders ignores missing, blank or oversized headers', () => {
  assert.equal(readObrCharacterAccessHeaders({}), null);
  assert.equal(
    readObrCharacterAccessHeaders({ 'x-obr-room-id': 'room-1' }),
    null
  );
  assert.equal(
    readObrCharacterAccessHeaders({
      'x-obr-room-id': '   ',
      'x-obr-player-id': 'player-1',
    }),
    null
  );
  assert.equal(
    readObrCharacterAccessHeaders({
      'x-obr-room-id': 'x'.repeat(257),
      'x-obr-player-id': 'player-1',
    }),
    null
  );
  assert.equal(repositoryImported, false);
  assert.equal(prismaImported, false);
});
