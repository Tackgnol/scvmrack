import { createElement, type ReactNode } from 'react';
import { CharacterProvider, useCharacter } from '@/CharacterContext/CharacterContext';
import { CharacterNavigationGuard } from '@/components/molecules/character/CharacterNavigationGuard';
import { SessionRouteProvider } from '@/router/SessionRouteProvider';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { useCurrentCharacter } from '@/hooks/useCurrentCharacter.ts';
import { useCharacterId } from '@/hooks/useCharacterId.ts';
import { useAuth } from '@/hooks/useAuth.ts';
import { useCharacterRepository } from '@/hooks/useCharacterRepository.ts';
import { useCharacterEditor } from '@/hooks/useCharacterEditor.ts';
import { hasCurrentSearchParam } from '@/router/navigation';
import { appHistory } from '@/router/history';
import { replacePartyMember } from '@/api/party';
import {
  characterDetailKey,
  characterRosterKey,
  ownedCharactersKey,
} from '@/api/characterCache';

const { privacyState, i18nState, queryClientMocks } = vi.hoisted(() => ({
  privacyState: { acknowledged: true },
  i18nState: { language: 'en' },
  queryClientMocks: {
    fetchQuery: vi.fn(({ queryFn }: { queryFn: () => unknown }) => queryFn()),
    invalidateQueries: vi.fn().mockResolvedValue(undefined),
    setQueryData: vi.fn(),
    removeQueries: vi.fn(),
  },
}));

vi.mock('../../../src/hooks/useCharacterId.ts', () => ({
  useCharacterId: vi.fn(),
}));

vi.mock('../../../src/hooks/useAuth.ts', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../src/hooks/useCharacterRepository.ts', () => ({
  useCharacterRepository: vi.fn(),
}));

vi.mock('../../../src/hooks/useCharacterEditor.ts', () => ({
  useCharacterEditor: vi.fn(),
}));

// The repository hook is mocked, so there is no real QueryClientProvider here.
// Stub useQueryClient with a passthrough fetchQuery so the bootstrap effect still
// runs its queryFn (which calls the mocked global.fetch under test).
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQueryClient: () => queryClientMocks,
}));

vi.mock('@/api/party', () => ({
  partyKeys: {
    detail: (partyId: string) =>
      ['get', '/api/parties/{id}', { params: { path: { id: partyId } } }] as const,
    roster: () => ['get', '/api/characters'] as const,
  },
  replacePartyMember: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { changeLanguage: vi.fn(), language: i18nState.language },
    t: (k: string) => k,
  }),
}));

vi.mock('../../../src/SnackbarContext/SnackbarProvider.tsx', () => ({
  useSnackbar: () => ({ showSuccess: vi.fn(), showError: vi.fn() }),
}));

vi.mock('@/router/history', () => ({
  appHistory: {
    subscribe: vi.fn(() => vi.fn()),
    block: vi.fn(() => vi.fn()),
    push: vi.fn(),
    flush: vi.fn(),
    location: { pathname: '/character', search: '', hash: '' },
  },
}));

vi.mock('@/router/navigation', () => ({
  hasCurrentSearchParam: vi.fn().mockReturnValue(false),
  LOGGED_OUT_QUERY_PARAM: 'logged-out',
  SESSION_EXPIRED_QUERY_PARAM: 'expired',
}));

vi.mock('@/analytics/googleAnalytics', () => ({
  trackEvent: vi.fn(),
}));

vi.mock('@/privacy/privacyConsent', () => ({
  usePrivacyAcknowledged: () => privacyState.acknowledged,
}));

beforeEach(() => {
  vi.clearAllMocks();
  queryClientMocks.fetchQuery.mockImplementation(
    ({ queryFn }: { queryFn: () => unknown }) => queryFn()
  );
  queryClientMocks.invalidateQueries.mockResolvedValue(undefined);
  vi.mocked(replacePartyMember).mockResolvedValue({
    partyId: 'party-1',
    redirect: '/party/party-1/character/char-2',
  });
  privacyState.acknowledged = true;
  i18nState.language = 'en';
  (hasCurrentSearchParam as any).mockReturnValue(false);
  appHistory.location.pathname = '/character';
  appHistory.location.search = '';
  appHistory.location.hash = '';
});

test('useCurrentCharacter aggregates repository, editor and auth state', () => {
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    lastCharacterId: null,
    setCharacterId: vi.fn(),
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const repo = {
    character: { id: 'char-1', name: 'Test' },
    isLoading: false,
    error: null,
    createCharacter: { mutate: vi.fn() },
  };
  (useCharacterRepository as any).mockReturnValue(repo);

  const editor = {
    updateField: vi.fn(),
    flush: vi.fn(),
    isSaving: false,
  };
  (useCharacterEditor as any).mockReturnValue(editor);

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  expect(result.current.characterId).toBe('char-1');
  expect(result.current.character?.name).toBe('Test');
  expect(result.current.isAuthenticated).toBe(true);
  expect(result.current.updateField).toBe(editor.updateField);
  expect(useCharacterEditor).toHaveBeenCalledWith(
    'char-1',
    'en',
    expect.objectContaining({ setValidationIssue: expect.any(Function) }),
    { readOnly: false }
  );
});

test('useCurrentCharacter opens a character shared through a party as read-only in the editor', () => {
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    lastCharacterId: null,
    setCharacterId: vi.fn(),
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });
  (useCharacterRepository as any).mockReturnValue({
    character: { id: 'char-1', name: 'Shared', viewerAccess: 'party' },
    isLoading: false,
    error: null,
    createCharacter: { mutate: vi.fn() },
  });
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  expect(result.current.isReadOnly).toBe(true);
  expect(useCharacterEditor).toHaveBeenCalledWith(
    'char-1',
    'en',
    expect.any(Object),
    { readOnly: true }
  );
});

test('useCurrentCharacter reports a character whose save answered 404 as missing', () => {
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    lastCharacterId: null,
    setCharacterId: vi.fn(),
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });
  (useCharacterRepository as any).mockReturnValue({
    character: { id: 'char-1', name: 'Deleted elsewhere' },
    isLoading: false,
    error: null,
    createCharacter: { mutate: vi.fn() },
  });
  const notFound = { statusCode: 404, code: 'CHARACTER_NOT_FOUND' };
  (useCharacterEditor as any).mockReturnValue({
    flush: vi.fn(),
    getVisibleCharacter: (character: unknown) => character,
    missingCharacterError: notFound,
  });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  expect(result.current.character).toBeUndefined();
  expect(result.current.error).toBe(notFound);
  expect(result.current).not.toHaveProperty('missingCharacterError');
});

test('useCurrentCharacter recovers from an invalid character without deleting it', async () => {
  const setCharacterId = vi.fn().mockResolvedValue(undefined);
  (useCharacterId as any).mockReturnValue({
    characterId: 'missing-char',
    lastCharacterId: 'missing-char',
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: false,
    isGuest: true,
    isLoading: false,
  });
  (useCharacterRepository as any).mockReturnValue({
    character: undefined,
    isLoading: false,
    error: { statusCode: 404, code: 'CHARACTER_NOT_FOUND' },
    createCharacter: { mutate: vi.fn() },
    deleteCharacter: { mutate: vi.fn() },
  });
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  await act(async () => {
    await result.current.recoverInvalidCharacter();
  });

  expect(setCharacterId).toHaveBeenCalledWith(null);
  expect(queryClientMocks.removeQueries).toHaveBeenCalledWith({
    queryKey: characterDetailKey('missing-char', 'en'),
  });
});

test('useCurrentCharacter adopts a created character under the sheet locale and marks both lists stale', () => {
  i18nState.language = 'en-US';
  (useCharacterId as any).mockReturnValue({
    characterId: null,
    lastCharacterId: null,
    setCharacterId: vi.fn(),
  });
  (useCharacterRepository as any).mockReturnValue({
    character: undefined,
    isLoading: false,
    error: null,
    createCharacter: { mutate: vi.fn() },
    deleteCharacter: { mutate: vi.fn() },
  });
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });
  appHistory.location.pathname = '/create';
  const created = { id: 'new-char', name: 'Fresh' };

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });
  act(() => result.current.adoptCreatedCharacter(created));

  expect(queryClientMocks.setQueryData).toHaveBeenCalledWith(
    characterDetailKey('new-char', 'en'),
    created
  );
  expect(queryClientMocks.invalidateQueries).toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: ownedCharactersKey })
  );
  expect(queryClientMocks.invalidateQueries).toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: characterRosterKey() })
  );
  expect(appHistory.push).toHaveBeenCalledWith('/character/new-char');
});

test('useCurrentCharacter handles generateNew', () => {
  const setCharacterId = vi.fn();
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const mutate = vi.fn();
  const repo = {
    createCharacter: { mutate, data: null },
  };
  (useCharacterRepository as any).mockReturnValue(repo);
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  act(() => {
    result.current.generateNew(1);
  });

  expect(mutate).toHaveBeenCalledWith(
    expect.objectContaining({ body: { classId: 1 } }),
    expect.any(Object)
  );

  // Test onSuccess callback
  const callbacks = (mutate as any).mock.calls[0][1];
  callbacks.onSuccess({ id: 'new-char' });
  expect(setCharacterId).toHaveBeenCalledWith('new-char');
});

test('useCurrentCharacter clears validation issues when active character changes', async () => {
  let activeCharacterId = 'char-1';
  (useCharacterId as any).mockImplementation(() => ({
    characterId: activeCharacterId,
    lastCharacterId: null,
    setCharacterId: vi.fn(),
  }));
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const repo = {
    character: { id: activeCharacterId, name: 'Test' },
    isLoading: false,
    error: null,
    createCharacter: { mutate: vi.fn(), data: null },
  };
  (useCharacterRepository as any).mockReturnValue(repo);
  (useCharacterEditor as any).mockReturnValue({
    flush: vi.fn(),
    isSaving: false,
  });

  const { result, rerender } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  act(() => {
    result.current.setValidationIssue('field:name', 'Name is too long');
  });

  expect(result.current.validationIssues).toEqual([
    { id: 'field:name', message: 'Name is too long' },
  ]);

  activeCharacterId = 'char-2';
  rerender();

  await vi.waitFor(() => {
    expect(result.current.validationIssues).toEqual([]);
  });
});

test('useCurrentCharacter handles killAndReplace', () => {
  const setCharacterId = vi.fn();
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const deleteMutate = vi.fn();
  const createMutate = vi.fn();
  const repo = {
    deleteCharacter: { mutate: deleteMutate },
    createCharacter: { mutate: createMutate, data: null },
  };
  (useCharacterRepository as any).mockReturnValue(repo);
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  act(() => {
    result.current.killAndReplace();
  });

  // Generate-first: the replacement is created before the old one is deleted,
  // so a failed generation can't leave the app pointed at a deleted character.
  expect(createMutate).toHaveBeenCalled();
  expect(deleteMutate).not.toHaveBeenCalled();

  // Simulate successful generation -> deletes the previously active character.
  const createCallbacks = createMutate.mock.calls[0][1];
  act(() => {
    createCallbacks.onSuccess({ id: 'char-2' });
  });

  expect(deleteMutate).toHaveBeenCalled();
  expect(deleteMutate.mock.calls[0][0]).toMatchObject({
    params: { path: { id: 'char-1' } },
  });
});

test('useCurrentCharacter refreshes party membership before selecting a replacement', async () => {
  const setCharacterId = vi.fn().mockResolvedValue(undefined);
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const deleteMutate = vi.fn();
  const createMutate = vi.fn();
  const repo = {
    character: { id: 'char-1', name: 'Old scvm', partyId: 'party-1' },
    isLoading: false,
    error: null,
    deleteCharacter: { mutate: deleteMutate },
    createCharacter: { mutate: createMutate, data: null },
  };
  (useCharacterRepository as any).mockReturnValue(repo);
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  act(() => {
    result.current.killAndReplace();
  });

  expect(createMutate).toHaveBeenCalledWith(
    expect.objectContaining({ body: expect.objectContaining({ replace: true }) }),
    expect.any(Object)
  );

  const createCallbacks = createMutate.mock.calls[0][1];
  act(() => {
    createCallbacks.onSuccess({ id: 'char-2' });
  });

  await vi.waitFor(() => {
    expect(replacePartyMember).toHaveBeenCalledWith({
      partyId: 'party-1',
      oldCharacterId: 'char-1',
      newCharacterId: 'char-2',
    });
    expect(setCharacterId).toHaveBeenCalledWith('char-2');
  });

  expect(queryClientMocks.invalidateQueries).toHaveBeenCalledWith({
    queryKey: ['get', '/api/parties/{id}', { params: { path: { id: 'party-1' } } }],
  });
  expect(queryClientMocks.invalidateQueries).toHaveBeenCalledWith({
    queryKey: ['get', '/api/characters'],
  });
  expect(deleteMutate).toHaveBeenCalledWith(
    { params: { path: { id: 'char-1' } } },
    expect.any(Object)
  );

  const detailRefreshIndex = queryClientMocks.invalidateQueries.mock.calls.findIndex(
    ([input]) =>
      (input as { queryKey?: readonly unknown[] }).queryKey?.[1] ===
      '/api/parties/{id}'
  );
  expect(detailRefreshIndex).toBeGreaterThanOrEqual(0);
  expect(
    queryClientMocks.invalidateQueries.mock.invocationCallOrder[detailRefreshIndex]
  ).toBeLessThan(setCharacterId.mock.invocationCallOrder[0]);
});

test('useCurrentCharacter handles changeLocale', async () => {
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    setCharacterId: vi.fn(),
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const repo = {
    createCharacter: { mutate: vi.fn(), data: null },
  };
  (useCharacterRepository as any).mockReturnValue(repo);
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  await act(async () => {
    await result.current.changeLocale('pl');
  });

  // Language changed is mocked in vi.mock('react-i18next')
});

test('useCurrentCharacter handles auto-create effect', async () => {
  const setCharacterId = vi.fn();
  (useCharacterId as any).mockReturnValue({
    characterId: null,
    lastCharacterId: null,
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: false,
    isGuest: true,
    isLoading: false,
  });

  const createMutate = vi.fn();
  const repo = {
    createCharacter: { mutate: createMutate, data: null },
  };
  (useCharacterRepository as any).mockReturnValue(repo);
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });

  // Mock global fetch
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => [],
  });

  await act(async () => {
    renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });
  });

  // Wait for the async effect
  await vi.waitFor(() => {
    expect(createMutate).toHaveBeenCalled();
  });

  const createCallbacks = createMutate.mock.calls[0][1];
  createCallbacks.onSuccess({ id: 'auto-char' });
  expect(setCharacterId).toHaveBeenCalledWith('auto-char');
});

test('useCurrentCharacter handles auto-create effect on the new-character route', async () => {
  appHistory.location.pathname = '/character/new';
  const setCharacterId = vi.fn();
  (useCharacterId as any).mockReturnValue({
    characterId: null,
    lastCharacterId: null,
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: false,
    isGuest: true,
    isLoading: false,
  });

  const createMutate = vi.fn();
  (useCharacterRepository as any).mockReturnValue({
    createCharacter: { mutate: createMutate, data: null },
  });
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => [],
  });

  await act(async () => {
    renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });
  });

  await vi.waitFor(() => {
    expect(createMutate).toHaveBeenCalled();
  });
});

test('useCurrentCharacter does not auto-create until privacy is acknowledged', async () => {
  privacyState.acknowledged = false;
  const setCharacterId = vi.fn();
  (useCharacterId as any).mockReturnValue({
    characterId: null,
    lastCharacterId: null,
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: false,
    isGuest: true,
    isLoading: false,
  });

  const createMutate = vi.fn();
  (useCharacterRepository as any).mockReturnValue({
    createCharacter: { mutate: createMutate, data: null },
  });
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });
  global.fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => [] });

  renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  expect(global.fetch).not.toHaveBeenCalled();
  expect(createMutate).not.toHaveBeenCalled();
});

test('useCurrentCharacter pauses auto-create while session expired', async () => {
  (hasCurrentSearchParam as any).mockImplementation(
    (queryParam: string) => queryParam === 'expired'
  );
  const setCharacterId = vi.fn();
  (useCharacterId as any).mockReturnValue({
    characterId: null,
    lastCharacterId: null,
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: false,
    isGuest: false,
    isLoading: false,
  });

  const createMutate = vi.fn();
  const repo = {
    createCharacter: { mutate: createMutate, data: null },
  };
  (useCharacterRepository as any).mockReturnValue(repo);
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });
  global.fetch = vi.fn();

  renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  expect(useCharacterRepository).toHaveBeenCalledWith(null, 'en', {
    enabled: false,
  });
  expect(global.fetch).not.toHaveBeenCalled();
  expect(createMutate).not.toHaveBeenCalled();
});

test('useCurrentCharacter selects an existing character before auto-create', async () => {
  const setCharacterId = vi.fn();
  (useCharacterId as any).mockReturnValue({
    characterId: null,
    lastCharacterId: null,
    setCharacterId,
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const createMutate = vi.fn();
  (useCharacterRepository as any).mockReturnValue({
    createCharacter: { mutate: createMutate, data: null },
  });
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => [{ id: 'existing-char' }],
  });

  renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  await vi.waitFor(() => {
    expect(setCharacterId).toHaveBeenCalledWith('existing-char');
  });
  expect(createMutate).not.toHaveBeenCalled();
});

test('useCurrentCharacter does not manually generate while session is expired', () => {
  (hasCurrentSearchParam as any).mockImplementation(
    (queryParam: string) => queryParam === 'expired'
  );
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    lastCharacterId: 'char-1',
    setCharacterId: vi.fn(),
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: false,
    isGuest: false,
    isLoading: false,
  });

  const createMutate = vi.fn();
  (useCharacterRepository as any).mockReturnValue({
    createCharacter: { mutate: createMutate, data: null },
  });
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  act(() => {
    result.current.generateNew(1);
  });

  expect(createMutate).not.toHaveBeenCalled();
});

test('useCurrentCharacter killAndReplace generates when there is no current character', () => {
  (useCharacterId as any).mockReturnValue({
    characterId: null,
    lastCharacterId: null,
    setCharacterId: vi.fn(),
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const createMutate = vi.fn();
  const deleteMutate = vi.fn();
  (useCharacterRepository as any).mockReturnValue({
    createCharacter: { mutate: createMutate, data: null },
    deleteCharacter: { mutate: deleteMutate },
  });
  (useCharacterEditor as any).mockReturnValue({ flush: vi.fn() });
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    json: async () => [{ id: 'existing-char' }],
  });

  const { result } = renderHook(() => useCurrentCharacter(), { wrapper: SessionRouteProvider });

  act(() => {
    result.current.killAndReplace();
  });

  expect(deleteMutate).not.toHaveBeenCalled();
  expect(createMutate).toHaveBeenCalled();
});

test('useCurrentCharacter wires the navigation guard to editor flushBeforeLeaving and disables it when read-only', async () => {
  (useCharacterId as any).mockReturnValue({
    characterId: 'char-1',
    lastCharacterId: null,
    setCharacterId: vi.fn(),
  });
  (useAuth as any).mockReturnValue({
    isAuthenticated: true,
    isGuest: false,
    isLoading: false,
  });

  const flushBeforeLeaving = vi.fn().mockResolvedValue(false);
  (useCharacterEditor as any).mockReturnValue({
    flush: vi.fn(),
    flushBeforeLeaving,
    hasPendingEdits: true,
  });
  (useCharacterRepository as any).mockReturnValue({
    character: { id: 'char-1', viewerAccess: 'owner' },
    isLoading: false,
    error: null,
    createCharacter: { mutate: vi.fn() },
  });

  const { rerender, unmount } = renderHook(() => useCharacter(), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(SessionRouteProvider, {
        children: createElement(CharacterProvider, { children, Guard: CharacterNavigationGuard }),
      }),
  });

  expect(appHistory.block).toHaveBeenCalledTimes(1);
  const blocker = vi.mocked(appHistory.block).mock.calls[0][0];
  expect(blocker.enableBeforeUnload).toBe(false);
  await expect(blocker.blockerFn({} as never)).resolves.toBe(true);
  expect(flushBeforeLeaving).toHaveBeenCalledTimes(1);

  const unloadEvent = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unloadEvent);
  expect(unloadEvent.defaultPrevented).toBe(true);

  vi.mocked(appHistory.block).mockClear();
  (useCharacterRepository as any).mockReturnValue({
    character: { id: 'char-1', viewerAccess: 'party' },
    isLoading: false,
    error: null,
    createCharacter: { mutate: vi.fn() },
  });
  rerender();
  expect(appHistory.block).not.toHaveBeenCalled();

  unmount();
});
