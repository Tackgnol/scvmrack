import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { Client } from 'pg';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const baseUrl = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

class CookieJar {
  readonly cookies = new Map<string, string>();

  capture(response: Response): void {
    const setCookies =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [];

    if (setCookies.length === 0) {
      const single = response.headers.get('set-cookie');
      if (single) {
        setCookies.push(single);
      }
    }

    for (const rawCookie of setCookies) {
      const firstChunk = rawCookie.split(';')[0];
      const separator = firstChunk.indexOf('=');
      if (separator <= 0) {
        continue;
      }
      const key = firstChunk.slice(0, separator).trim();
      const value = firstChunk.slice(separator + 1).trim();
      if (!key || !value) {
        continue;
      }
      this.cookies.set(key, value);
    }
  }

  header(): string {
    return [...this.cookies.entries()]
      .map(([key, value]) => `${key}=${value}`)
      .join('; ');
  }

  has(name: string): boolean {
    return this.cookies.has(name);
  }
}

async function request(
  path: string,
  options: {
    method?: string;
    json?: unknown;
    headers?: Record<string, string>;
    jar?: CookieJar;
  } = {}
): Promise<Response> {
  const { method = 'GET', json, headers = {}, jar } = options;

  const requestHeaders: Record<string, string> = { ...headers };
  if (jar) {
    const cookieHeader = jar.header();
    if (cookieHeader) {
      requestHeaders.cookie = cookieHeader;
    }
  }

  let body: string | undefined;
  if (json !== undefined) {
    requestHeaders['content-type'] = 'application/json';
    body = JSON.stringify(json);
  }

  const response = await fetch(new URL(path, baseUrl), {
    method,
    headers: requestHeaders,
    body,
  });

  if (jar) {
    jar.capture(response);
  }
  return response;
}

async function fetchCsrfToken(jar: CookieJar): Promise<string> {
  const response = await request('/api/csrf-token', { jar });
  assert.equal(response.status, 200, 'CSRF token fetch should succeed');
  const { token } = (await response.json()) as { token: string };
  assert.equal(typeof token, 'string');
  return token;
}

async function expectStatus(response: Response, expectedStatus: number): Promise<void> {
  if (response.status === expectedStatus) {
    return;
  }
  const payload = await response.text();
  assert.fail(
    `${response.url} returned ${response.status}, expected ${expectedStatus}. Payload: ${payload}`
  );
}

type ApiErrorPayload = {
  error?: string;
  message?: string;
  code?: string;
  statusCode?: number;
  requestId?: string;
  details?: Array<{ field?: string; message?: string; code?: string }>;
};

type AbilityStat = 'strength' | 'agility' | 'presence' | 'toughness';

type RollValue = {
  source: 'server' | 'table';
  dice?: number[];
  total: number;
};

type ImprovementAbilityRoll = {
  roll: RollValue;
  fromScore: number;
  fromModifier: number;
  toModifier: number;
  toScore: number;
  outcome: 'increase' | 'decrease' | 'same';
};

type ImprovementDraft = {
  sequence: number;
  snapshot: {
    characterUpdatedAt: string;
    maxHp: number;
    silver: number;
    abilities: Record<AbilityStat, number>;
    abilityKeys: string[];
    equipmentFingerprint: string;
    snapshotHash: string;
  };
  hp: {
    check: RollValue;
    fromMaxHp: number;
    succeeds: boolean;
    increase: RollValue | null;
    toMaxHp: number;
  };
  debris:
    | { roll: RollValue; kind: 'nothing' }
    | { roll: RollValue; kind: 'silver'; silver: RollValue; amount: number }
    | { roll: RollValue; kind: 'uncleanScroll'; scroll: RollValue; itemKey: string }
    | { roll: RollValue; kind: 'sacredScroll'; scroll: RollValue; itemKey: string };
  abilities: Record<AbilityStat, ImprovementAbilityRoll>;
  classAbility:
    | { kind: 'none' }
    | { kind: 'newAbility'; added: SpecialtyRoll | null }
    | { kind: 'firstSpecialty'; existing: SpecialtySlot[]; added: SpecialtyRoll | null }
    | {
        kind: 'specialties';
        specialties: Array<{ current: SpecialtySlot; replacement: SpecialtyRoll | null; reroll: boolean }>;
      };
};

type SpecialtySlot = { key: string; rollValue: number };
type SpecialtyRoll = SpecialtySlot & { roll: RollValue };

type ImprovementPreview = {
  id: string;
  characterId: string;
  sequence: number;
  rolledDraft: ImprovementDraft;
  abilityNames: Record<string, string>;
  rulesNote: string | null;
  scrollNames: Record<string, string>;
  snapshotHash: string;
  createdAt: string;
  updatedAt: string;
};

type CharacterPayload = {
  id: string;
  maxHp: number;
  silver: number;
  strength: number;
  agility: number;
  presence: number;
  toughness: number;
};

const abilityStats: AbilityStat[] = ['strength', 'agility', 'presence', 'toughness'];

async function expectApiError(
  response: Response,
  expectedStatus: number,
  expectedCode: string,
  expectedMessage?: string
): Promise<ApiErrorPayload> {
  await expectStatus(response, expectedStatus);

  const payload = (await response.json()) as ApiErrorPayload;
  assert.equal(payload.statusCode, expectedStatus);
  assert.equal(payload.code, expectedCode);
  const requestId = payload.requestId;
  assert.ok(typeof requestId === 'string');
  assert.ok(requestId.length > 0);
  assert.equal(payload.error, payload.message);
  if (expectedMessage) {
    assert.equal(payload.message, expectedMessage);
  } else {
    const message = payload.message;
    assert.ok(typeof message === 'string');
    assert.ok(message.length > 0);
  }

  return payload;
}

test('GET /health returns service status', async () => {
  const response = await request('/health');
  await expectStatus(response, 200);

  const payload = (await response.json()) as { status: string; timestamp: string };
  assert.equal(payload.status, 'ok');
  assert.equal(typeof payload.timestamp, 'string');
  assert.ok(!Number.isNaN(Date.parse(payload.timestamp)));
});

test('GET /api/health returns service status for proxied checks', async () => {
  const response = await request('/api/health');
  await expectStatus(response, 200);

  const payload = (await response.json()) as { status: string; timestamp: string };
  assert.equal(payload.status, 'ok');
  assert.equal(typeof payload.timestamp, 'string');
  assert.ok(!Number.isNaN(Date.parse(payload.timestamp)));
});

test('cookie-less bearer session can create and edit its character without CSRF', async () => {
  const signIn = await request('/api/auth/sign-in/anonymous', { method: 'POST', json: {} });
  await expectStatus(signIn, 200);
  const token = signIn.headers.get('set-auth-token');
  assert.ok(token);
  const headers = { Authorization: 'Bearer ' + token };
  const created = await request('/api/characters/new', { method: 'POST', json: {}, headers });
  await expectStatus(created, 201);
  const character = await created.json() as { id: string };
  const updated = await request('/api/characters/' + character.id, {
    method: 'PATCH', json: { name: 'Tab-only scvm' }, headers,
  });
  await expectStatus(updated, 200);
  assert.equal((await updated.json() as { name: string }).name, 'Tab-only scvm');
});

for (const [name, firstKeys, staleKeys] of [
  ['a stale quantity PATCH cannot erase a saved Hammer', ['rope', 'rope', 'hammer'], ['rope', 'rope', 'rope']],
  ['a stale add-item PATCH cannot undo a saved quantity', ['rope', 'rope', 'rope'], ['rope', 'rope', 'hammer']],
] as const) {
test(name, async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const csrf = await fetchCsrfToken(jar);
  const headers = { 'x-csrf-token': csrf };
  const path = `/api/characters/${id}`;
  const seeded = await request(path, {
    method: 'PATCH', jar, headers, json: { equipment: [{ key: 'rope' }, { key: 'rope' }] },
  });
  await expectStatus(seeded, 200);
  const baseline = await seeded.json() as { updatedAt: string };
  const first = await request(path, {
    method: 'PATCH', jar, headers,
    json: { expectedUpdatedAt: baseline.updatedAt, equipment: firstKeys.map((key) => ({ key })) },
  });
  await expectStatus(first, 200);
  const stale = await request(path, {
    method: 'PATCH', jar, headers,
    json: { expectedUpdatedAt: baseline.updatedAt, equipment: staleKeys.map((key) => ({ key })) },
  });
  await expectApiError(stale, 409, 'CHARACTER_CHANGED', 'Character changed in another tab. Reload before editing again.');
  const reloaded = await request(path, { jar });
  const saved = await reloaded.json() as { equipment: Array<{ key: string }> };
  assert.deepEqual(saved.equipment.map(({ key }) => key), firstKeys);
});
}

test('scalar edits from two tabs carry no version, so independent fields both persist', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const headers = { 'x-csrf-token': await fetchCsrfToken(jar) };
  const path = `/api/characters/${id}`;
  await expectStatus(await request(path, { method: 'PATCH', jar, headers, json: { habit: 'Tab A habit' } }), 200);
  await expectStatus(await request(path, { method: 'PATCH', jar, headers, json: { silver: 42 } }), 200);
  const saved = await (await request(path, { jar })).json() as { habit: string; silver: number };
  assert.equal(saved.habit, 'Tab A habit');
  assert.equal(saved.silver, 42);
});

test('a nameless inventory entry is never stored', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const headers = { 'x-csrf-token': await fetchCsrfToken(jar) };
  const path = `/api/characters/${id}`;
  const phantom = { description: '', uses: [], dice: [], tags: [], modifiers: [] };
  const saved = await request(path, { method: 'PATCH', jar, headers, json: { equipment: [phantom, { key: 'rope' }] } });
  await expectStatus(saved, 200);
  const reloaded = await (await request(path, { jar })).json() as { equipment: Array<{ key?: string }> };
  assert.deepEqual(reloaded.equipment.map(({ key }) => key), ['rope']);
});

test('an unchanged SQL-era timestamp accepts one save and rejects a replay', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  try {
    await database.query("UPDATE characters SET updated_at = '2030-01-01 09:00:00.123456' WHERE id = $1", [id]);
  } finally {
    await database.end();
  }
  const path = `/api/characters/${id}`;
  const baseline = await (await request(path, { jar })).json() as { updatedAt: string };
  const headers = { 'x-csrf-token': await fetchCsrfToken(jar) };
  const json = { expectedUpdatedAt: baseline.updatedAt, equipment: [{ key: 'hammer' }] };
  const saved = await request(path, { method: 'PATCH', jar, headers, json });
  await expectStatus(saved, 200);
  const updated = await saved.json() as { updatedAt: string };
  assert.ok(Date.parse(updated.updatedAt) > Date.parse(baseline.updatedAt));
  const replay = await request(path, { method: 'PATCH', jar, headers, json });
  await expectStatus(replay, 409);
});

test('CSRF protection rejects state-changing requests without token', async () => {
  const jar = new CookieJar();

  // Bootstrap an anonymous session
  const anonResponse = await request('/api/auth/sign-in/anonymous', {
    method: 'POST',
    json: {},
    jar,
  });
  await expectStatus(anonResponse, 200);

  // POST without CSRF token should be rejected
  const noTokenResponse = await request('/api/characters/new', {
    method: 'POST',
    json: {},
    jar,
  });
  await expectStatus(noTokenResponse, 403);

  // POST with invalid CSRF token should be rejected
  const badTokenResponse = await request('/api/characters/new', {
    method: 'POST',
    json: {},
    headers: { 'x-csrf-token': 'completely-bogus-token' },
    jar,
  });
  await expectStatus(badTokenResponse, 403);

  // POST with valid CSRF token should succeed
  const csrfToken = await fetchCsrfToken(jar);
  const goodResponse = await request('/api/characters/new', {
    method: 'POST',
    json: {},
    headers: { 'x-csrf-token': csrfToken },
    jar,
  });
  await expectStatus(goodResponse, 201);
});

test('anonymous session can create, list, fetch and delete character', async () => {
  const jar = new CookieJar();

  // Bootstrap an anonymous session via Better Auth
  const anonResponse = await request('/api/auth/sign-in/anonymous', {
    method: 'POST',
    json: {},
    jar,
  });
  await expectStatus(anonResponse, 200);

  // Fetch a CSRF token
  const csrfToken = await fetchCsrfToken(jar);

  // Create a character
  const createResponse = await request('/api/characters/new', {
    method: 'POST',
    json: {},
    headers: { 'x-csrf-token': csrfToken },
    jar,
  });
  await expectStatus(createResponse, 201);
  const createdCharacter = (await createResponse.json()) as { id: string };
  assert.equal(typeof createdCharacter.id, 'string');

  // List characters
  const listResponse = await request('/api/characters', { jar });
  await expectStatus(listResponse, 200);
  const characters = (await listResponse.json()) as Array<{ id?: string }>;
  assert.equal(Array.isArray(characters), true);
  assert.equal(
    characters.some((character) => character.id === createdCharacter.id),
    true
  );

  // Fetch character
  const fetchResponse = await request(`/api/characters/${createdCharacter.id}`, { jar });
  await expectStatus(fetchResponse, 200);
  const fetchedCharacter = (await fetchResponse.json()) as { id: string };
  assert.equal(fetchedCharacter.id, createdCharacter.id);

  // Fetch a fresh CSRF token before delete
  const csrfToken2 = await fetchCsrfToken(jar);

  // Delete character
  const deleteResponse = await request(`/api/characters/${createdCharacter.id}`, {
    method: 'DELETE',
    headers: { 'x-csrf-token': csrfToken2 },
    jar,
  });
  await expectStatus(deleteResponse, 204);

  // Verify deleted
  const fetchAfterDeleteResponse = await request(`/api/characters/${createdCharacter.id}`, {
    jar,
  });
  await expectApiError(
    fetchAfterDeleteResponse,
    404,
    'CHARACTER_NOT_FOUND',
    'Character not found'
  );
});

test('anonymous OBR exchange carries the session without moving character ownership', async () => {
  const iframeJar = await bootstrapAnonymousSession();
  const characterId = await createCharacter(iframeJar);

  const recipientSecret = crypto.randomUUID() + crypto.randomUUID();
  const issueResponse = await request('/api/auth/obr-exchange/issue', {
    method: 'POST',
    json: { recipientSecret },
    jar: iframeJar,
  });
  await expectStatus(issueResponse, 200);
  const { token } = (await issueResponse.json()) as { token: string };

  const tabJar = new CookieJar();
  const redeemResponse = await request('/api/auth/obr-exchange/redeem', {
    method: 'POST',
    json: { token, recipientSecret },
    jar: tabJar,
  });
  await expectStatus(redeemResponse, 200);

  const tabCharacter = await request(`/api/characters/${characterId}`, {
    jar: tabJar,
  });
  await expectStatus(tabCharacter, 200);

  const iframeCharacter = await request(`/api/characters/${characterId}`, {
    jar: iframeJar,
  });
  await expectStatus(iframeCharacter, 200);

  assert.equal((await tabCharacter.json() as { id: string }).id, characterId);
  assert.equal((await iframeCharacter.json() as { id: string }).id, characterId);
});

test('DELETE /api/characters/:id returns 404 when the same character is deleted twice', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const csrf = await fetchCsrfToken(jar);

  const firstDeleteResponse = await request(`/api/characters/${id}`, {
    method: 'DELETE',
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  await expectStatus(firstDeleteResponse, 204);

  const secondCsrf = await fetchCsrfToken(jar);
  const secondDeleteResponse = await request(`/api/characters/${id}`, {
    method: 'DELETE',
    headers: { 'x-csrf-token': secondCsrf },
    jar,
  });
  await expectApiError(
    secondDeleteResponse,
    404,
    'CHARACTER_NOT_FOUND',
    'Character not found'
  );
});

// ── Helpers used by tests below ───────────────────────────────────────────────

async function bootstrapAnonymousSession(): Promise<CookieJar> {
  const jar = new CookieJar();
  const response = await request('/api/auth/sign-in/anonymous', { method: 'POST', json: {}, jar });
  assert.equal(response.status, 200, 'anonymous sign-in should succeed');
  return jar;
}

async function createCharacter(jar: CookieJar): Promise<string> {
  const csrf = await fetchCsrfToken(jar);
  const response = await request('/api/characters/new', {
    method: 'POST',
    json: {},
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  assert.equal(response.status, 201, 'character creation should succeed');
  const { id } = (await response.json()) as { id: string };
  assert.equal(typeof id, 'string');
  return id;
}

async function createCharacterWithBody(
  jar: CookieJar,
  body: Record<string, unknown>
): Promise<string> {
  const csrf = await fetchCsrfToken(jar);
  const response = await request('/api/characters/new', {
    method: 'POST',
    json: body,
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  assert.equal(response.status, 201, 'character creation should succeed');
  const { id } = (await response.json()) as { id: string };
  assert.equal(typeof id, 'string');
  return id;
}

function tableRoll(total: number): RollValue {
  return { source: 'table', total };
}

function scoreToModifier(score: number): number {
  if (score <= 4) {
    return -3;
  }
  if (score <= 6) {
    return -2;
  }
  if (score <= 8) {
    return -1;
  }
  if (score <= 12) {
    return 0;
  }
  if (score <= 14) {
    return 1;
  }
  if (score <= 16) {
    return 2;
  }
  if (score <= 18) {
    return 3;
  }
  if (score === 19) {
    return 4;
  }
  if (score === 20) {
    return 5;
  }
  return 6;
}

function modifierToCanonicalScore(modifier: number): number {
  switch (modifier) {
    case -3:
      return 4;
    case -2:
      return 5;
    case -1:
      return 7;
    case 0:
      return 9;
    case 1:
      return 13;
    case 2:
      return 15;
    case 3:
      return 17;
    case 4:
      return 19;
    case 5:
      return 20;
    default:
      return 21;
  }
}

function tableAbilityImprovement(fromScore: number): ImprovementAbilityRoll {
  const roll = tableRoll(6);
  const fromModifier = scoreToModifier(fromScore);
  const toModifier = Math.min(6, fromModifier + 1);
  const toScore = modifierToCanonicalScore(toModifier);

  return {
    roll,
    fromScore,
    fromModifier,
    toModifier,
    toScore,
    outcome: toModifier > fromModifier ? 'increase' : 'same',
  };
}

function buildTableEditedImprovement(preview: ImprovementPreview): {
  draft: ImprovementDraft;
  expected: {
    maxHp: number;
    silver: number;
    abilities: Record<AbilityStat, number>;
  };
} {
  const snapshot = preview.rolledDraft.snapshot;
  const abilities = Object.fromEntries(
    abilityStats.map((stat) => [stat, tableAbilityImprovement(snapshot.abilities[stat])])
  ) as Record<AbilityStat, ImprovementAbilityRoll>;
  const expectedAbilities = Object.fromEntries(
    abilityStats.map((stat) => [stat, abilities[stat].toScore])
  ) as Record<AbilityStat, number>;

  return {
    draft: {
      ...preview.rolledDraft,
      hp: {
        check: tableRoll(Math.max(6, snapshot.maxHp)),
        fromMaxHp: snapshot.maxHp,
        succeeds: true,
        increase: tableRoll(1),
        toMaxHp: snapshot.maxHp + 1,
      },
      debris: {
        roll: tableRoll(4),
        kind: 'silver',
        silver: tableRoll(3),
        amount: 3,
      },
      abilities,
      classAbility: { kind: 'none' },
    },
    expected: {
      maxHp: snapshot.maxHp + 1,
      silver: snapshot.silver + 3,
      abilities: expectedAbilities,
    },
  };
}

// ── PATCH /api/characters/:id ─────────────────────────────────────────────────────

test('replaying a landed save with its save id reads back instead of conflicting', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const path = `/api/characters/${id}`;
  const baseline = await (await request(path, { jar })).json() as { updatedAt: string };
  const headers = { 'x-csrf-token': await fetchCsrfToken(jar) };
  const json = { expectedUpdatedAt: baseline.updatedAt, saveId: randomUUID(), equipment: [{ key: 'hammer' }] };
  await expectStatus(await request(path, { method: 'PATCH', jar, headers, json }), 200);

  const replay = await request(path, { method: 'PATCH', jar, headers, json });
  await expectStatus(replay, 200);
  assert.deepEqual((await replay.json() as { equipment: Array<{ key: string }> }).equipment.map(({ key }) => key), ['hammer']);
  const otherSave = await request(path, { method: 'PATCH', jar, headers, json: { ...json, saveId: randomUUID() } });
  await expectStatus(otherSave, 409);
});

test('retrying a landed save after another tab saved keeps the newer edit and the version', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const path = `/api/characters/${id}`;
  const headers = { 'x-csrf-token': await fetchCsrfToken(jar) };
  const firstTab = { saveId: randomUUID(), currentHp: 0 };
  await expectStatus(await request(path, { method: 'PATCH', jar, headers, json: firstTab }), 200);
  const secondTab = await request(path, { method: 'PATCH', jar, headers, json: { saveId: randomUUID(), currentHp: 1 } });
  await expectStatus(secondTab, 200);
  const newer = await secondTab.json() as { currentHp: number; updatedAt: string };

  const retry = await request(path, { method: 'PATCH', jar, headers, json: firstTab });
  await expectStatus(retry, 200);
  const replayed = await retry.json() as { currentHp: number; updatedAt: string };
  assert.equal(replayed.currentHp, 1);
  assert.equal(replayed.updatedAt, newer.updatedAt);
});

test('a retry days after its save landed still keeps the newer edit', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const path = `/api/characters/${id}`;
  const headers = { 'x-csrf-token': await fetchCsrfToken(jar) };
  const oldSave = { saveId: randomUUID(), currentHp: 0 };
  await expectStatus(await request(path, { method: 'PATCH', jar, headers, json: oldSave }), 200);
  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  try {
    await database.query(
      "UPDATE character_save_receipts SET created_at = now() - interval '30 days' WHERE character_id = $1",
      [id]
    );
  } finally {
    await database.end();
  }
  const newer = await request(path, { method: 'PATCH', jar, headers, json: { saveId: randomUUID(), currentHp: 1 } });
  await expectStatus(newer, 200);
  const newerBody = await newer.json() as { updatedAt: string };

  const retry = await request(path, { method: 'PATCH', jar, headers, json: oldSave });
  await expectStatus(retry, 200);
  const replayed = await retry.json() as { currentHp: number; updatedAt: string };
  assert.equal(replayed.currentHp, 1);
  assert.equal(replayed.updatedAt, newerBody.updatedAt);
});

test('PATCH /api/characters/:id updates character fields and returns updated character', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const csrf = await fetchCsrfToken(jar);

  const patchResponse = await request(`/api/characters/${id}`, {
    method: 'PATCH',
    json: { name: 'Grimdark Hero' },
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  await expectStatus(patchResponse, 200);

  const updated = (await patchResponse.json()) as { id: string; name?: string };
  assert.equal(updated.id, id);
  assert.equal(updated.name, 'Grimdark Hero');
});

test('PATCH /api/characters/:id with empty body returns 400', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);
  const csrf = await fetchCsrfToken(jar);

  const patchResponse = await request(`/api/characters/${id}`, {
    method: 'PATCH',
    json: {},
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  await expectApiError(
    patchResponse,
    400,
    'EMPTY_CHARACTER_UPDATE',
    'No valid fields to update'
  );
});

test('PATCH /api/characters/:id requires CSRF token', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);

  const patchResponse = await request(`/api/characters/${id}`, {
    method: 'PATCH',
    json: { name: 'Should Fail' },
    jar,
  });
  await expectStatus(patchResponse, 403);
});

test('POST /api/characters/:id/improvements/:improvementId/apply applies a full table-edited improvement', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacterWithBody(jar, { classId: 1 });

  const previewCsrf = await fetchCsrfToken(jar);
  const previewResponse = await request(`/api/characters/${id}/improvements/preview`, {
    method: 'POST',
    headers: { 'x-csrf-token': previewCsrf },
    jar,
  });
  await expectStatus(previewResponse, 200);

  const preview = (await previewResponse.json()) as ImprovementPreview;
  assert.equal(preview.characterId, id);
  assert.equal(preview.sequence, 1);
  assert.equal(preview.rolledDraft.classAbility.kind, 'none');

  const reopenCsrf = await fetchCsrfToken(jar);
  const reopenResponse = await request(`/api/characters/${id}/improvements/preview`, {
    method: 'POST',
    headers: { 'x-csrf-token': reopenCsrf },
    jar,
  });
  await expectStatus(reopenResponse, 200);

  const reopenedPreview = (await reopenResponse.json()) as ImprovementPreview;
  assert.equal(reopenedPreview.id, preview.id);
  assert.deepEqual(reopenedPreview.rolledDraft, preview.rolledDraft);

  const { draft, expected } = buildTableEditedImprovement(preview);
  const applyCsrf = await fetchCsrfToken(jar);
  const applyResponse = await request(
    `/api/characters/${id}/improvements/${preview.id}/apply?locale=en`,
    {
      method: 'POST',
      json: { draft },
      headers: { 'x-csrf-token': applyCsrf },
      jar,
    }
  );
  await expectStatus(applyResponse, 200);

  const applied = (await applyResponse.json()) as CharacterPayload;
  assert.equal(applied.id, id);
  assert.equal(applied.maxHp, expected.maxHp);
  assert.equal(applied.silver, expected.silver);
  for (const stat of abilityStats) {
    assert.equal(applied[stat], expected.abilities[stat], `${stat} should be applied`);
  }

  const fetchResponse = await request(`/api/characters/${id}`, { jar });
  await expectStatus(fetchResponse, 200);
  const persisted = (await fetchResponse.json()) as CharacterPayload;
  assert.equal(persisted.maxHp, expected.maxHp);
  assert.equal(persisted.silver, expected.silver);
  for (const stat of abilityStats) {
    assert.equal(persisted[stat], expected.abilities[stat], `${stat} should persist`);
  }

  const nextPreviewCsrf = await fetchCsrfToken(jar);
  const nextPreviewResponse = await request(`/api/characters/${id}/improvements/preview`, {
    method: 'POST',
    headers: { 'x-csrf-token': nextPreviewCsrf },
    jar,
  });
  await expectStatus(nextPreviewResponse, 200);

  const nextPreview = (await nextPreviewResponse.json()) as ImprovementPreview;
  assert.equal(nextPreview.sequence, 2);
  assert.equal(nextPreview.rolledDraft.snapshot.maxHp, expected.maxHp);
  assert.equal(nextPreview.rolledDraft.snapshot.silver, expected.silver);
  for (const stat of abilityStats) {
    assert.equal(nextPreview.rolledDraft.snapshot.abilities[stat], expected.abilities[stat]);
  }
});

test('a concurrent inventory save makes Getting Better roll back without losing the edit', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacterWithBody(jar, { classId: 1 });
  const path = `/api/characters/${id}`;
  const previewResponse = await request(`${path}/improvements/preview`, {
    method: 'POST',
    headers: { 'x-csrf-token': await fetchCsrfToken(jar) },
    jar,
  });
  await expectStatus(previewResponse, 200);
  const preview = (await previewResponse.json()) as ImprovementPreview;
  const { draft } = buildTableEditedImprovement(preview);
  draft.debris = {
    kind: 'uncleanScroll',
    roll: tableRoll(5),
    scroll: tableRoll(1),
    itemKey: 'scroll.unclean.1',
  };
  const headers = { 'x-csrf-token': await fetchCsrfToken(jar) };

  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  try {
    await database.query('BEGIN');
    await database.query('SELECT id FROM character_improvements WHERE id = $1 FOR UPDATE', [
      preview.id,
    ]);

    const apply = request(`${path}/improvements/${preview.id}/apply`, {
      method: 'POST',
      headers,
      jar,
      json: { draft },
    });
    const saveWhileApplyWaits = async () => {
      try {
        // The apply has read its snapshot once it blocks trying to claim this row.
        const deadline = Date.now() + 4_000;
        while (true) {
          const { rows } = await database.query<{ blocked: boolean }>(`
            SELECT EXISTS (
              SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))
            ) AS blocked
          `);
          if (rows[0].blocked) {
            break;
          }
          assert.ok(Date.now() < deadline, 'apply did not reach the locked improvement row');
          await delay(20);
        }

        const response = await request(path, {
          method: 'PATCH',
          headers,
          jar,
          json: {
            expectedUpdatedAt: preview.rolledDraft.snapshot.characterUpdatedAt,
            equipment: [{ key: 'hammer' }],
          },
        });
        await expectStatus(response, 200);
      } finally {
        await database.query('ROLLBACK');
      }
    };
    const [applyResult, saveResult] = await Promise.allSettled([apply, saveWhileApplyWaits()]);
    if (saveResult.status === 'rejected') {
      throw saveResult.reason;
    }
    if (applyResult.status === 'rejected') {
      throw applyResult.reason;
    }
    await expectApiError(
      applyResult.value,
      409,
      'STALE_IMPROVEMENT_PREVIEW',
      'The character changed after this preview was rolled'
    );

    const savedResponse = await request(path, { jar });
    await expectStatus(savedResponse, 200);
    const saved = (await savedResponse.json()) as { equipment: Array<{ key: string }> };
    assert.deepEqual(saved.equipment.map(({ key }) => key), ['hammer']);
    const { rows } = await database.query(
      'SELECT applied, applied_at FROM character_improvements WHERE id = $1',
      [preview.id]
    );
    assert.deepEqual(rows, [{ applied: null, applied_at: null }]);
  } finally {
    await database.end();
  }
});

test('Owlbear-authorized Getting Better apply revokes with 403 if the player binding is cleared mid-flight', async () => {
  const ownerJar = await bootstrapAnonymousSession();
  const roomId = `it-gb-revoke-${randomUUID()}`;
  const playerId = 'obr-player-1';
  const createResponse = await request(
    `/api/characters/new?obrRoom=${roomId}&obrPlayer=${playerId}`,
    {
      method: 'POST',
      headers: { 'x-csrf-token': await fetchCsrfToken(ownerJar) },
      jar: ownerJar,
      json: { classId: 1 },
    }
  );
  await expectStatus(createResponse, 201);
  const created = (await createResponse.json()) as { id: string; maxHp: number };
  const path = `/api/characters/${created.id}`;

  const obrJar = await bootstrapAnonymousSession();
  const obrHeaders = {
    'x-csrf-token': await fetchCsrfToken(obrJar),
    'x-obr-room-id': roomId,
    'x-obr-player-id': playerId,
  };

  const previewResponse = await request(`${path}/improvements/preview?locale=en`, {
    method: 'POST',
    headers: obrHeaders,
    jar: obrJar,
  });
  await expectStatus(previewResponse, 200);
  const preview = (await previewResponse.json()) as ImprovementPreview;

  const rerollResponse = await request(
    `${path}/improvements/${preview.id}/reroll/hp?locale=en`,
    {
      method: 'POST',
      headers: obrHeaders,
      jar: obrJar,
    }
  );
  await expectStatus(rerollResponse, 200);
  const rerolled = (await rerollResponse.json()) as ImprovementPreview;
  const { draft } = buildTableEditedImprovement(rerolled);

  const database = new Client({ connectionString: process.env.DATABASE_URL });
  await database.connect();
  try {
    await database.query('BEGIN');
    // Hold the room advisory lock so apply passes loadOwnedCharacter, then blocks
    // at the start of applyInTransaction while we clear the player binding.
    await database.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`room:${roomId}`]);

    const apply = request(`${path}/improvements/${preview.id}/apply?locale=en`, {
      method: 'POST',
      headers: obrHeaders,
      jar: obrJar,
      json: { draft },
    });
    const revokeWhileApplyWaits = async () => {
      try {
        const deadline = Date.now() + 4_000;
        while (true) {
          const { rows } = await database.query<{ blocked: boolean }>(`
            SELECT EXISTS (
              SELECT 1 FROM pg_stat_activity WHERE pg_backend_pid() = ANY(pg_blocking_pids(pid))
            ) AS blocked
          `);
          if (rows[0].blocked) {
            break;
          }
          assert.ok(Date.now() < deadline, 'apply did not reach the room advisory lock');
          await delay(20);
        }

        await database.query(
          'DELETE FROM obr_player_character_bindings WHERE obr_room_id = $1 AND obr_player_id = $2',
          [roomId, playerId]
        );
        await database.query('COMMIT');
      } catch (err) {
        await database.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    };

    const [applyResult, revokeResult] = await Promise.allSettled([
      apply,
      revokeWhileApplyWaits(),
    ]);
    if (revokeResult.status === 'rejected') {
      throw revokeResult.reason;
    }
    if (applyResult.status === 'rejected') {
      throw applyResult.reason;
    }
    await expectApiError(
      applyResult.value,
      403,
      'FORBIDDEN_CHARACTER',
      "You don't own this scvm"
    );

    const { rows: impRows } = await database.query(
      'SELECT applied, applied_at FROM character_improvements WHERE id = $1',
      [preview.id]
    );
    assert.deepEqual(impRows, [{ applied: null, applied_at: null }]);
    const { rows: charRows } = await database.query<{ max_hp: number }>(
      'SELECT max_hp FROM characters WHERE id = $1',
      [created.id]
    );
    assert.equal(charRows[0]?.max_hp, created.maxHp);
  } finally {
    await database.end();
  }
});

test('room-only guest replacement racing Owlbear-authorized Getting Better apply never deadlocks', async () => {
  const rooms = Array.from({ length: 6 }, () => `it-gb-race-${randomUUID()}`);
  const outcomes = await Promise.all(
    rooms.map(async (roomId) => {
      const ownerJar = await bootstrapAnonymousSession();
      const playerId = 'racer-player';
      const ownerCsrf = await fetchCsrfToken(ownerJar);
      const createdRes = await request(
        `/api/characters/new?obrRoom=${roomId}&obrPlayer=${playerId}`,
        {
          method: 'POST',
          headers: { 'x-csrf-token': ownerCsrf },
          jar: ownerJar,
          json: { classId: 1 },
        }
      );
      await expectStatus(createdRes, 201);
      const created = (await createdRes.json()) as { id: string };

      const obrJar = await bootstrapAnonymousSession();
      const obrHeaders = {
        'x-csrf-token': await fetchCsrfToken(obrJar),
        'x-obr-room-id': roomId,
        'x-obr-player-id': playerId,
      };
      const previewRes = await request(
        `/api/characters/${created.id}/improvements/preview?locale=en`,
        { method: 'POST', headers: obrHeaders, jar: obrJar }
      );
      await expectStatus(previewRes, 200);
      const preview = (await previewRes.json()) as ImprovementPreview;
      const { draft } = buildTableEditedImprovement(preview);

      const [applyRes, replaceRes] = await Promise.all([
        request(`/api/characters/${created.id}/improvements/${preview.id}/apply?locale=en`, {
          method: 'POST',
          headers: obrHeaders,
          jar: obrJar,
          json: { draft },
        }),
        request(`/api/characters/new?obrRoom=${roomId}&obrPlayer=${playerId}`, {
          method: 'POST',
          headers: { 'x-csrf-token': ownerCsrf },
          jar: ownerJar,
          json: { classId: 2, replace: true },
        }),
      ]);

      return {
        roomId,
        applyStatus: applyRes.status,
        applyBody: await applyRes.text(),
        replaceStatus: replaceRes.status,
        replaceBody: await replaceRes.text(),
      };
    })
  );

  for (const outcome of outcomes) {
    assert.equal(
      outcome.replaceStatus,
      201,
      `replace ${outcome.roomId}: ${outcome.replaceStatus} ${outcome.replaceBody}`
    );
    assert.ok(
      [200, 403, 404].includes(outcome.applyStatus),
      `apply ${outcome.roomId}: ${outcome.applyStatus} ${outcome.applyBody}`
    );
  }
});

test('Gutterborn Scum is a Specialist: specialties resolve from translations, then turn into toggles', async () => {
  const jar = await bootstrapAnonymousSession();
  const id = await createCharacterWithBody(jar, { classId: 2 });

  const plCsrf = await fetchCsrfToken(jar);
  const plResponse = await request(`/api/characters/${id}/improvements/preview?locale=pl`, {
    method: 'POST',
    headers: { 'x-csrf-token': plCsrf },
    jar,
  });
  await expectStatus(plResponse, 200);
  const plPreview = (await plResponse.json()) as ImprovementPreview;
  const first = plPreview.rolledDraft.classAbility;
  assert.equal(first.kind, 'firstSpecialty');
  if (first.kind !== 'firstSpecialty' || !first.added) {
    return;
  }
  assert.equal(first.existing.length, 1);

  const keys = [first.existing[0].key, first.added.key];
  for (const key of keys) {
    assert.ok(plPreview.abilityNames[key]);
    assert.notEqual(plPreview.abilityNames[key], key);
  }

  const enCsrf = await fetchCsrfToken(jar);
  const enResponse = await request(`/api/characters/${id}/improvements/preview?locale=en`, {
    method: 'POST',
    headers: { 'x-csrf-token': enCsrf },
    jar,
  });
  await expectStatus(enResponse, 200);
  const enPreview = (await enResponse.json()) as ImprovementPreview;
  assert.equal(enPreview.id, plPreview.id);
  for (const key of keys) {
    assert.ok(enPreview.abilityNames[key]);
    assert.notEqual(enPreview.abilityNames[key], plPreview.abilityNames[key]);
  }

  const applyCsrf = await fetchCsrfToken(jar);
  const applyResponse = await request(
    `/api/characters/${id}/improvements/${enPreview.id}/apply?locale=en`,
    {
      method: 'POST',
      json: { draft: enPreview.rolledDraft },
      headers: { 'x-csrf-token': applyCsrf },
      jar,
    }
  );
  await expectStatus(applyResponse, 200);

  const laterCsrf = await fetchCsrfToken(jar);
  const laterResponse = await request(`/api/characters/${id}/improvements/preview?locale=en`, {
    method: 'POST',
    headers: { 'x-csrf-token': laterCsrf },
    jar,
  });
  await expectStatus(laterResponse, 200);
  const later = ((await laterResponse.json()) as ImprovementPreview).rolledDraft.classAbility;
  assert.equal(later.kind, 'specialties');
  if (later.kind !== 'specialties') {
    return;
  }
  assert.deepEqual(
    later.specialties.map((choice) => [choice.current.key, choice.reroll]),
    keys.map((key) => [key, false]),
  );
});

// ── Ownership enforcement ─────────────────────────────────────────────────────

test('GET /api/characters/:id returns 403 for a character owned by a different session', async () => {
  const ownerJar = await bootstrapAnonymousSession();
  const id = await createCharacter(ownerJar);

  // Different session — no access
  const otherJar = await bootstrapAnonymousSession();
  const getResponse = await request(`/api/characters/${id}`, { jar: otherJar });
  await expectApiError(
    getResponse,
    403,
    'CHARACTER_ACCESS_DENIED',
    "You don't have access to this scvm"
  );
});

test('PATCH /api/characters/:id returns 403 for a character owned by a different session', async () => {
  const ownerJar = await bootstrapAnonymousSession();
  const id = await createCharacter(ownerJar);

  const otherJar = await bootstrapAnonymousSession();
  const csrf = await fetchCsrfToken(otherJar);
  const patchResponse = await request(`/api/characters/${id}`, {
    method: 'PATCH',
    json: { name: 'Stolen' },
    headers: { 'x-csrf-token': csrf },
    jar: otherJar,
  });
  await expectApiError(
    patchResponse,
    403,
    'CHARACTER_ACCESS_DENIED',
    "You don't have access to this scvm"
  );
});

test('DELETE /api/characters/:id returns 403 for a character owned by a different session', async () => {
  const ownerJar = await bootstrapAnonymousSession();
  const id = await createCharacter(ownerJar);

  const otherJar = await bootstrapAnonymousSession();
  const csrf = await fetchCsrfToken(otherJar);
  const deleteResponse = await request(`/api/characters/${id}`, {
    method: 'DELETE',
    headers: { 'x-csrf-token': csrf },
    jar: otherJar,
  });
  await expectApiError(
    deleteResponse,
    403,
    'CHARACTER_ACCESS_DENIED',
    "You don't have access to this scvm"
  );
});

test('GET /api/characters/:id returns 401 with no session', async () => {
  const ownerJar = await bootstrapAnonymousSession();
  const id = await createCharacter(ownerJar);

  const response = await request(`/api/characters/${id}`); // no jar
  await expectApiError(response, 401, 'SESSION_REQUIRED', 'Session required');
});

// ── Input validation ──────────────────────────────────────────────────────────

test('GET /api/characters/:id returns 400 for a non-UUID id', async () => {
  const jar = await bootstrapAnonymousSession();
  const response = await request('/api/characters/not-a-valid-uuid', { jar });
  const payload = await expectApiError(response, 400, 'VALIDATION_ERROR');
  assert.ok(payload.details?.some((detail) => detail.field === 'id'));
});

test('PATCH /api/characters/:id returns 400 for a non-UUID id', async () => {
  const jar = await bootstrapAnonymousSession();
  const csrf = await fetchCsrfToken(jar);
  const response = await request('/api/characters/not-a-valid-uuid', {
    method: 'PATCH',
    json: { name: 'x' },
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  const payload = await expectApiError(response, 400, 'VALIDATION_ERROR');
  assert.ok(payload.details?.some((detail) => detail.field === 'id'));
});

// ── GET /api/characters/count ─────────────────────────────────────────────────────

test('GET /api/characters/count returns a numeric total (public endpoint)', async () => {
  const beforeResponse = await request('/api/characters/count');
  await expectStatus(beforeResponse, 200);
  const beforePayload = (await beforeResponse.json()) as { total: number };
  assert.equal(typeof beforePayload.total, 'number');

  const jar = await bootstrapAnonymousSession();
  const id = await createCharacter(jar);

  const afterCreateResponse = await request('/api/characters/count');
  await expectStatus(afterCreateResponse, 200);
  const afterCreatePayload = (await afterCreateResponse.json()) as { total: number };
  assert.equal(typeof afterCreatePayload.total, 'number');
  assert.ok(
    afterCreatePayload.total > beforePayload.total,
    `expected public character count to increase after creating ${id}`
  );

  const csrf = await fetchCsrfToken(jar);
  const deleteResponse = await request(`/api/characters/${id}`, {
    method: 'DELETE',
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  await expectStatus(deleteResponse, 204);
});

// ── GET /api/equipment/search ─────────────────────────────────────────────────────

test('GET /api/equipment/search returns an array of matching items', async () => {
  const response = await request('/api/equipment/search?q=sword');
  await expectStatus(response, 200);
  const items = (await response.json()) as Array<{ name?: string; key?: string }>;
  assert.equal(Array.isArray(items), true);
  assert.ok(items.length > 0, 'expected sword query to return at least one item');
  assert.ok(
    items.some((item) => {
      const haystack = `${item.name ?? ''} ${item.key ?? ''}`.toLowerCase();
      return haystack.includes('sword');
    }),
    'expected at least one search result to match the sword query'
  );
});

test('GET /api/equipment/search result items have expected shape', async () => {
  const response = await request('/api/equipment/search?q=a&limit=5');
  await expectStatus(response, 200);
  const items = (await response.json()) as Array<{
    itemType: string;
    id: number;
    key: string;
    name: string;
  }>;
  assert.equal(Array.isArray(items), true);
  for (const item of items) {
    assert.ok(['weapon', 'armor', 'equipment', 'pet'].includes(item.itemType), `unexpected itemType: ${item.itemType}`);
    assert.equal(typeof item.id, 'number');
    assert.equal(typeof item.key, 'string');
    assert.equal(typeof item.name, 'string');
  }
});

test('GET /api/equipment/search returns 400 when q param is missing', async () => {
  const response = await request('/api/equipment/search');
  const payload = await expectApiError(response, 400, 'VALIDATION_ERROR');
  assert.ok(payload.details?.some((detail) => detail.field === 'q'));
});

test('GET /api/equipment/search returns 400 when q param is blank', async () => {
  const response = await request('/api/equipment/search?q=%20%20');
  await expectApiError(
    response,
    400,
    'EMPTY_SEARCH_QUERY',
    'Search query is required'
  );
});

// ── Character generation shape invariants ─────────────────────────────────────

test('POST /api/characters/new returns a fully-shaped character', async () => {
  const jar = await bootstrapAnonymousSession();
  const csrf = await fetchCsrfToken(jar);

  const response = await request('/api/characters/new', {
    method: 'POST',
    json: {},
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  await expectStatus(response, 201);

  const char = (await response.json()) as Record<string, unknown>;

  assert.equal(typeof char.id, 'string', 'id should be a string (UUID)');
  assert.ok((char.id as string).length > 0, 'id should be non-empty');
  assert.match(
    char.id as string,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'id should be a valid UUID'
  );

  assert.equal(typeof char.name, 'string', 'name should be a string');
  assert.ok((char.name as string).length > 0, 'name should be non-empty');

  for (const stat of ['strength', 'agility', 'presence', 'toughness'] as const) {
    assert.ok(Number.isInteger(char[stat] as number), `${stat} should be an integer`);
  }

  assert.ok(Number.isInteger(char.currentHp as number), 'currentHp should be an integer');
  assert.ok((char.currentHp as number) >= 1, 'currentHp should be >= 1');

  assert.ok(Number.isInteger(char.maxHp as number), 'maxHp should be an integer');
  assert.ok((char.maxHp as number) >= 1, 'maxHp should be >= 1');

  assert.ok(Number.isInteger(char.omens as number), 'omens should be an integer');
  assert.ok((char.omens as number) >= 0, 'omens should be >= 0');

  assert.ok(Number.isInteger(char.maxOmens as number), 'maxOmens should be an integer');
  assert.ok((char.maxOmens as number) >= 0, 'maxOmens should be >= 0');

  assert.ok(Number.isInteger(char.silver as number), 'silver should be an integer');
  assert.ok((char.silver as number) >= 0, 'silver should be >= 0');

  assert.ok(Array.isArray(char.abilities), 'abilities should be an array');
  assert.ok(Array.isArray(char.equipment), 'equipment should be an array');
  assert.ok(Array.isArray(char.storage), 'storage should be an array');
  assert.ok(Array.isArray(char.equippedWeapons), 'equippedWeapons should be an array');

  assert.ok(Number.isInteger(char.encumbrance as number), 'encumbrance should be an integer');
  assert.ok(Number.isInteger(char.maxEncumbrance as number), 'maxEncumbrance should be an integer');

  assert.equal(typeof char.createdAt, 'string', 'createdAt should be a string');
  assert.ok(
    !Number.isNaN(Date.parse(char.createdAt as string)),
    'createdAt should parse as a valid date'
  );
});

test('POST /api/characters/new with explicit classId returns a character bound to that class', async () => {
  const jar = await bootstrapAnonymousSession();
  const csrf = await fetchCsrfToken(jar);

  const response = await request('/api/characters/new', {
    method: 'POST',
    json: { classId: 1 },
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  await expectStatus(response, 201);

  const char = (await response.json()) as Record<string, unknown>;

  assert.equal(char.classId, 1, 'classId should equal the requested classId (1)');
  // classId 1 is "Fanged Deserter" in the seed data
  assert.equal(
    typeof char.className,
    'string',
    'className should be a string (classId 1 = "Fanged Deserter" in seed data)'
  );
  assert.ok((char.className as string).length > 0, 'className should be non-empty');
});

test('POST /api/characters/new — inventory items with use_effect have boolean uses arrays', async () => {
  const jar = await bootstrapAnonymousSession();
  const csrf = await fetchCsrfToken(jar);

  const response = await request('/api/characters/new', {
    method: 'POST',
    json: {},
    headers: { 'x-csrf-token': csrf },
    jar,
  });
  await expectStatus(response, 201);

  const char = (await response.json()) as {
    equipment: Array<Record<string, unknown>>;
    storage: Array<Record<string, unknown>>;
  };

  const allItems = [...char.equipment, ...char.storage];

  for (const item of allItems) {
    if (!Object.prototype.hasOwnProperty.call(item, 'uses')) {
      continue;
    }
    assert.ok(
      Array.isArray(item.uses),
      `item.uses should be an array, got ${typeof item.uses} for item: ${JSON.stringify(item)}`
    );
    for (const use of item.uses as unknown[]) {
      assert.equal(
        typeof use,
        'boolean',
        `each element of item.uses should be boolean, got ${typeof use} for item: ${JSON.stringify(item)}`
      );
    }
  }
});

// ── GET /api/equipment/:itemType/:id ──────────────────────────────────────────

test('GET /api/equipment/:itemType/:id returns a full item for each valid type', async () => {
  const searchResponse = await request('/api/equipment/search?q=a&limit=4');
  await expectStatus(searchResponse, 200);
  const searchItems = (await searchResponse.json()) as Array<{
    itemType: 'weapon' | 'armor' | 'equipment' | 'pet';
    id: number;
    key: string;
    name: string;
  }>;

  // Build a map of itemType -> first seen id (search may not return all four types)
  const byType = new Map<string, number>();
  for (const item of searchItems) {
    if (!byType.has(item.itemType)) {
      byType.set(item.itemType, item.id);
    }
  }

  for (const [itemType, id] of byType.entries()) {
    const response = await request(`/api/equipment/${itemType}/${id}`);
    await expectStatus(response, 200);
    const body = (await response.json()) as Record<string, unknown>;
    assert.equal(typeof body.key, 'string', `${itemType}/${id}: key should be a string`);
    assert.ok((body.key as string).length > 0, `${itemType}/${id}: key should be non-empty`);
    assert.equal(typeof body.id, 'number', `${itemType}/${id}: id should be a number`);
    assert.equal(body.id, id, `${itemType}/${id}: id in response should match requested id`);
  }
});

test('GET /api/equipment/:itemType/:id returns 404 for a non-existent id', async () => {
  const response = await request('/api/equipment/weapon/999999');
  await expectApiError(response, 404, 'ITEM_NOT_FOUND');
});

test('GET /api/equipment/:itemType/:id returns 400 for invalid itemType', async () => {
  const response = await request('/api/equipment/potion/1');
  await expectApiError(response, 400, 'VALIDATION_ERROR');
});
