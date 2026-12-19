import { SessionRouteProvider } from '@/router/SessionRouteProvider';
import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useCharacterEditor } from '@/hooks/useCharacterEditor';
import { useCharacterId } from '@/hooks/useCharacterId';
import { useCharacterNavigationGuard } from '@/router/useCharacterNavigationGuard';
import { writeCharacter } from '@/api/characterCache';
import { appHistory } from '@/router/history';
import { setCurrentCharacterIdParam } from '@/router/navigation';
import type { CharacterResponse, CharacterUpdateRequest } from '@/hooks/models';

const http = vi.hoisted(() => ({
  fetch: vi.fn<(request: Request) => Promise<Response>>(),
}));

vi.mock('@/api', async () => {
  const { default: createClient } = await import('openapi-fetch');
  const { default: createQueryClient } = await import('openapi-react-query');
  const client = createClient({
    baseUrl: 'http://api.test',
    fetch: (request: Request) => http.fetch(request),
  });
  return { $api: createQueryClient(client) };
});

vi.mock('@/SnackbarContext/SnackbarProvider.tsx', () => ({
  useSnackbar: () => ({ showError: vi.fn() }),
}));

vi.mock('@/components/molecules/feedback/ErrorFeedbackProvider', () => ({
  useErrorFeedback: () => ({ showUnexpectedError: vi.fn(() => true) }),
}));

vi.mock('@/analytics/characterAnalytics', () => ({
  trackCharacterEdited: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (_key: string, fallback?: string) => fallback ?? '',
  }),
}));

const SAVE_DELAY = 1000;

function fakeServer() {
  const requests: CharacterUpdateRequest[] = [];
  const inFlight: Array<{ resolve: (response: Response) => void }> = [];
  http.fetch.mockImplementation(async (request) => {
    requests.push((await request.json()) as CharacterUpdateRequest);
    return new Promise<Response>((resolve) => {
      inFlight.push({ resolve });
    });
  });
  const answer = async (deliver: (save: (typeof inFlight)[number]) => void) => {
    const save = inFlight.shift();
    if (!save) {
      throw new Error('No save is in flight');
    }
    await act(async () => {
      deliver(save);
      await vi.advanceTimersByTimeAsync(0);
    });
  };
  return {
    requests,
    saves: (character: Record<string, unknown>) =>
      answer((save) => save.resolve(Response.json(character))),
    rejects: (statusCode: number, payload: Record<string, unknown> = {}) =>
      answer((save) => save.resolve(Response.json({ statusCode, ...payload }, { status: statusCode }))),
  };
}

function mountGuardedEditor(
  queryClient: QueryClient,
  initial: { id: string | null; readOnly?: boolean }
) {
  let props = initial;
  const view = renderHook(
    (current: { id: string | null; readOnly?: boolean }) => {
      const editor = useCharacterEditor(current.id, 'en', undefined, {
        readOnly: current.readOnly,
      });
      useCharacterNavigationGuard({
        enabled: Boolean(current.id) && current.readOnly !== true,
        hasPendingEdits: editor.hasPendingEdits,
        flushBeforeLeaving: editor.flushBeforeLeaving,
      });
      return editor;
    },
    {
      initialProps: props,
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, children),
    }
  );
  return {
    get editor() {
      return view.result.current;
    },
    rerender: (next: { id: string | null; readOnly?: boolean }) => {
      props = next;
      view.rerender(props);
    },
    unmount: () => view.unmount(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  void appHistory.replace('/character/char-1', undefined, { ignoreBlocker: true });
});

afterEach(() => {
  vi.useRealTimers();
});

test('warns on reload while an edit is queued or saving, then stops after it is saved', async () => {
  const queryClient = new QueryClient();
  writeCharacter(
    queryClient,
    'char-1',
    'en',
    { id: 'char-1', habit: 'Old habit' } as CharacterResponse
  );
  const server = fakeServer();
  const view = mountGuardedEditor(queryClient, { id: 'char-1' });
  const attemptsToLeave = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  expect(attemptsToLeave()).toBe(false);
  act(() => view.editor.updateField('habit', 'Pending habit'));
  expect(attemptsToLeave()).toBe(true);

  await act(async () => {
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
  });
  expect(server.requests).toHaveLength(1);
  expect(attemptsToLeave()).toBe(true);

  await server.saves({ id: 'char-1', habit: 'Pending habit' });
  expect(attemptsToLeave()).toBe(false);
  view.unmount();
});

test('holds in-app navigation until pending edits save, then lets navigation proceed', async () => {
  const queryClient = new QueryClient();
  writeCharacter(
    queryClient,
    'char-1',
    'en',
    { id: 'char-1', habit: 'Saved before navigation' } as CharacterResponse
  );
  const server = fakeServer();
  const view = mountGuardedEditor(queryClient, { id: 'char-1' });

  act(() => view.editor.updateField('habit', 'Kept through immediate navigation'));
  let navigationResult: unknown;
  let navigationPromise!: Promise<unknown>;
  await act(async () => {
    navigationPromise = appHistory.push('/').then((result) => {
      navigationResult = result;
      return result;
    });
    await vi.advanceTimersByTimeAsync(0);
  });

  expect(server.requests).toHaveLength(1);
  expect(server.requests[0]).toMatchObject({ habit: 'Kept through immediate navigation' });
  expect(navigationResult).toBeUndefined();
  expect(appHistory.location.pathname).toBe('/character/char-1');

  await server.saves({ id: 'char-1', habit: 'Kept through immediate navigation' });
  await expect(navigationPromise).resolves.toEqual({ type: 'SUCCESS' });
  expect(appHistory.location.pathname).toBe('/');
  view.unmount();
});

test('keeps the sheet open when navigation flush exhausts retries, then navigates after Retry succeeds', async () => {
  const queryClient = new QueryClient();
  writeCharacter(
    queryClient,
    'char-1',
    'en',
    { id: 'char-1', habit: 'Original' } as CharacterResponse
  );
  const server = fakeServer();
  const view = mountGuardedEditor(queryClient, { id: 'char-1' });

  act(() => view.editor.updateField('habit', 'Kept after navigation failure'));
  let navigationPromise!: Promise<unknown>;
  await act(async () => {
    navigationPromise = appHistory.push('/');
    await vi.advanceTimersByTimeAsync(0);
  });

  await server.rejects(503, { code: 'SERVICE_UNAVAILABLE', message: 'Unavailable' });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
  });
  await server.rejects(503, { code: 'SERVICE_UNAVAILABLE', message: 'Unavailable' });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
  });
  await server.rejects(503, { code: 'SERVICE_UNAVAILABLE', message: 'Unavailable' });

  await expect(navigationPromise).resolves.toEqual({ type: 'BLOCKED' });
  expect(server.requests).toHaveLength(3);
  expect(appHistory.location.pathname).toBe('/character/char-1');

  await act(async () => {
    view.editor.retrySave();
    await vi.advanceTimersByTimeAsync(0);
  });
  await server.saves({ id: 'char-1', habit: 'Kept after navigation failure' });

  await expect(appHistory.push('/')).resolves.toEqual({ type: 'SUCCESS' });
  expect(appHistory.location.pathname).toBe('/');
  view.unmount();
});

test('does not block navigation when disabled', async () => {
  const flushBeforeLeaving = vi.fn().mockResolvedValue(false);
  const { unmount } = renderHook(() =>
    useCharacterNavigationGuard({
      enabled: false,
      hasPendingEdits: false,
      flushBeforeLeaving,
    })
  );

  await expect(appHistory.push('/characters')).resolves.toEqual({ type: 'SUCCESS' });
  expect(flushBeforeLeaving).not.toHaveBeenCalled();
  expect(appHistory.location.pathname).toBe('/characters');
  unmount();
});

test('Owlbear forced removal clears the selected character with ignoreBlocker without calling flushBeforeLeaving', async () => {
  void appHistory.replace('/obr.html?obrref=qa-room&character=char-1', undefined, {
    ignoreBlocker: true,
  });
  const queryClient = new QueryClient();
  writeCharacter(
    queryClient,
    'char-1',
    'en',
    { id: 'char-1', habit: 'Before kick' } as CharacterResponse
  );
  const server = fakeServer();
  const flushSpy = vi.fn<() => Promise<boolean>>();

  const view = renderHook(
    () => {
      const idState = useCharacterId();
      const editor = useCharacterEditor(idState.characterId, 'en');
      flushSpy.mockImplementation(() => editor.flushBeforeLeaving());
      useCharacterNavigationGuard({
        enabled: Boolean(idState.characterId),
        hasPendingEdits: editor.hasPendingEdits,
        flushBeforeLeaving: flushSpy,
      });
      return { ...idState, editor };
    },
    {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: queryClient }, createElement(SessionRouteProvider, { children })),
    }
  );

  act(() => view.result.current.editor.updateField('habit', 'Unsaved before forced removal'));
  expect(view.result.current.editor.hasPendingEdits).toBe(true);

  // Mirrors ObrCharacterRoute forced-removal path: setCharacterId(null, { ignoreBlocker: true }).
  await act(async () => {
    await view.result.current.setCharacterId(null, { ignoreBlocker: true });
    await vi.advanceTimersByTimeAsync(0);
  });

  expect(view.result.current.characterId).toBeNull();
  expect(appHistory.location.pathname).toBe('/obr.html');
  expect(appHistory.location.search).toBe('?obrref=qa-room');
  expect(flushSpy).not.toHaveBeenCalled();
  expect(server.requests).toHaveLength(0);
  expect(view.result.current.editor.hasPendingEdits).toBe(true);

  view.unmount();
});

test('Owlbear navigation with pending edits waits for save before updating the URL and stays blocked on failure', async () => {
  void appHistory.replace('/obr.html?obrref=qa-room&character=char-1', undefined, {
    ignoreBlocker: true,
  });
  const queryClient = new QueryClient();
  writeCharacter(
    queryClient,
    'char-1',
    'en',
    { id: 'char-1', habit: 'Original OBR habit' } as CharacterResponse
  );
  const server = fakeServer();
  const view = mountGuardedEditor(queryClient, { id: 'char-1' });

  act(() => view.editor.updateField('habit', 'Saved before OBR switch'));
  let navFinished = false;
  let navPromise!: Promise<void>;
  await act(async () => {
    navPromise = setCurrentCharacterIdParam('char-2').then(() => {
      navFinished = true;
    });
    await vi.advanceTimersByTimeAsync(0);
  });

  expect(server.requests).toHaveLength(1);
  expect(server.requests[0]).toMatchObject({ habit: 'Saved before OBR switch' });
  expect(navFinished).toBe(false);
  expect(appHistory.location.pathname).toBe('/obr.html');
  expect(appHistory.location.search).toBe('?obrref=qa-room&character=char-1');

  await server.saves({ id: 'char-1', habit: 'Saved before OBR switch' });
  await navPromise;
  expect(navFinished).toBe(true);
  expect(appHistory.location.pathname).toBe('/obr.html');
  expect(appHistory.location.search).toBe('?obrref=qa-room&character=char-2');

  // Reset to char-1 and verify a halted/401 save keeps the Owlbear URL on char-1.
  void appHistory.replace('/obr.html?obrref=qa-room&character=char-1', undefined, {
    ignoreBlocker: true,
  });
  act(() => view.editor.updateField('habit', 'Blocked OBR edit'));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
  });
  await server.rejects(401, { code: 'UNAUTHORIZED' });

  await act(async () => {
    await setCurrentCharacterIdParam('char-2');
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(appHistory.location.pathname).toBe('/obr.html');
  expect(appHistory.location.search).toBe('?obrref=qa-room&character=char-1');
  expect(server.requests).toHaveLength(2);

  view.unmount();
});
