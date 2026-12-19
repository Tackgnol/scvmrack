import { SessionRouteProvider } from '@/router/SessionRouteProvider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-react';
import BrowserTestProvider from '../BrowserTestProvider';
import { authKeys } from '@/api';
import { characterDetailKey, readCharacter, writeCharacter } from '@/api/characterCache';
import type { CharacterResponse } from '@/hooks/models';
import { appHistory } from '@/router/history';
import { PartyCharacterPage } from '@/pages/PartyCharacterPage';
import {
  confirmTabSession,
  quarantineTabSession,
} from '@/utils/tabSession';

const state = vi.hoisted(() => ({
  query: { isLoading: false, isSuccess: false, isFetching: false, isFetchedAfterMount: true, error: null as unknown, data: undefined as unknown },
}));

vi.mock('@/hooks/usePartyRepository', () => ({ usePartyDetail: () => state.query }));
vi.mock('@/components/molecules/character/CharacterSheetSkeleton', () => ({ CharacterSheetSkeleton: () => <div>loading sheet</div> }));
vi.mock('@/pages/NotFoundPage', () => ({ NotFoundPage: () => <div>not found</div> }));
vi.mock('@/pages/CharacterPage', () => ({ CharacterPage: () => <div>party sheet</div> }));

const PARTY_URL = '/party/p1/character/c1';

const renderPage = async (queryClient: QueryClient) => {
  if (!queryClient.getQueryState(authKeys.session())) {
    queryClient.setQueryData(authKeys.session(), { user: { id: 'viewer' } });
  }
  await render(
    <BrowserTestProvider>
      <QueryClientProvider client={queryClient}>
        <SessionRouteProvider>
          <PartyCharacterPage />
        </SessionRouteProvider>
      </QueryClientProvider>
    </BrowserTestProvider>,
  );
};

beforeEach(() => {
  confirmTabSession();
  appHistory.replace(PARTY_URL);
  state.query = { isLoading: false, isSuccess: false, isFetching: false, isFetchedAfterMount: true, error: null, data: undefined };
});

afterEach(() => {
  confirmTabSession();
});

describe('PartyCharacterPage after the scvm leaves the party', () => {
  it('settles on the plain sheet URL when the party is no longer readable', async () => {
    state.query = { ...state.query, error: { status: 404 } };
    await renderPage(new QueryClient());
    await expect.poll(() => appHistory.location.pathname).toBe('/character/c1');
  });

  it('settles on the plain sheet URL when the loaded roster no longer lists the scvm', async () => {
    state.query = { ...state.query, isSuccess: true, data: { id: 'p1', members: [{ characterId: 'other' }] } };
    await renderPage(new QueryClient());
    await expect.poll(() => appHistory.location.pathname).toBe('/character/c1');
  });

  it('clears a stale cached partyId across cached locales so the plain sheet does not send the scvm back', async () => {
    const queryClient = new QueryClient();
    writeCharacter(queryClient, 'c1', 'en', { id: 'c1', partyId: 'p1' } as CharacterResponse);
    writeCharacter(queryClient, 'c1', 'pl', { id: 'c1', partyId: 'p1' } as CharacterResponse);
    state.query = { ...state.query, error: { status: 404 } };
    await renderPage(queryClient);
    await expect.poll(() => readCharacter(queryClient, 'c1', 'en')?.partyId).toBeNull();
    expect(readCharacter(queryClient, 'c1', 'pl')?.partyId).toBeNull();
    expect(queryClient.getQueryData(characterDetailKey('c1', 'en'))).toBeTruthy();
    expect(queryClient.getQueryData(characterDetailKey('c1', 'pl'))).toBeTruthy();
  });

  it.each([true, false])('waits for a fresh roster before accepting cached absence (fetching %s)', async (isFetching) => {
    const queryClient = new QueryClient();
    writeCharacter(queryClient, 'c1', 'en', { id: 'c1', partyId: 'p1' } as CharacterResponse);
    state.query = {
      ...state.query,
      isSuccess: true,
      isFetchedAfterMount: false,
      isFetching,
      data: { id: 'p1', members: [] },
    };
    await renderPage(queryClient);
    await expect.element(page.getByText('loading sheet')).toBeVisible();
    expect(appHistory.location.pathname).toBe(PARTY_URL);
    expect(readCharacter(queryClient, 'c1', 'en')?.partyId).toBe('p1');
  });

  it('does not clear membership or redirect on a transient server error', async () => {
    const queryClient = new QueryClient();
    writeCharacter(queryClient, 'c1', 'en', { id: 'c1', partyId: 'p1' } as CharacterResponse);
    state.query = { ...state.query, error: { status: 500 } };
    await renderPage(queryClient);
    await expect.element(page.getByRole('button', { name: /retry/i })).toBeVisible();
    expect(appHistory.location.pathname).toBe(PARTY_URL);
    expect(readCharacter(queryClient, 'c1', 'en')?.partyId).toBe('p1');
  });

  it('does not clear membership or redirect while the tab session is unverified', async () => {
    quarantineTabSession();
    const queryClient = new QueryClient();
    writeCharacter(queryClient, 'c1', 'en', { id: 'c1', partyId: 'p1' } as CharacterResponse);
    state.query = { ...state.query, error: { status: 404 } };
    await renderPage(queryClient);
    await expect.element(page.getByText('loading sheet')).toBeVisible();
    expect(appHistory.location.pathname).toBe(PARTY_URL);
    expect(readCharacter(queryClient, 'c1', 'en')?.partyId).toBe('p1');
  });

  it('does not clear membership or redirect while auth is still pending', async () => {
    const queryClient = new QueryClient();
    writeCharacter(queryClient, 'c1', 'en', { id: 'c1', partyId: 'p1' } as CharacterResponse);
    let resolveAuth!: (value: unknown) => void;
    const pendingAuth = queryClient.fetchQuery({
      queryKey: authKeys.session(),
      queryFn: () =>
        new Promise((resolve) => {
          resolveAuth = resolve;
        }),
    });
    state.query = { ...state.query, error: { status: 404 } };
    await renderPage(queryClient);
    await expect.element(page.getByText('loading sheet')).toBeVisible();
    expect(appHistory.location.pathname).toBe(PARTY_URL);
    expect(readCharacter(queryClient, 'c1', 'en')?.partyId).toBe('p1');
    resolveAuth(null);
    await pendingAuth;
  });

  it('does not clear membership or redirect when a stale response belongs to another party', async () => {
    const queryClient = new QueryClient();
    writeCharacter(queryClient, 'c1', 'en', { id: 'c1', partyId: 'p1' } as CharacterResponse);
    state.query = {
      ...state.query,
      isSuccess: true,
      data: { id: 'other-party', members: [{ characterId: 'other' }] },
    };
    await renderPage(queryClient);
    await expect.element(page.getByText('loading sheet')).toBeVisible();
    expect(appHistory.location.pathname).toBe(PARTY_URL);
    expect(readCharacter(queryClient, 'c1', 'en')?.partyId).toBe('p1');
  });

  it('keeps the current membership when the old party URL of a scvm that moved to another party is opened', async () => {
    const queryClient = new QueryClient();
    writeCharacter(queryClient, 'c1', 'en', { id: 'c1', partyId: 'party-b' } as CharacterResponse);
    state.query = { ...state.query, error: { status: 404 } };
    await renderPage(queryClient);
    await expect.poll(() => appHistory.location.pathname).toBe('/character/c1');
    expect(readCharacter(queryClient, 'c1', 'en')?.partyId).toBe('party-b');
  });

  it('keeps the party URL while the roster has not loaded', async () => {
    state.query = { ...state.query, isLoading: false, isSuccess: false, isFetching: false };
    await renderPage(new QueryClient());
    expect(appHistory.location.pathname).toBe(PARTY_URL);
  });

  it('keeps the party sheet while the scvm is a member', async () => {
    state.query = { ...state.query, isSuccess: true, data: { id: 'p1', members: [{ characterId: 'c1' }] } };
    await renderPage(new QueryClient());
    await expect.element(page.getByText('party sheet')).toBeVisible();
    expect(appHistory.location.pathname).toBe(PARTY_URL);
  });
});
