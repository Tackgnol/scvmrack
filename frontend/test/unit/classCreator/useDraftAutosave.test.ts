import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authKeys } from '@/api';
import type { ClassDraft, StoredClassDraft } from '@/api/classes';
import { classKeys } from '@/features/classes/classKeys';

const api = vi.hoisted(() => ({
  createClassDraft: vi.fn(),
  updateClassDraft: vi.fn(),
  deleteClassDraft: vi.fn(),
  getClassDraft: vi.fn(),
}));
vi.mock('@/api/classes', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/classes')>(),
  ...api,
}));

import { useDraftAutosave } from '@/features/classes/useDraftAutosave';

const draft = { name: { en: 'Gutter Prophet', pl: '' } } as unknown as ClassDraft;
const stored = (id: number): StoredClassDraft =>
  ({ id, classId: 7, draft, revision: 1, updatedAt: '2026-10-12T00:00:00.000Z' }) as StoredClassDraft;

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
function wrapper({ children }: { children: ReactNode }) {
  return createElement(QueryClientProvider, { client: queryClient }, children);
}
beforeEach(() => {
  api.updateClassDraft.mockReset();
  queryClient.clear();
  localStorage.clear();
});

describe('useDraftAutosave after the class is saved', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    api.deleteClassDraft.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it('keeps the previous GM’s edit locally instead of flushing it under a new account', async () => {
    queryClient.setQueryData(authKeys.session(), { user: { id: 'alice' } });
    const { unmount } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 1, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper },
    );
    queryClient.setQueryData(authKeys.session(), { user: { id: 'bob' } });
    unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(api.updateClassDraft).not.toHaveBeenCalled();
    expect(api.createClassDraft).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem('scvmrack-class-draft-unsaved-v1:5')!)).toEqual({ baseRevision: 1, draft });
  });

  it('writes each edit once instead of re-saving after every save', async () => {
    let serverRevision = 1;
    api.updateClassDraft.mockImplementation(async () => ({ ...stored(1), revision: ++serverRevision }));
    const replaceDraft = vi.fn();
    renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 2, initialDraft: stored(1), replaceDraft }),
      { wrapper },
    );

    await act(async () => { vi.advanceTimersByTime(1_000); });
    await act(async () => { vi.advanceTimersByTime(10_000); });

    expect(api.updateClassDraft).toHaveBeenCalledTimes(1);
  });

  it('does not recreate a draft from an in-flight write or the unmount flush', async () => {
    let failWrite: (error: Error) => void = () => undefined;
    api.updateClassDraft.mockImplementation(
      () => new Promise<StoredClassDraft>((_resolve, reject) => { failWrite = reject; })
    );
    const replaceDraft = vi.fn();
    const { result, unmount } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 2, initialDraft: stored(1), replaceDraft }),
      { wrapper },
    );

    await act(async () => { vi.advanceTimersByTime(1_000); });
    expect(api.updateClassDraft).toHaveBeenCalledTimes(1);

    await act(async () => { await result.current.complete(); });
    // the save deleted the draft, so the pending write comes back as a 409
    await act(async () => { failWrite(new Error('Draft not found')); });
    unmount();
    await act(async () => { vi.advanceTimersByTime(10_000); });

    expect(api.createClassDraft).not.toHaveBeenCalled();
    expect(api.updateClassDraft).toHaveBeenCalledTimes(1);
  });

  it('retries Keep mine with force after an offline failure, then returns to revision checks', async () => {
    const stale = Object.assign(new Error('conflict'), { statusCode: 409, code: 'DRAFT_STALE' });
    api.updateClassDraft
      .mockRejectedValueOnce(stale)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ ...stored(5), revision: 3 })
      .mockResolvedValueOnce({ ...stored(5), revision: 4 });
    const { result, rerender } = renderHook(({ revision }) =>
      useDraftAutosave({ classId: 7, draft, revision, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper, initialProps: { revision: 1 } },
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(result.current.state).toBe('conflict');
    await act(async () => { await result.current.keepMine(); });
    expect(result.current.state).toBe('offline');
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(api.updateClassDraft).toHaveBeenCalledTimes(3);
    expect(api.updateClassDraft).toHaveBeenNthCalledWith(3, { id: 5, revision: 1, force: true, draft });
    expect(result.current.state).toBe('saved');
    rerender({ revision: 2 });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(api.updateClassDraft).toHaveBeenLastCalledWith({ id: 5, revision: 3, force: false, draft });
  });

  it.each(['offline', 'rate limited'])('flushes Keep mine on unmount only when retryable (%s)', async failure => {
    const stale = Object.assign(new Error('conflict'), { statusCode: 409, code: 'DRAFT_STALE' });
    const error = failure === 'offline' ? new Error('offline') : Object.assign(new Error('slow down'), { statusCode: 429 });
    api.updateClassDraft.mockRejectedValueOnce(stale).mockRejectedValueOnce(error).mockResolvedValue({ ...stored(5), revision: 3 });
    const { result, unmount } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 1, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper },
    );
    await act(async () => { await result.current.persist(); });
    await act(async () => { await result.current.keepMine(); });
    unmount();
    expect(api.updateClassDraft).toHaveBeenCalledTimes(failure === 'offline' ? 3 : 2);
    expect(api.updateClassDraft).toHaveBeenLastCalledWith({ id: 5, revision: 1, draft, force: true });
  });

  it('flushes a queued edit at the returned revision if a pending discard fails', async () => {
    let finish!: (value: StoredClassDraft) => void;
    const edited = { ...draft, name: { en: 'Later edit', pl: '' } };
    api.updateClassDraft
      .mockReturnValueOnce(new Promise<StoredClassDraft>(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ ...stored(5), draft: edited, revision: 3 });
    api.deleteClassDraft.mockRejectedValueOnce(new Error('offline'));
    const { result, rerender } = renderHook(({ revision }) =>
      useDraftAutosave({ classId: 7, draft: revision === 1 ? draft : edited, revision, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper, initialProps: { revision: 1 } },
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    rerender({ revision: 2 });
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    await act(async () => {
      const discard = result.current.discard();
      finish({ ...stored(5), revision: 2 });
      await expect(discard).rejects.toThrow('offline');
    });
    expect(api.updateClassDraft).toHaveBeenCalledTimes(2);
    expect(api.updateClassDraft).toHaveBeenLastCalledWith({ id: 5, revision: 2, force: false, draft: edited });
    expect(result.current.record?.revision).toBe(3);
  });

  it('reconciles an already deleted draft only for DRAFT_NOT_FOUND', async () => {
    const missing = Object.assign(new Error('missing'), { statusCode: 404 });
    api.deleteClassDraft.mockRejectedValueOnce(missing)
      .mockRejectedValueOnce(Object.assign(new Error('gone'), { statusCode: 404, code: 'DRAFT_NOT_FOUND' }));
    queryClient.setQueryData(classKeys.draft(5), stored(5));
    const { result } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 0, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper },
    );
    await act(async () => { await expect(result.current.discard()).rejects.toThrow('missing'); });
    expect(result.current.record?.id).toBe(5);
    await act(async () => { expect(await result.current.discard()).toBe(true); });
    expect(queryClient.getQueryData(classKeys.draft(5))).toBeUndefined();
    expect(result.current.record).toBeNull();
  });

  it('keeps the draft when server deletion fails', async () => {
    api.deleteClassDraft.mockRejectedValueOnce(new Error('Offline'));
    const { result } = renderHook(() =>
      useDraftAutosave({ classId: null, draft, revision: 2, initialDraft: { ...stored(5), classId: null }, replaceDraft: vi.fn() }),
      { wrapper },
    );

    await expect(act(async () => result.current.discard())).rejects.toThrow('Offline');

    expect(result.current.record?.id).toBe(5);
  });

  it('removes a save that finishes while discard is in flight', async () => {
    let finishSave: (record: StoredClassDraft) => void = () => undefined;
    api.createClassDraft.mockImplementation(() => new Promise<StoredClassDraft>((resolve) => { finishSave = resolve; }));
    const { result, unmount } = renderHook(() =>
      useDraftAutosave({ classId: null, draft, revision: 2, initialDraft: null, replaceDraft: vi.fn() }),
      { wrapper },
    );

    await act(async () => { vi.advanceTimersByTime(1_000); });
    await act(async () => {
      const discarded = result.current.discard();
      finishSave({ ...stored(5), classId: null });
      await discarded;
    });
    unmount();

    expect(api.deleteClassDraft).toHaveBeenCalledWith(5);
  });

  it('keeps an in-flight saved draft available when deletion fails, then retries', async () => {
    let finishSave: (record: StoredClassDraft) => void = () => undefined;
    api.createClassDraft.mockImplementation(() => new Promise<StoredClassDraft>((resolve) => { finishSave = resolve; }));
    api.deleteClassDraft.mockRejectedValueOnce(new Error('Offline'));
    const { result } = renderHook(() =>
      useDraftAutosave({ classId: null, draft, revision: 2, initialDraft: null, replaceDraft: vi.fn() }),
      { wrapper },
    );

    await act(async () => { vi.advanceTimersByTime(1_000); });
    await act(async () => {
      const discarded = result.current.discard();
      finishSave({ ...stored(5), classId: null });
      await expect(discarded).rejects.toThrow('Offline');
    });
    expect(result.current.record?.id).toBe(5);

    await act(async () => { await result.current.discard(); });
    expect(api.deleteClassDraft).toHaveBeenCalledTimes(2);
  });

  it('waits for a pending PUT and only deletes once across duplicate clicks and unmount', async () => {
    let finish!: (value: StoredClassDraft) => void;
    api.updateClassDraft.mockReturnValueOnce(new Promise<StoredClassDraft>(resolve => { finish = resolve; }));
    const { result, unmount } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 2, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper },
    );
    await act(async () => { vi.advanceTimersByTime(1000); });
    await act(async () => {
      const first = result.current.discard();
      const second = result.current.discard();
      expect(api.deleteClassDraft).not.toHaveBeenCalled();
      unmount();
      finish({ ...stored(5), revision: 2 });
      await Promise.all([first, second]);
    });
    expect(api.deleteClassDraft).toHaveBeenCalledExactlyOnceWith(5);
    expect(api.updateClassDraft).toHaveBeenCalledTimes(1);
    expect(api.createClassDraft).not.toHaveBeenCalled();
  });

  it('preserves a concurrent edit on a 429 and never automatically replays the delete', async () => {
    const key = 'scvmrack-class-draft-unsaved-v1:5';
    const refused = Object.assign(new Error('slow down'), { statusCode: 429 });
    api.deleteClassDraft.mockRejectedValueOnce(refused);
    const { result } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 2, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper },
    );
    await act(async () => { await expect(result.current.discard()).rejects.toThrow('slow down'); });
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({ baseRevision: 1, draft });
    api.updateClassDraft.mockRejectedValueOnce(refused);
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(api.deleteClassDraft).toHaveBeenCalledTimes(1);
    expect(api.updateClassDraft).toHaveBeenCalledTimes(1);
    await act(async () => { await result.current.discard(); });
    expect(localStorage.getItem(key)).toBeNull();
    expect(api.deleteClassDraft).toHaveBeenCalledTimes(2);
  });

  it('does not delete a newer remote revision when the pending write reports a conflict', async () => {
    const stale = Object.assign(new Error('conflict'), { statusCode: 409, code: 'DRAFT_STALE' });
    api.updateClassDraft.mockRejectedValueOnce(stale);
    const { result } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 2, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper },
    );
    await act(async () => {
      void result.current.persist();
      await expect(result.current.discard()).rejects.toThrow('conflict');
    });
    expect(result.current.state).toBe('conflict');
    expect(api.deleteClassDraft).not.toHaveBeenCalled();
    expect(localStorage.getItem('scvmrack-class-draft-unsaved-v1:5')).not.toBeNull();
  });

  it('commits once, evicts only the consumed draft and retries only a failed list refresh', async () => {
    queryClient.setQueryData(classKeys.drafts(), [stored(5), stored(6)]);
    queryClient.setQueryData(classKeys.draft(5), stored(5));
    queryClient.setQueryData(classKeys.draft(6), stored(6));
    queryClient.setQueryData(classKeys.one(7), { id: 7 });
    queryClient.setQueryData(classKeys.creationBan(), { banned: false });
    const refresh = vi.spyOn(queryClient, 'invalidateQueries').mockRejectedValueOnce(new Error('offline'));
    const { result, unmount } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft, revision: 2, initialDraft: stored(5), replaceDraft: vi.fn() }),
      { wrapper },
    );
    await act(async () => { expect(await result.current.discard()).toBe(false); });
    expect(result.current.record).toBeNull();
    expect(result.current.refreshFailed).toBe(true);
    expect(queryClient.getQueryData(classKeys.drafts())).toEqual([stored(6)]);
    expect(queryClient.getQueryData(classKeys.draft(5))).toBeUndefined();
    await act(async () => { expect(await result.current.retryRefresh()).toBe(true); });
    unmount();
    expect(api.deleteClassDraft).toHaveBeenCalledExactlyOnceWith(5);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledWith({ queryKey: classKeys.drafts(), exact: true }, { throwOnError: true });
    for (const key of [classKeys.one(7), classKeys.creationBan(), classKeys.draft(6)]) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    }
    refresh.mockRestore();
  });

  it('autosaves a new edit after discard', async () => {
    const { result, rerender } = renderHook(({ revision }) =>
      useDraftAutosave({ classId: null, draft, revision, initialDraft: { ...stored(5), classId: null }, replaceDraft: vi.fn() }),
      { initialProps: { revision: 2 }, wrapper }
    );
    api.createClassDraft.mockResolvedValue({ ...stored(6), classId: null });

    await act(async () => { await result.current.discard(); });
    rerender({ revision: 3 });
    await act(async () => { vi.advanceTimersByTime(1_000); });

    expect(api.createClassDraft).toHaveBeenCalledTimes(1);
  });

  it('does not resave a discarded draft from the unmount flush', async () => {
    const record = { ...stored(5), classId: null };
    const { result, unmount } = renderHook(() =>
      useDraftAutosave({ classId: null, draft, revision: 2, initialDraft: record, replaceDraft: vi.fn() }),
      { wrapper },
    );

    await act(async () => { await result.current.discard(); });
    await act(async () => { vi.advanceTimersByTime(10_000); });
    unmount();
    await act(async () => { vi.advanceTimersByTime(10_000); });

    expect(api.deleteClassDraft).toHaveBeenCalledWith(5);
    expect(api.createClassDraft).not.toHaveBeenCalled();
    expect(api.updateClassDraft).not.toHaveBeenCalled();
  });
});

describe('useDraftAutosave completing a save', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    api.deleteClassDraft.mockResolvedValue(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it('leaves the draft the server discarded alone and deletes one the save did not name', () => {
    const named = renderHook(() =>
      useDraftAutosave({ classId: null, draft, revision: 1, initialDraft: { ...stored(5), classId: null }, replaceDraft: vi.fn() }),
      { wrapper },
    );
    act(() => named.result.current.complete(5));
    expect(api.deleteClassDraft).not.toHaveBeenCalled();

    const unnamed = renderHook(() =>
      useDraftAutosave({ classId: null, draft, revision: 1, initialDraft: { ...stored(6), classId: null }, replaceDraft: vi.fn() }),
      { wrapper },
    );
    act(() => unnamed.result.current.complete(undefined));
    expect(api.deleteClassDraft).toHaveBeenCalledWith(6);
  });
});

describe('useDraftAutosave keeps unsaved edits across a session expiry', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  const edited = { name: { en: 'Gutter Prophet, edited', pl: '' } } as unknown as ClassDraft;
  const unauthorized = Object.assign(new Error('Your session expired'), { statusCode: 401, code: 'UNAUTHORIZED' });

  it('keeps the last edit when the session expires during the unmount flush', async () => {
    api.updateClassDraft.mockRejectedValueOnce(unauthorized);
    const { unmount } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft: edited, revision: 2, initialDraft: stored(1), replaceDraft: vi.fn() }),
      { wrapper },
    );
    await act(async () => { unmount(); });
    expect(api.updateClassDraft).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('scvmrack-class-draft-unsaved-v1:1')!)).toEqual({
      baseRevision: 1, draft: edited,
    });
  });

  it('does not retry a rate-limited write when the editor unmounts', async () => {
    api.updateClassDraft.mockRejectedValueOnce(Object.assign(new Error('slow down'), { statusCode: 429 }));
    const { unmount } = renderHook(() =>
      useDraftAutosave({ classId: 7, draft: edited, revision: 2, initialDraft: stored(1), replaceDraft: vi.fn() }),
      { wrapper },
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    await act(async () => { unmount(); });
    expect(api.updateClassDraft).toHaveBeenCalledTimes(1);
  });

  it('keeps the refused edit in the browser and clears it once a save lands', async () => {
    api.updateClassDraft.mockRejectedValueOnce(unauthorized);
    const replaceDraft = vi.fn();
    const { result, rerender } = renderHook(
      ({ revision }) => useDraftAutosave({ classId: 7, draft: edited, revision, initialDraft: stored(1), replaceDraft }),
      { wrapper, initialProps: { revision: 2 } },
    );

    await act(async () => { vi.advanceTimersByTime(1_000); });
    expect(result.current.state).toBe('unsaved');
    expect(JSON.parse(localStorage.getItem('scvmrack-class-draft-unsaved-v1:1') ?? 'null')).toEqual({
      baseRevision: 1,
      draft: edited,
    });

    api.updateClassDraft.mockResolvedValueOnce({ ...stored(1), draft: edited, revision: 2 });
    rerender({ revision: 3 });
    await act(async () => { vi.advanceTimersByTime(1_000); });

    expect(result.current.state).toBe('saved');
    expect(localStorage.getItem('scvmrack-class-draft-unsaved-v1:1')).toBeNull();
  });
});
