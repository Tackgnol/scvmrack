import { act, renderHook } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { appHistory } from '@/router/history';
import { authKeys } from '@/api';
import { publishClass, removeClass, restoreClass, saveClass, unpublishClass, type SavedClassWithRefs } from '@/api/classes';
import { classKeys } from '@/features/classes/classKeys';
import { classPoolKeys } from '@/features/classPool/classPoolKeys';
import { blankDraft } from '@/components/organisms/class-creator/creatorShared.utils';
import { usePublishClass, useRemoveClass, useRestoreClass, useSaveClass, useUnpublishClass } from '@/features/classes/useClassActions';

vi.mock('@/api/classes', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/classes')>(),
  publishClass: vi.fn(), unpublishClass: vi.fn(), removeClass: vi.fn(), restoreClass: vi.fn(), saveClass: vi.fn(),
}));

const locales = ['en', 'pl'] as const;
const catalog = locales.flatMap(locale => [classKeys.mine(locale), classKeys.detail(7, locale), classPoolKeys.pool('party', locale)]);
const unrelated = [classKeys.creationBan(), classKeys.draft(5), classKeys.detail(9, 'pl'), classKeys.one(9), ['party', 'party', 'members']];
const input = { id: 7, draft: blankDraft(), revision: 3 };
const version: SavedClassWithRefs = {
  draft: input.draft, id: 8, version: 2, playingCount: 0, status: 'active', takenDownAt: null, takedownReason: null, savedRefs: {},
};

let client: QueryClient;
function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client }, children);
}

beforeEach(() => {
  vi.clearAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(authKeys.session(), { user: { id: 'alice' } });
  for (const key of [...catalog, ...unrelated, classKeys.drafts(), classKeys.one(7), classKeys.detail(8, 'en'), classKeys.detail(8, 'pl')]) {
    client.setQueryData(key, 'before');
  }
});

function expectStale(keys: readonly (readonly unknown[])[], expected: boolean) {
  for (const key of keys) {
    expect(client.getQueryState(key)?.isInvalidated, JSON.stringify(key)).toBe(expected);
  }
}

it.each([
  ['publish', usePublishClass, false],
  ['unpublish', useUnpublishClass, false],
  ['restore', useRestoreClass, true],
  ['archive', useRemoveClass, true],
] as const)('scopes %s to the affected class and localized catalogs', async (action, useAction, editorChanges) => {
  vi.mocked(removeClass).mockResolvedValue({ archived: true });
  const { result } = renderHook(() => useAction(), { wrapper });
  await act(async () => { await result.current.mutateAsync(7); });
  const request = { publish: publishClass, unpublish: unpublishClass, restore: restoreClass, archive: removeClass }[action];
  expect(request).toHaveBeenCalledTimes(1);
  expect(vi.mocked(request).mock.calls[0][0]).toBe(7);
  expectStale(catalog, true);
  expectStale([classKeys.one(7)], editorChanges);
  expectStale([...unrelated, classKeys.drafts()], false);
});

it('evicts a permanently removed class from the editor and both localized detail caches', async () => {
  const edit = { id: 12, classId: 7, draft: blankDraft(), revision: 1 };
  const other = { ...edit, id: 13, classId: 9 };
  client.setQueryData(classKeys.drafts(), [edit, other]);
  vi.mocked(removeClass).mockResolvedValueOnce({ archived: false });
  const { result } = renderHook(useRemoveClass, { wrapper });
  await act(async () => { await result.current.mutateAsync(7); });
  expect(client.getQueryState(classKeys.one(7))).toBeUndefined();
  for (const locale of locales) {
    expect(client.getQueryState(classKeys.detail(7, locale))).toBeUndefined();
    expectStale([classKeys.mine(locale), classPoolKeys.pool('party', locale)], true);
  }
  expect(client.getQueryData(classKeys.drafts())).toEqual([{ ...edit, classId: null }, other]);
  expectStale([classKeys.drafts()], true);
  expectStale(unrelated, false);
});

it('does not refresh or automatically repeat refused publication', async () => {
  vi.mocked(publishClass).mockRejectedValueOnce(Object.assign(new Error('slow down'), { statusCode: 429 }));
  const { result } = renderHook(usePublishClass, { wrapper });
  await act(async () => { await expect(result.current.mutateAsync(7)).rejects.toThrow('slow down'); });
  expect(publishClass).toHaveBeenCalledTimes(1);
  expectStale([...catalog, ...unrelated], false);
});

it('seeds the returned version before navigation and leaves the original saved version intact', async () => {
  vi.mocked(saveClass).mockResolvedValueOnce(version);
  const saved = vi.fn(() => expect(client.getQueryData(classKeys.one(8))).toEqual(version));
  const { result } = renderHook(() => useSaveClass(saved, vi.fn()), { wrapper });
  await act(async () => { await result.current.mutateAsync(input); });
  expect(saved).toHaveBeenCalledExactlyOnceWith(version, input);
  expectStale([...catalog, classKeys.detail(8, 'en'), classKeys.detail(8, 'pl')], true);
  expectStale([...unrelated, classKeys.drafts()], false);
  expect(client.getQueryData(classKeys.one(7))).toBe('before');
});

it('cancels a stale read of an in-place edit before writing the save response', async () => {
  let finish!: (value: string) => void;
  const key = classKeys.one(7);
  const read = client.fetchQuery({ queryKey: key, staleTime: 0, queryFn: () => new Promise<string>(resolve => { finish = resolve; }) }).catch(() => undefined);
  const updated = { ...version, id: 7 };
  vi.mocked(saveClass).mockResolvedValueOnce(updated);
  const { result } = renderHook(() => useSaveClass(vi.fn(), vi.fn()), { wrapper });
  await act(async () => { await result.current.mutateAsync(input); });
  finish('obsolete');
  await read;
  expect(client.getQueryData(key)).toEqual(updated);
});

it.each(['account change', 'session expiry'])('ignores a late save after %s', async change => {
  let finish!: (value: SavedClassWithRefs) => void;
  vi.mocked(saveClass).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const saved = vi.fn();
  const { result } = renderHook(() => useSaveClass(saved, vi.fn()), { wrapper });
  await act(async () => {
    const saving = result.current.mutateAsync(input);
    await vi.waitFor(() => expect(saveClass).toHaveBeenCalledOnce());
    const previous = appHistory.location.href;
    try {
      if (change === 'session expiry') {
        appHistory.replace('/?expired=true');
      } else {
        client.setQueryData(authKeys.session(), { user: { id: 'bob' } });
      }
      finish(version);
      await saving;
    } finally {
      appHistory.replace(previous);
    }
  });
  expect(saved).not.toHaveBeenCalled();
  expect(client.getQueryData(classKeys.one(8))).toBeUndefined();
  expectStale([...catalog, ...unrelated], false);
});
