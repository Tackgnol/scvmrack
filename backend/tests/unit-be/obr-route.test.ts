import assert from 'node:assert/strict';
import test, { beforeEach, mock } from 'node:test';
import Fastify from 'fastify';

type Session = { user: { id: string; isAnonymous?: boolean } } | null;

const CHARACTER_ID = '822cdfa1-1d09-4504-94e7-1d5bb2efcb11';

let currentSession: Session = null;
let serviceResult: unknown;
let bindingResult: unknown;
const bindingCalls: unknown[] = [];
const serviceCalls: Array<{
  session: unknown;
  roomId: string;
  playerId: string;
  locale: string;
}> = [];

mock.module('../../src/services/obr-assignment-service.js', {
  namedExports: {
    createObrAssignmentService: () => ({
      claimAssignedPlayerCharacter: async (input: {
        session: unknown;
        roomId: string;
        playerId: string;
        locale: string;
      }) => {
        serviceCalls.push(input);
        return serviceResult;
      },
    }),
  },
});

mock.module('../../src/services/room-participation-service.js', {
  namedExports: {
    createRoomParticipationService: () => ({
      updateBinding: async (input: unknown) => {
        bindingCalls.push(input);
        return bindingResult;
      },
    }),
  },
});

const { apiError } = await import('../../src/errors.js');
const { default: errorHandlerPlugin } =
  await import('../../src/plugins/error-handler.js');
const { default: obrRoutes } = await import('../../src/routes/obr/index.js');

async function buildApp() {
  const app = Fastify({ logger: false });
  app.decorateRequest('appSession', null);
  app.addHook('onRequest', async (request) => {
    (request as typeof request & { appSession: Session }).appSession =
      currentSession;
  });
  await app.register(errorHandlerPlugin);
  await app.register(obrRoutes);
  await app.ready();
  return app;
}

beforeEach(() => {
  currentSession = { user: { id: 'player-user-1', isAnonymous: true } };
  serviceCalls.length = 0;
  bindingCalls.length = 0;
  serviceResult = {
    ok: true,
    value: {
      id: CHARACTER_ID,
      name: 'Foolium',
      viewerAccess: 'owner',
    },
  };
});

for (const { kind, url, saved } of [
  {
    kind: 'player',
    url: '/rooms/room-1/players/binding-1/character',
    saved: { roomId: 'room-1', playerId: 'binding-1', characterId: CHARACTER_ID },
  },
  {
    kind: 'token',
    url: '/rooms/room-1/tokens/binding-1/character',
    saved: { roomId: 'room-1', tokenId: 'binding-1', characterId: CHARACTER_ID, generation: 1 },
  },
] as const) {
  test(`sets and clears a ${kind} binding using the same session and route parameters`, async (t) => {
    const app = await buildApp();
    t.after(() => app.close());
    const payload = {
      characterId: CHARACTER_ID,
      playerId: 'assigned-player',
      connectionId: 'connection-1',
    };
    const target = { roomId: 'room-1', id: 'binding-1', kind, session: currentSession };

    const invalid = await app.inject({ method: 'PUT', url, payload: {} });
    assert.equal(invalid.statusCode, 400);
    assert.deepEqual(bindingCalls, []);

    bindingResult = { ok: true, value: saved };
    const updated = await app.inject({ method: 'PUT', url, payload });
    assert.equal(updated.statusCode, 200);
    assert.deepEqual(updated.json(), saved);

    bindingResult = { ok: true, value: null };
    const cleared = await app.inject({ method: 'DELETE', url });
    assert.equal(cleared.statusCode, 204);
    assert.equal(cleared.body, '');
    assert.deepEqual(bindingCalls, [{ ...target, ...payload }, target]);
  });
}

test('POST /rooms/:roomId/players/:playerId/character/claim forwards route params and session', async () => {
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/rooms/room-1/players/player-1/character/claim?locale=pl',
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().id, CHARACTER_ID);
  assert.deepEqual(serviceCalls, [
    {
      session: currentSession,
      roomId: 'room-1',
      playerId: 'player-1',
      locale: 'pl',
    },
  ]);

  await app.close();
});

test('POST /rooms/:roomId/players/:playerId/character/claim renders service errors', async () => {
  serviceResult = {
    ok: false,
    error: apiError(
      404,
      'OBR_PLAYER_ASSIGNMENT_NOT_FOUND',
      'No scvm is assigned to this Owlbear player.'
    ),
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/rooms/room-1/players/player-1/character/claim',
  });

  assert.equal(response.statusCode, 404);
  assert.equal(response.json().code, 'OBR_PLAYER_ASSIGNMENT_NOT_FOUND');

  await app.close();
});
