import { act, renderHook } from '@testing-library/react';
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { createElement, useCallback, useRef, useState, type ReactNode } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { useAutoCreateCharacter } from '@/hooks/useAutoCreateCharacter';
import { useCharacterActions } from '@/hooks/useCharacterActions';
import { replacePartyMember } from '@/api/party';
import { fetchCharacterList } from '@/hooks/charactersListQuery';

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

vi.mock('@/hooks/charactersListQuery', () => ({
  fetchCharacterList: vi.fn().mockResolvedValue([]),
}));

const PARTY_ID = '11111111-1111-4111-8111-111111111111';
const CHARACTER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CHARACTER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
};

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

type HarnessOptions = {
  initialCharacterId?: string | null;
  createTransport: () => Promise<{ id: string }>;
  onSelect: (id: string | null) => void;
  deleteMutate: (vars: { params: { path: { id: string } } }, options?: unknown) => void;
  showError: (message: string) => void;
  reportUnexpectedError: (
    error: unknown,
    context: { source: string; operation: string; locale: string },
    fallbackMessage: string
  ) => void;
};

function useSelectionRaceHarness({
  initialCharacterId = CHARACTER_A,
  createTransport,
  onSelect,
  deleteMutate,
  showError,
  reportUnexpectedError,
}: HarnessOptions) {
  const queryClient = useQueryClient();
  const [characterId, setInternalCharacterId] = useState<string | null>(initialCharacterId);
  const controllerRef = useRef<AbortController | null>(null);

  const setCharacterId = useCallback(
    (nextId: string | null) => {
      onSelect(nextId);
      setInternalCharacterId(nextId);
    },
    [onSelect]
  );

  // Real TanStack Query mutation shared by useAutoCreateCharacter and useCharacterActions,
  // mirroring useCurrentCharacter.ts:127-163.
  const createCharacter = useMutation({
    mutationFn: async () => createTransport(),
  });

  const { setAutoCreateFailed } = useAutoCreateCharacter({
    pathname: '/character',
    authLoading: false,
    privacyAcknowledged: true,
    characterId,
    isJustLoggedOut: false,
    isSessionExpired: false,
    createCharacter,
    setCharacterId,
    trimmedLocale: 'en',
    queryClient,
    controllerRef,
    reportUnexpectedError,
    showError,
    t: (_key, fallback) => fallback,
  });

  const { generateNew, killAndReplace } = useCharacterActions({
    characterId,
    partyId: PARTY_ID,
    isSessionExpired: false,
    trimmedLocale: 'en',
    isAuthenticated: true,
    isGuest: false,
    createCharacter,
    deleteCharacter: { mutate: deleteMutate },
    queryClient,
    setCharacterId,
    flushEditor: vi.fn(),
    setAutoCreateFailed,
    controllerRef,
    reportUnexpectedError,
    showError,
    t: (_key, fallback) => fallback,
    changeLanguage: vi.fn().mockResolvedValue(undefined),
  });

  return {
    characterId,
    setCharacterId,
    createdDataId: createCharacter.data?.id ?? null,
    createIsSuccess: createCharacter.isSuccess,
    generateNew,
    killAndReplace,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchCharacterList).mockResolvedValue([]);
});

test('killAndReplace does not select replacement B before deferred party seat transfer completes', async () => {
  const transferDeferred = createDeferred<{ partyId: string; redirect: string }>();
  vi.mocked(replacePartyMember).mockReturnValue(transferDeferred.promise);

  const callOrder: string[] = [];
  const onSelect = vi.fn((id: string | null) => {
    callOrder.push(`select:${id}`);
  });
  const deleteMutate = vi.fn((vars: { params: { path: { id: string } } }) => {
    callOrder.push(`delete:${vars.params.path.id}`);
  });
  const showError = vi.fn();
  const reportUnexpectedError = vi.fn();

  const { result } = renderHook(
    () =>
      useSelectionRaceHarness({
        createTransport: async () => ({ id: CHARACTER_B }),
        onSelect,
        deleteMutate,
        showError,
        reportUnexpectedError,
      }),
    { wrapper: createWrapper() }
  );

  act(() => {
    result.current.killAndReplace();
  });

  // Wait until the real TanStack mutation commits success (data.id === B)
  // and the deferred party seat transfer has started.
  await vi.waitFor(() => {
    expect(result.current.createIsSuccess).toBe(true);
    expect(result.current.createdDataId).toBe(CHARACTER_B);
    expect(replacePartyMember).toHaveBeenCalledWith({
      partyId: PARTY_ID,
      oldCharacterId: CHARACTER_A,
      newCharacterId: CHARACTER_B,
    });
  });

  // While seat transfer is still pending, A must remain selected and undeleted.
  expect(result.current.characterId).toBe(CHARACTER_A);
  expect(onSelect).not.toHaveBeenCalledWith(CHARACTER_B);
  expect(deleteMutate).not.toHaveBeenCalled();

  await act(async () => {
    transferDeferred.resolve({
      partyId: PARTY_ID,
      redirect: `/party/${PARTY_ID}/character/${CHARACTER_B}`,
    });
    await transferDeferred.promise;
  });

  await vi.waitFor(() => {
    expect(deleteMutate).toHaveBeenCalledWith(
      { params: { path: { id: CHARACTER_A } } },
      expect.any(Object)
    );
  });

  expect(result.current.characterId).toBe(CHARACTER_B);
  expect(callOrder).toEqual([`select:${CHARACTER_B}`, `delete:${CHARACTER_A}`]);
});

test('killAndReplace keeps A selected and undeleted when party seat transfer rejects', async () => {
  const transferDeferred = createDeferred<{ partyId: string; redirect: string }>();
  vi.mocked(replacePartyMember).mockReturnValue(transferDeferred.promise);

  const onSelect = vi.fn();
  const deleteMutate = vi.fn();
  const showError = vi.fn();
  const reportUnexpectedError = vi.fn();
  const onError = vi.fn();

  const { result } = renderHook(
    () =>
      useSelectionRaceHarness({
        createTransport: async () => ({ id: CHARACTER_B }),
        onSelect,
        deleteMutate,
        showError,
        reportUnexpectedError,
      }),
    { wrapper: createWrapper() }
  );

  act(() => {
    result.current.killAndReplace({ onError });
  });

  await vi.waitFor(() => {
    expect(result.current.createIsSuccess).toBe(true);
    expect(result.current.createdDataId).toBe(CHARACTER_B);
    expect(replacePartyMember).toHaveBeenCalledTimes(1);
  });

  const transferError = Object.assign(new Error('Party is full'), { status: 409 });
  await act(async () => {
    transferDeferred.reject(transferError);
    await transferDeferred.promise.catch(() => undefined);
  });

  await vi.waitFor(() => {
    expect(onError).toHaveBeenCalledWith(transferError);
  });

  expect(result.current.characterId).toBe(CHARACTER_A);
  expect(onSelect).not.toHaveBeenCalledWith(CHARACTER_B);
  expect(deleteMutate).not.toHaveBeenCalled();
});

test('aborted auto-create does not overwrite a character selected before create resolves', async () => {
  const autoCreateDeferred = createDeferred<{ id: string }>();
  const createTransport = vi.fn(() => autoCreateDeferred.promise);
  const onSelect = vi.fn();
  const deleteMutate = vi.fn();
  const showError = vi.fn();
  const reportUnexpectedError = vi.fn();

  const { result } = renderHook(
    () =>
      useSelectionRaceHarness({
        initialCharacterId: null,
        createTransport,
        onSelect,
        deleteMutate,
        showError,
        reportUnexpectedError,
      }),
    { wrapper: createWrapper() }
  );

  // Wait until auto-create has started POST /api/characters/new.
  await vi.waitFor(() => {
    expect(createTransport).toHaveBeenCalledTimes(1);
  });

  // Selecting an existing character triggers useAutoCreateCharacter's effect cleanup (cancelled = true).
  act(() => {
    result.current.setCharacterId(CHARACTER_A);
  });
  expect(result.current.characterId).toBe(CHARACTER_A);

  // Even if the in-flight auto-create request still resolves with B, it must not overwrite A.
  await act(async () => {
    autoCreateDeferred.resolve({ id: CHARACTER_B });
    await autoCreateDeferred.promise;
  });

  await vi.waitFor(() => {
    expect(result.current.createIsSuccess).toBe(true);
    expect(result.current.createdDataId).toBe(CHARACTER_B);
  });

  expect(result.current.characterId).toBe(CHARACTER_A);
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith(CHARACTER_A);
});

test('manual generateNew supersedes a late auto-create callback even before characterId changes', async () => {
  const autoCreateDeferred = createDeferred<{ id: string }>();
  const manualCreateDeferred = createDeferred<{ id: string }>();
  const createTransport = vi
    .fn<() => Promise<{ id: string }>>()
    .mockReturnValueOnce(autoCreateDeferred.promise)
    .mockReturnValueOnce(manualCreateDeferred.promise);
  const onSelect = vi.fn();
  const deleteMutate = vi.fn();
  const showError = vi.fn();
  const reportUnexpectedError = vi.fn();

  const { result } = renderHook(
    () =>
      useSelectionRaceHarness({
        initialCharacterId: null,
        createTransport,
        onSelect,
        deleteMutate,
        showError,
        reportUnexpectedError,
      }),
    { wrapper: createWrapper() }
  );

  // Wait until auto-create has started POST /api/characters/new.
  await vi.waitFor(() => {
    expect(createTransport).toHaveBeenCalledTimes(1);
  });

  // Trigger manual generateNew while characterId is still null: this aborts the shared
  // controller without running useAutoCreateCharacter's effect cleanup yet.
  act(() => {
    result.current.generateNew();
  });

  await vi.waitFor(() => {
    expect(createTransport).toHaveBeenCalledTimes(2);
  });

  // The superseded auto-create settles first with B while characterId is still null:
  // controller.signal.aborted must block it from selecting B.
  await act(async () => {
    autoCreateDeferred.resolve({ id: CHARACTER_B });
    await autoCreateDeferred.promise;
  });

  expect(result.current.characterId).toBeNull();
  expect(onSelect).not.toHaveBeenCalledWith(CHARACTER_B);

  // Manual generateNew completes with A and becomes the active character.
  await act(async () => {
    manualCreateDeferred.resolve({ id: CHARACTER_A });
    await manualCreateDeferred.promise;
  });

  await vi.waitFor(() => {
    expect(result.current.characterId).toBe(CHARACTER_A);
  });
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith(CHARACTER_A);
});

test('manual generateNew aborting an in-flight list prevents auto-create from selecting or writing', async () => {
  const listDeferred = createDeferred<Array<{ id: string }>>();
  vi.mocked(fetchCharacterList).mockReturnValueOnce(listDeferred.promise);

  const manualCreateDeferred = createDeferred<{ id: string }>();
  const createTransport = vi
    .fn<() => Promise<{ id: string }>>()
    .mockReturnValueOnce(manualCreateDeferred.promise);
  const onSelect = vi.fn();
  const deleteMutate = vi.fn();
  const showError = vi.fn();
  const reportUnexpectedError = vi.fn();

  const { result } = renderHook(
    () =>
      useSelectionRaceHarness({
        initialCharacterId: null,
        createTransport,
        onSelect,
        deleteMutate,
        showError,
        reportUnexpectedError,
      }),
    { wrapper: createWrapper() }
  );

  await vi.waitFor(() => {
    expect(fetchCharacterList).toHaveBeenCalledTimes(1);
  });

  // Manual generateNew aborts the shared controller while characterId is still null.
  act(() => {
    result.current.generateNew();
  });

  await vi.waitFor(() => {
    expect(createTransport).toHaveBeenCalledTimes(1);
  });

  // Even when the superseded list resolves with an existing character B (or empty),
  // auto-create must neither select B nor issue a second create write.
  await act(async () => {
    listDeferred.resolve([{ id: CHARACTER_B }]);
    await listDeferred.promise;
  });

  expect(result.current.characterId).toBeNull();
  expect(onSelect).not.toHaveBeenCalledWith(CHARACTER_B);
  expect(createTransport).toHaveBeenCalledTimes(1);

  await act(async () => {
    manualCreateDeferred.resolve({ id: CHARACTER_A });
    await manualCreateDeferred.promise;
  });

  await vi.waitFor(() => {
    expect(result.current.characterId).toBe(CHARACTER_A);
  });
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith(CHARACTER_A);
});
