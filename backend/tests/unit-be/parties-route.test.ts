import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

import Fastify from 'fastify';
import { apiError, type ApiHttpError } from '../../src/errors.js';

type AppSession = {
  session?: { id?: string | null } | null;
  user?: { id?: string | null; isAnonymous?: boolean | null } | null;
} | null;

const PARTY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHARACTER_ID = '11111111-1111-4111-8111-111111111111';
const promoteCalls: Array<{
  session: AppSession;
  obrRoomId: string;
  name?: string | null;
}> = [];
const attachRoomCalls: Array<{
  session: AppSession;
  id: string;
  obrRoomId: string;
}> = [];
const detachRoomCalls: Array<{ session: AppSession; id: string }> = [];
const setMiseriesCalls: Array<{
  session: AppSession;
  id: string;
  miseryCount: number;
}> = [];

let currentSession: AppSession = null;

const openStreamCalls: { session: AppSession; id: string }[] = [];
let openStreamResult: { ok: boolean; value?: unknown; error?: ApiHttpError };

/** What the route asked the party bus to do, so a denied caller can be shown to ask nothing. */
const bus = {
  subscribed: [] as string[],
  snapshots: [] as { partyId: string; characterIds: string[] }[],
  presence: [] as { partyId: string; characterId: string }[],
  unsubscribes: 0,
  unregisters: 0,
};
let promoteResult:
  | { ok: true; value: unknown }
  | { ok: false; error: ApiHttpError } = {
  ok: true,
  value: {
    id: PARTY_ID,
    name: 'Room party',
    role: 'gm',
    inviteToken: 'tok',
    invitePath: '/join/tok',
    memberCount: 0,
    maxMembers: 10,
    members: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
};
let attachRoomResult:
  | { ok: true; value: unknown }
  | { ok: false; error: ApiHttpError } = {
  ok: true,
  value: { id: PARTY_ID, obrRoomId: 'room-1' },
};
let detachRoomResult:
  | { ok: true; value: unknown }
  | { ok: false; error: ApiHttpError } = {
  ok: true,
  value: { id: PARTY_ID, obrRoomId: null },
};
let setMiseriesResult:
  | { ok: true; value: unknown }
  | { ok: false; error: ApiHttpError } = {
  ok: true,
  value: { miseryCount: 4, updatedCharacters: 2 },
};

function resetState(): void {
  openStreamCalls.length = 0;
  openStreamResult = { ok: true, value: { characterIds: [], presenceCharacterId: null } };
  bus.subscribed.length = 0;
  bus.snapshots.length = 0;
  bus.presence.length = 0;
  bus.unsubscribes = 0;
  bus.unregisters = 0;
  promoteCalls.length = 0;
  attachRoomCalls.length = 0;
  detachRoomCalls.length = 0;
  setMiseriesCalls.length = 0;
  currentSession = null;
  promoteResult = {
    ok: true,
    value: {
      id: PARTY_ID,
      name: 'Room party',
      role: 'gm',
      inviteToken: 'tok',
      invitePath: '/join/tok',
      memberCount: 0,
      maxMembers: 10,
      members: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    },
  };
  attachRoomResult = {
    ok: true,
    value: { id: PARTY_ID, obrRoomId: 'room-1' },
  };
  detachRoomResult = {
    ok: true,
    value: { id: PARTY_ID, obrRoomId: null },
  };
  setMiseriesResult = {
    ok: true,
    value: { miseryCount: 4, updatedCharacters: 2 },
  };
}

const poolCalls: Array<{ method: string; input: Record<string, unknown> }> = [];
const poolView = {
  classlessEnabled: true,
  classes: [
    {
      lineageId: '33333333-3333-4333-8333-333333333333',
      classId: 1,
      group: 'book',
      name: 'Fanged Deserter',
      blurb: 'Teeth.',
      languages: ['en', 'pl'],
      attribution: null,
      abilityCount: 8,
      randomAbilityCount: 1,
      classItemCount: 0,
      gettingBetterRule: 'book',
      version: 1,
      playingHere: 0,
      enabled: true,
    },
  ],
  removed: [],
};

mock.module('../../src/services/party-class-pool-service.js', {
  namedExports: {
    createPartyClassPoolService: () => ({
      getClassPool: async (input: Record<string, unknown>) => {
        poolCalls.push({ method: 'get', input });
        return { ok: true, value: poolView };
      },
      setPoolClass: async (input: Record<string, unknown>) => {
        poolCalls.push({ method: 'class', input });
        return { ok: true, value: poolView };
      },
      setPoolClassless: async (input: Record<string, unknown>) => {
        poolCalls.push({ method: 'classless', input });
        return { ok: true, value: poolView };
      },
    }),
  },
});

mock.module('../../src/services/party-service.js', {
  namedExports: {
    createPartyService: () => ({
      maxMembers: 10,
      openStream: async (input: { session: AppSession; id: string }) => {
        openStreamCalls.push(input);
        return openStreamResult;
      },
      promoteRoom: async (input: {
        session: AppSession;
        obrRoomId: string;
        name?: string | null;
      }) => {
        promoteCalls.push(input);
        return promoteResult;
      },
      attachRoom: async (input: {
        session: AppSession;
        id: string;
        obrRoomId: string;
      }) => {
        attachRoomCalls.push(input);
        return attachRoomResult;
      },
      detachRoom: async (input: { session: AppSession; id: string }) => {
        detachRoomCalls.push(input);
        return detachRoomResult;
      },
      setMiseries: async (input: {
        session: AppSession;
        id: string;
        miseryCount: number;
      }) => {
        setMiseriesCalls.push(input);
        return setMiseriesResult;
      },
    }),
  },
});

// routes/parties/index.ts registers the sibling enemies plugin (autoload
// only loads one file per directory when an index file exists), so this
// module graph still reaches enemy-service.js and must keep it mocked to
// avoid a real, unmocked Prisma import in a DATABASE_URL-less test env.
mock.module('../../src/services/enemy-service.js', {
  namedExports: {
    createEnemyService: () => ({
      listForOwner: async () => ({ ok: true, value: [] }),
      listCardsForPlayer: async () => ({ ok: true, value: [] }),
      create: async () => ({ ok: true, value: {} }),
      update: async () => ({ ok: true, value: {} }),
      setHealth: async () => ({ ok: true, value: {} }),
      remove: async () => ({ ok: true, value: undefined }),
    }),
  },
});

const { default: errorHandlerPlugin } = await import('../../src/plugins/error-handler.js');
const { default: partyRoutes } = await import('../../src/routes/parties/index.js');

async function buildApp() {
  const app = Fastify({ logger: false });
  app.decorateRequest('appSession', null);
  app.decorate('partyBus', {
    publish: () => {},
    subscribe: (partyId: string) => {
      bus.subscribed.push(partyId);
      return () => {
        bus.unsubscribes += 1;
      };
    },
    connectPresence: (partyId: string, characterId: string) => {
      bus.presence.push({ partyId, characterId });
      return () => {
        bus.unregisters += 1;
      };
    },
    presenceSnapshot: (partyId: string, characterIds: string[]) => {
      bus.snapshots.push({ partyId, characterIds });
      return {};
    },
  });
  app.addHook('onRequest', async (request) => {
    (request as typeof request & { appSession: AppSession }).appSession =
      currentSession;
  });
  await app.register(errorHandlerPlugin);
  await app.register(partyRoutes);
  await app.ready();
  return app;
}

test('GET /limits returns the configured max members without auth', async () => {
  resetState();
  currentSession = null;
  const app = await buildApp();

  const response = await app.inject({ method: 'GET', url: '/limits' });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { maxMembers: 10 });

  await app.close();
});

test('POST /promote forwards OBR room promotion to the party service', async () => {
  resetState();
  currentSession = {
    session: { id: 'sess-gm' },
    user: { id: 'gm-1', isAnonymous: false },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/promote',
    payload: { obrRoomId: 'room-1', name: 'Room party' },
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.json().id, PARTY_ID);
  assert.deepEqual(promoteCalls, [
    {
      session: currentSession,
      obrRoomId: 'room-1',
      name: 'Room party',
    },
  ]);

  await app.close();
});

test('POST /promote rejects an invalid body before calling the service', async () => {
  resetState();
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/promote',
    payload: { name: 'Room party' },
  });

  assert.equal(response.statusCode, 400);
  assert.equal(promoteCalls.length, 0);

  await app.close();
});

test('POST /promote forwards service conflicts', async () => {
  resetState();
  promoteResult = {
    ok: false,
    error: apiError(
      409,
      'ROOM_ALREADY_PROMOTED',
      'This Owlbear room has already been promoted'
    ),
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: '/promote',
    payload: { obrRoomId: 'room-1' },
  });

  assert.equal(response.statusCode, 409);
  assert.equal(response.json().code, 'ROOM_ALREADY_PROMOTED');

  await app.close();
});

test('POST /:id/attach-room forwards to the party service and returns 200 for the owner', async () => {
  resetState();
  currentSession = {
    session: { id: 'sess-gm' },
    user: { id: 'gm-1', isAnonymous: false },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${PARTY_ID}/attach-room`,
    payload: { obrRoomId: 'room-1' },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { id: PARTY_ID, obrRoomId: 'room-1' });
  assert.deepEqual(attachRoomCalls, [
    { session: currentSession, id: PARTY_ID, obrRoomId: 'room-1' },
  ]);

  await app.close();
});

test('POST /:id/attach-room forwards a room collision as 409', async () => {
  resetState();
  attachRoomResult = {
    ok: false,
    error: apiError(
      409,
      'ROOM_ALREADY_PROMOTED',
      'This Owlbear room is already linked to another party'
    ),
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${PARTY_ID}/attach-room`,
    payload: { obrRoomId: 'taken-room' },
  });

  assert.equal(response.statusCode, 409);
  assert.equal(response.json().code, 'ROOM_ALREADY_PROMOTED');

  await app.close();
});

test('POST /:id/attach-room forwards 404 for a non-owner', async () => {
  resetState();
  attachRoomResult = {
    ok: false,
    error: apiError(404, 'PARTY_NOT_FOUND', 'Party not found'),
  };
  currentSession = {
    session: { id: 'sess-stranger' },
    user: { id: 'stranger', isAnonymous: false },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${PARTY_ID}/attach-room`,
    payload: { obrRoomId: 'room-1' },
  });

  assert.equal(response.statusCode, 404);
  assert.equal(response.json().code, 'PARTY_NOT_FOUND');

  await app.close();
});

test('POST /:id/detach-room forwards to the party service and returns 200 for the owner', async () => {
  resetState();
  currentSession = {
    session: { id: 'sess-gm' },
    user: { id: 'gm-1', isAnonymous: false },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'POST',
    url: `/${PARTY_ID}/detach-room`,
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { id: PARTY_ID, obrRoomId: null });
  assert.deepEqual(detachRoomCalls, [{ session: currentSession, id: PARTY_ID }]);

  await app.close();
});

test('the class pool routes forward to the pool module', async () => {
  resetState();
  poolCalls.length = 0;
  const app = await buildApp();
  const lineageId = '33333333-3333-4333-8333-333333333333';

  const read = await app.inject({ method: 'GET', url: `/${PARTY_ID}/class-pool?locale=pl` });
  const toggle = await app.inject({
    method: 'PUT',
    url: `/${PARTY_ID}/class-pool/lineages/${lineageId}`,
    payload: { enabled: false },
  });
  const classless = await app.inject({
    method: 'PUT',
    url: `/${PARTY_ID}/class-pool/classless`,
    payload: { enabled: true },
  });

  assert.equal(read.statusCode, 200);
  assert.deepEqual(read.json(), poolView);
  assert.equal(toggle.statusCode, 200);
  assert.equal(classless.statusCode, 200);
  assert.deepEqual(
    poolCalls.map(({ method, input }) => [method, input.locale, input.lineageId, input.enabled]),
    [
      ['get', 'pl', undefined, undefined],
      ['class', 'en', lineageId, false],
      ['classless', 'en', undefined, true],
    ],
  );

  await app.close();
});

test('a pool switch needs a class lineage id and a boolean', async () => {
  resetState();
  poolCalls.length = 0;
  const app = await buildApp();

  const badLineage = await app.inject({
    method: 'PUT',
    url: `/${PARTY_ID}/class-pool/lineages/not-a-uuid`,
    payload: { enabled: true },
  });
  const badBody = await app.inject({
    method: 'PUT',
    url: `/${PARTY_ID}/class-pool/classless`,
    payload: { enabled: 'yes' },
  });

  assert.equal(badLineage.statusCode, 400);
  assert.equal(badBody.statusCode, 400);
  assert.equal(poolCalls.length, 0);

  await app.close();
});

test('PUT /:id/miseries forwards the selected count to the party service', async () => {
  resetState();
  currentSession = {
    session: { id: 'sess-gm' },
    user: { id: 'gm-1', isAnonymous: false },
  };
  const app = await buildApp();

  const response = await app.inject({
    method: 'PUT',
    url: `/${PARTY_ID}/miseries`,
    payload: { miseryCount: 4 },
  });

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), {
    miseryCount: 4,
    updatedCharacters: 2,
  });
  assert.deepEqual(setMiseriesCalls, [
    { session: currentSession, id: PARTY_ID, miseryCount: 4 },
  ]);

  await app.close();
});

test('PUT /:id/miseries rejects values above seven before calling the service', async () => {
  resetState();
  const app = await buildApp();

  const response = await app.inject({
    method: 'PUT',
    url: `/${PARTY_ID}/miseries`,
    payload: { miseryCount: 8 },
  });

  assert.equal(response.statusCode, 400);
  assert.equal(setMiseriesCalls.length, 0);

  await app.close();
});

// ---- GET /:id/stream ----

/** Waits for the server's close handler, which runs a tick or two after the client aborts. */
async function settles(done: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 200 && !done(); attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

/** Reads the SSE preamble from a real socket; inject cannot drive a hijacked reply. */
async function openStream(app: Awaited<ReturnType<typeof buildApp>>, id: string) {
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  const port = typeof address === 'object' && address !== null ? address.port : 0;
  const aborter = new AbortController();
  const response = await fetch(`http://127.0.0.1:${port}/${id}/stream`, {
    signal: aborter.signal,
  });
  const reader = response.body?.getReader();
  const first = reader ? await reader.read() : { value: undefined };
  return {
    status: response.status,
    contentType: response.headers.get('content-type'),
    firstChunk: new TextDecoder().decode(first.value ?? new Uint8Array()),
    close: async () => {
      aborter.abort();
      await reader?.cancel().catch(() => {});
    },
  };
}

for (const [label, error] of [
  ['a malformed id', apiError(400, 'INVALID_PARTY_ID', 'Invalid party ID')],
  ['a missing party', apiError(404, 'PARTY_NOT_FOUND', 'Party not found')],
  ['a storage failure', apiError(500, 'PARTY_FETCH_FAILED', 'Failed to fetch party')],
] as const) {
  test(`GET /:id/stream rejects ${label} with no stream and no presence`, async () => {
    resetState();
    openStreamResult = { ok: false, error };
    const app = await buildApp();

    const response = await app.inject({ method: 'GET', url: `/${PARTY_ID}/stream` });

    assert.equal(response.statusCode, error.statusCode);
    assert.equal((response.json() as { code: string }).code, error.code);
    // A denied caller learns nothing: no subscription, no snapshot, no presence.
    assert.deepEqual(bus.subscribed, []);
    assert.deepEqual(bus.snapshots, []);
    assert.deepEqual(bus.presence, []);
    assert.notEqual(response.headers['content-type'], 'text/event-stream');

    await app.close();
  });
}

test('GET /:id/stream registers presence for the character the service named', async (t) => {
  resetState();
  openStreamResult = {
    ok: true,
    value: { characterIds: [CHARACTER_ID, 'other-character'], presenceCharacterId: CHARACTER_ID },
  };
  const app = await buildApp();
  t.after(() => app.close());

  const stream = await openStream(app, PARTY_ID);

  assert.equal(stream.status, 200);
  assert.equal(stream.contentType, 'text/event-stream');
  assert.match(stream.firstChunk, /^: connected/);
  // Subscribe before the snapshot, so no event published in between is lost.
  assert.deepEqual(bus.subscribed, [PARTY_ID]);
  assert.deepEqual(bus.snapshots, [
    { partyId: PARTY_ID, characterIds: [CHARACTER_ID, 'other-character'] },
  ]);
  assert.deepEqual(bus.presence, [{ partyId: PARTY_ID, characterId: CHARACTER_ID }]);

  // Disconnecting releases the subscription and the presence exactly once, and
  // closing a second time changes nothing.
  await stream.close();
  await settles(() => bus.unsubscribes === 1 && bus.unregisters === 1);
  await stream.close();
  assert.equal(bus.unsubscribes, 1);
  assert.equal(bus.unregisters, 1);
});

test('GET /:id/stream opens without presence when the service names no character', async (t) => {
  resetState();
  openStreamResult = {
    ok: true,
    value: { characterIds: [CHARACTER_ID], presenceCharacterId: null },
  };
  const app = await buildApp();
  t.after(() => app.close());

  const stream = await openStream(app, PARTY_ID);

  assert.equal(stream.status, 200);
  assert.deepEqual(bus.snapshots, [{ partyId: PARTY_ID, characterIds: [CHARACTER_ID] }]);
  assert.deepEqual(bus.presence, []);

  await stream.close();
  await settles(() => bus.unsubscribes === 1);
  assert.equal(bus.unsubscribes, 1);
  // Nothing was registered, so nothing is released.
  assert.equal(bus.unregisters, 0);
});
