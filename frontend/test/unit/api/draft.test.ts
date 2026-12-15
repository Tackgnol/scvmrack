import createClient from 'openapi-fetch';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreationScope } from '@/api/creationScope';
import { confirmDraft, createDraft, fetchClasses, rerollDraftSection, type CharacterDraft } from '@/api/draft';
import type { paths } from '@/api/schema';
import { getApiErrorCode, getApiErrorStatus } from '@/utils/errorUtils';

const fetchMock = vi.hoisted(() => vi.fn<typeof fetch>());

vi.mock('@/api', () => ({
  client: createClient<paths>({
    baseUrl: 'http://api.test',
    fetch: (input, init) => fetchMock(input, init),
  }),
}));

const draft: CharacterDraft = {
  classId: 1,
  classless: false,
  seeds: { name: '', stats: '', omens: '', silver: '', origin: '', abilities: '', gear: '', personality: '' },
};

const cases: Array<[CreationScope, string, string]> = [
  [{ kind: 'standalone' }, '', ''],
  [{ kind: 'party-invite', inviteToken: 'invite /+' }, '&invite=invite%20%2F%2B', '&invite=invite%20%2F%2B'],
  [
    { kind: 'obr-room', roomId: 'room /+', playerId: 'player /+' },
    '&obrRoom=room%20%2F%2B&obrPlayer=player%20%2F%2B',
    '&obrRoom=room%20%2F%2B',
  ],
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function recordedRequest(callIndex: number): Request {
  const [first] = fetchMock.mock.calls[callIndex] ?? [];
  if (!(first instanceof Request)) {
    throw new Error(`Expected Request argument at call ${callIndex}`);
  }
  return first;
}

describe('draft API adapter', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async () => jsonResponse({}));
  });

  it.each(cases)('preserves wire query parameters and bodies for %o', async (scope, writeQuery, classQuery) => {
    const { signal } = new AbortController();
    await fetchClasses('pl', signal, scope);
    await createDraft({ classId: 1 }, 'pl', signal, scope);
    await rerollDraftSection(draft, 'stats', 'pl', signal, scope);
    await confirmDraft(draft, 'pl', signal, true, scope);

    const reqs = [0, 1, 2, 3].map(recordedRequest);
    expect(reqs.map((r) => `${r.method} ${new URL(r.url).pathname}${new URL(r.url).search}`)).toEqual([
      `GET /api/characters/classes?locale=pl${classQuery}`,
      `POST /api/characters/draft?locale=pl${writeQuery}`,
      `POST /api/characters/draft/reroll/stats?locale=pl${writeQuery}`,
      `POST /api/characters/new?locale=pl${writeQuery}`,
    ]);

    expect(await reqs[1].json()).toEqual({ classId: 1 });
    expect(await reqs[2].json()).toEqual({ draft });
    expect(await reqs[3].json()).toEqual({ draft, replace: true });
  });

  it('propagates AbortError instead of a parse failure when aborted during an in-flight response', async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(async () => {
      controller.abort();
      // Simulate a truncated/invalid JSON body arriving as the request aborts.
      return new Response('{truncated', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await expect(fetchClasses('en', controller.signal)).rejects.toSatisfy(
      (err: unknown) => err instanceof DOMException && err.name === 'AbortError',
    );
  });

  it('propagates AbortError instead of ApiClientError when aborted before an error response settles', async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce(async () => {
      controller.abort();
      return jsonResponse({ code: 'INTERNAL_ERROR', message: 'boom' }, 500);
    });

    await expect(createDraft({ classId: 1 }, 'en', controller.signal)).rejects.toSatisfy(
      (err: unknown) => err instanceof DOMException && err.name === 'AbortError',
    );
  });

  it('propagates ApiClientError for non-aborted error responses', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ code: 'CLASS_NOT_AVAILABLE', message: 'Removed from pool' }, 409),
    );

    await expect(createDraft({ classId: 1 }, 'en')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof Error &&
        err.name === 'ApiClientError' &&
        getApiErrorStatus(err) === 409 &&
        getApiErrorCode(err) === 'CLASS_NOT_AVAILABLE',
    );
  });

  it('rejects empty 2xx responses with each draft operation fallback message', async () => {
    const emptyOk = () => new Response(null, { status: 204 });
    fetchMock
      .mockResolvedValueOnce(emptyOk())
      .mockResolvedValueOnce(emptyOk())
      .mockResolvedValueOnce(emptyOk())
      .mockResolvedValueOnce(emptyOk());

    await expect(createDraft({ classId: 1 }, 'en')).rejects.toThrow('Failed to roll a draft');
    await expect(rerollDraftSection(draft, 'stats', 'en')).rejects.toThrow('Failed to re-roll');
    await expect(confirmDraft(draft, 'en')).rejects.toThrow('Failed to create character');
    await expect(fetchClasses('en')).rejects.toThrow('Failed to load classes');
  });
});
