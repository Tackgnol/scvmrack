import { renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { QueryClient } from '@tanstack/react-query';
import { useCharacterActions } from '@/hooks/useCharacterActions';
import { partyKeys, replacePartyMember } from '@/api/party';
import { classPoolKeys } from '@/features/classPool/classPoolKeys';
import { trackEvent } from '@/analytics/googleAnalytics';

vi.mock('@/api/party', () => ({
  partyKeys: {
    detail: (partyId: string) =>
      ['get', '/api/parties/{id}', { params: { path: { id: partyId } } }] as const,
    roster: () => ['get', '/api/characters'] as const,
  },
  replacePartyMember: vi.fn(),
}));

vi.mock('@/analytics/googleAnalytics', () => ({
  trackEvent: vi.fn(),
}));

type HarnessOverrides = {
  characterId?: string | null;
  partyId?: string | null;
  isSessionExpired?: boolean;
};

function createHarness(overrides: HarnessOverrides = {}) {
  const createMutate = vi.fn();
  const deleteMutate = vi.fn();
  const invalidateQueries = vi.fn().mockResolvedValue(undefined);
  const setCharacterId = vi.fn().mockResolvedValue(undefined);
  const flushEditor = vi.fn();
  const setAutoCreateFailed = vi.fn();
  const reportUnexpectedError = vi.fn();
  const showError = vi.fn();
  const changeLanguage = vi.fn().mockResolvedValue(undefined);
  const controllerRef = { current: null as AbortController | null };

  const { result } = renderHook(() =>
    useCharacterActions({
      characterId: 'characterId' in overrides ? overrides.characterId ?? null : 'char-old',
      partyId: overrides.partyId ?? null,
      isSessionExpired: overrides.isSessionExpired ?? false,
      trimmedLocale: 'en',
      isAuthenticated: true,
      isGuest: false,
      createCharacter: { mutate: createMutate },
      deleteCharacter: { mutate: deleteMutate },
      queryClient: { invalidateQueries } as unknown as QueryClient,
      setCharacterId,
      flushEditor,
      setAutoCreateFailed,
      controllerRef,
      reportUnexpectedError,
      showError,
      t: (_key, fallback) => fallback,
      changeLanguage,
    })
  );

  return {
    actions: result.current,
    createMutate,
    deleteMutate,
    invalidateQueries,
    setCharacterId,
    flushEditor,
    reportUnexpectedError,
    showError,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(replacePartyMember).mockResolvedValue({
    partyId: 'party-1',
    redirect: '/party/party-1/character/char-new',
  });
});

test('solo killAndReplace preserves selection option, runs user onSuccess before delete, and handles delete errors', () => {
  const h = createHarness();
  const order: string[] = [];
  const onSuccess = vi.fn(() => order.push('onSuccess'));
  h.deleteMutate.mockImplementation(() => order.push('delete'));

  h.actions.killAndReplace({ select: false, onSuccess });

  expect(h.flushEditor).toHaveBeenCalled();
  expect(h.createMutate).toHaveBeenCalledWith(
    expect.objectContaining({ body: expect.objectContaining({ replace: true }) }),
    expect.any(Object)
  );
  expect(h.deleteMutate).not.toHaveBeenCalled();

  const createCallbacks = h.createMutate.mock.calls[0][1];
  createCallbacks.onSuccess({ id: 'char-new' });

  expect(h.setCharacterId).not.toHaveBeenCalled();
  expect(onSuccess).toHaveBeenCalledWith('char-new');
  expect(order).toEqual(['onSuccess', 'delete']);
  expect(h.deleteMutate).toHaveBeenCalledWith(
    { params: { path: { id: 'char-old' } } },
    expect.any(Object)
  );

  const deleteCallbacks = h.deleteMutate.mock.calls[0][1];
  deleteCallbacks.onSuccess();
  expect(trackEvent).toHaveBeenCalledWith('kill_character', {
    locale: 'en',
    is_authenticated: true,
    is_guest: false,
  });

  deleteCallbacks.onError({ statusCode: 404, message: 'Already gone' });
  expect(h.reportUnexpectedError).not.toHaveBeenCalled();

  const serverError = { statusCode: 500, message: 'Boom' };
  deleteCallbacks.onError(serverError);
  expect(h.reportUnexpectedError).toHaveBeenCalledWith(
    serverError,
    {
      source: 'character_kill',
      operation: 'delete_character',
      characterId: 'char-old',
      locale: 'en',
    },
    'Failed to delete the replaced character'
  );
});

test('killAndReplace leaves the old character intact when replacement creation fails', () => {
  const h = createHarness({ partyId: 'party-1' });
  const onSuccess = vi.fn();
  const onError = vi.fn();

  h.actions.killAndReplace({ onSuccess, onError });

  const createError = { statusCode: 429, code: 'RATE_LIMITED' };
  const createCallbacks = h.createMutate.mock.calls[0][1];
  createCallbacks.onError(createError);

  expect(replacePartyMember).not.toHaveBeenCalled();
  expect(h.setCharacterId).not.toHaveBeenCalled();
  expect(h.deleteMutate).not.toHaveBeenCalled();
  expect(onSuccess).not.toHaveBeenCalled();
  expect(onError).toHaveBeenCalledWith(createError);
});

test('party killAndReplace transfers seat and refreshes detail before selecting, notifying, and deleting', async () => {
  const h = createHarness({ partyId: 'party-1' });
  const order: string[] = [];

  vi.mocked(replacePartyMember).mockImplementation(async () => {
    order.push('replacePartyMember');
    return { partyId: 'party-1', redirect: '/party/party-1/character/char-new' };
  });
  h.invalidateQueries.mockImplementation(async ({ queryKey }: { queryKey: readonly unknown[] }) => {
    if (queryKey[1] === '/api/parties/{id}') {
      order.push('invalidateDetail');
    } else if (classPoolKeys.isPool(queryKey)) {
      order.push('invalidateClassPool');
    } else {
      order.push('invalidateRoster');
    }
  });
  h.setCharacterId.mockImplementation(async () => {
    order.push('setCharacterId');
  });
  const onSuccess = vi.fn(() => order.push('onSuccess'));
  h.deleteMutate.mockImplementation(() => order.push('delete'));

  h.actions.killAndReplace({ onSuccess });

  const createCallbacks = h.createMutate.mock.calls[0][1];
  createCallbacks.onSuccess({ id: 'char-new' });

  await vi.waitFor(() => {
    expect(h.deleteMutate).toHaveBeenCalledTimes(1);
  });

  expect(h.setCharacterId).toHaveBeenCalledTimes(1);
  expect(h.setCharacterId).toHaveBeenCalledWith('char-new');
  expect(onSuccess).toHaveBeenCalledWith('char-new');
  expect(h.invalidateQueries).toHaveBeenCalledWith({ queryKey: classPoolKeys.forParty('party-1') });
  expect(order).toEqual([
    'replacePartyMember',
    'invalidateClassPool',
    'invalidateDetail',
    'invalidateRoster',
    'setCharacterId',
    'onSuccess',
    'delete',
  ]);

  const deleteCallbacks = h.deleteMutate.mock.calls[0][1];
  h.invalidateQueries.mockClear();
  deleteCallbacks.onSuccess();
  expect(h.invalidateQueries).toHaveBeenCalledWith({
    queryKey: partyKeys.detail('party-1'),
  });
  expect(h.invalidateQueries).toHaveBeenCalledWith({
    queryKey: partyKeys.roster(),
  });
});

test('party killAndReplace leaves the old character unselected and undeleted when seat transfer fails with a 4xx API error', async () => {
  const h = createHarness({ partyId: 'party-1' });
  const conflict = { statusCode: 409, code: 'PARTY_SEAT_CONFLICT', message: 'Seat already taken' };
  vi.mocked(replacePartyMember).mockRejectedValueOnce(conflict);
  const onSuccess = vi.fn();
  const onError = vi.fn();

  h.actions.killAndReplace({ onSuccess, onError });

  const createCallbacks = h.createMutate.mock.calls[0][1];
  createCallbacks.onSuccess({ id: 'char-new' });

  await vi.waitFor(() => {
    expect(onError).toHaveBeenCalledWith(conflict);
  });

  expect(h.setCharacterId).not.toHaveBeenCalled();
  expect(onSuccess).not.toHaveBeenCalled();
  expect(h.deleteMutate).not.toHaveBeenCalled();
  expect(h.reportUnexpectedError).not.toHaveBeenCalled();
  expect(h.showError).toHaveBeenCalledWith('Seat already taken');
});

test('party killAndReplace reports unexpected transfer errors and leaves the old character intact', async () => {
  const h = createHarness({ partyId: 'party-1' });
  const serverError = { statusCode: 500, message: 'Database unavailable' };
  vi.mocked(replacePartyMember).mockRejectedValueOnce(serverError);
  const onSuccess = vi.fn();
  const onError = vi.fn();

  h.actions.killAndReplace({ onSuccess, onError });

  const createCallbacks = h.createMutate.mock.calls[0][1];
  createCallbacks.onSuccess({ id: 'char-new' });

  await vi.waitFor(() => {
    expect(onError).toHaveBeenCalledWith(serverError);
  });

  expect(h.setCharacterId).not.toHaveBeenCalled();
  expect(onSuccess).not.toHaveBeenCalled();
  expect(h.deleteMutate).not.toHaveBeenCalled();
  expect(h.showError).not.toHaveBeenCalled();
  expect(h.reportUnexpectedError).toHaveBeenCalledWith(
    serverError,
    {
      source: 'character_kill',
      operation: 'replace_party_member',
      characterId: 'char-old',
      locale: 'en',
    },
    'Failed to bind replacement to party'
  );
});
