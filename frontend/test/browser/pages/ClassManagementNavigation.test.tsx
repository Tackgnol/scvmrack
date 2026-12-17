import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Link, Outlet, RouterProvider } from '@tanstack/react-router';
import { render } from 'vitest-browser-react';
import { page, userEvent } from 'vitest/browser';
import { beforeEach, expect, it, vi } from 'vitest';
import { createClassDraft, deleteClassDraft, getClass, getClassDraft, getMyCreationBan, listClassDrafts, listMyClasses, saveClass, updateClassDraft, type OwnClassSummary, type SavedClass, type StoredClassDraft } from '@/api/classes';
import { classKeys } from '@/features/classes/classKeys';
import { blankDraft } from '@/components/organisms/class-creator/creatorShared.utils';
import { ClassesPage } from '@/pages/ClassesPage';
import { ClassCreatorPage } from '@/pages/ClassCreatorPage';
import BrowserTestProvider from '../BrowserTestProvider';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: true, isLoading: false }) }));
vi.mock('@/api/classes', async importOriginal => ({
  ...await importOriginal<typeof import('@/api/classes')>(),
  createClassDraft: vi.fn(), updateClassDraft: vi.fn(), deleteClassDraft: vi.fn(), getClass: vi.fn(), getClassDraft: vi.fn(),
  getMyCreationBan: vi.fn(), listClassDrafts: vi.fn(), listMyClasses: vi.fn(), saveClass: vi.fn(),
}));

function ClassManagementNavigation() {
  return <><Link to="/gm/classes">My classes</Link><Outlet /></>;
}

async function openManagement(initialPath = '/gm/classes') {
  const root = createRootRoute({ component: ClassManagementNavigation });
  const routes = [
    createRoute({ getParentRoute: () => root, path: '/gm/classes', component: ClassesPage }),
    createRoute({ getParentRoute: () => root, path: '/gm/classes/new', component: ClassCreatorPage }),
    createRoute({ getParentRoute: () => root, path: '/gm/classes/draft/$draftId', component: ClassCreatorPage }),
    createRoute({ getParentRoute: () => root, path: '/gm/classes/$classId', component: ClassCreatorPage }),
  ];
  const router = createRouter({ routeTree: root.addChildren(routes), history: createMemoryHistory({ initialEntries: [initialPath] }) });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 300_000 }, mutations: { retry: false } } });
  await render(<QueryClientProvider client={client}><BrowserTestProvider><RouterProvider router={router} /></BrowserTestProvider></QueryClientProvider>);
  return { router, client };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getMyCreationBan).mockResolvedValue({ banned: false });
  vi.mocked(listClassDrafts).mockResolvedValue([]);
  vi.mocked(listMyClasses).mockResolvedValue([]);
});

it('discovers and resumes an autosaved new draft through normal navigation (RPG-324)', async () => {
  const record: StoredClassDraft = { id: 14, classId: null, draft: { ...blankDraft(), name: { en: 'Ash Navigator', pl: '' } }, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' };
  vi.mocked(createClassDraft).mockImplementation(async () => {
    vi.mocked(listClassDrafts).mockResolvedValue([record]);
    return record;
  });
  vi.mocked(getClassDraft).mockResolvedValue(record);
  await openManagement();
  await expect.element(page.getByRole('heading', { name: 'My classes', exact: true })).toBeVisible();
  await userEvent.click(page.getByRole('link', { name: 'Forge a class', exact: true }));
  await userEvent.fill(page.getByRole('textbox', { name: 'Class name', exact: true }), 'Ash Navigator');
  await expect.element(page.getByText(/^Draft saved ·/)).toBeVisible();
  await userEvent.click(page.getByRole('link', { name: 'My classes', exact: true }));
  await expect.element(page.getByText('Ash Navigator', { exact: true })).toBeVisible();
  await userEvent.click(page.getByRole('link', { name: 'Resume', exact: true }));
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Ash Navigator');
});

it.each(['saved', 'offline'])('opens the returned class version after a %s autosave (RPG-324)', async autosave => {
  const draft = { ...blankDraft(), name: { en: 'Ash Navigator', pl: '' }, description: { en: 'Follow the ash road.', pl: '' }, origins: [{ en: 'A burnt chapel', pl: '' }] };
  const earlier: SavedClass = { id: 16, version: 1, status: 'active', playingCount: 1, takenDownAt: null, takedownReason: null, draft };
  const summary: OwnClassSummary = { id: 16, lineageId: 'navigator', name: 'Ash Navigator', description: 'Follow the ash road.', languages: ['en'], visibility: 'private', status: 'active', originCount: 1, takenDownAt: null, takedownReason: null, everPublished: false };
  vi.mocked(listMyClasses).mockResolvedValue([summary]);
  if (autosave === 'saved') {
    vi.mocked(createClassDraft).mockImplementationOnce(async input => ({
      id: 33, classId: 16, draft: input.draft, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z',
    }));
  } else {
    vi.mocked(createClassDraft).mockRejectedValueOnce(new Error('offline'));
  }
  vi.mocked(getClass).mockImplementation(async id => id === 16 ? earlier : { ...earlier, id: 17, version: 2, draft: { ...draft, name: { en: 'Ash Navigator II', pl: '' } } });
  vi.mocked(saveClass).mockImplementation(async input => {
    vi.mocked(listMyClasses).mockResolvedValue([{ ...summary, id: 17, name: 'Ash Navigator II' }]);
    return { ...earlier, id: 17, version: 2, draft: input.draft, savedRefs: {} };
  });
  const { router } = await openManagement();
  await userEvent.click(page.getByRole('link', { name: 'Edit Ash Navigator', exact: true }));
  await userEvent.fill(page.getByRole('textbox', { name: 'Class name', exact: true }), 'Ash Navigator II');
  await userEvent.click(page.getByRole('button', { name: /Test roll & save/ }).first());
  await userEvent.click(page.getByRole('button', { name: 'Save class', exact: true }));
  await expect.poll(() => router.state.location.pathname).toBe('/gm/classes/17');
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Ash Navigator II');
  expect({
    reads: vi.mocked(getClass).mock.calls,
    writes: vi.mocked(saveClass).mock.calls.map(([input]) => input.draftId),
    drafts: vi.mocked(listClassDrafts).mock.calls.length,
    permissions: vi.mocked(getMyCreationBan).mock.calls.length,
  }).toEqual({
    reads: [[16]],
    writes: [autosave === 'saved' ? 33 : undefined],
    drafts: autosave === 'saved' ? 2 : 1,
    permissions: 0,
  });
  await userEvent.click(page.getByRole('link', { name: 'My classes', exact: true }));
  await expect.element(page.getByRole('link', { name: 'Edit Ash Navigator II', exact: true })).toHaveAttribute('href', '/gm/classes/17');
  await userEvent.click(page.getByRole('link', { name: 'Edit Ash Navigator II', exact: true }));
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Ash Navigator II');
});

it.each(['create', 'update'] as const)('discovers a draft after its late navigation %s finishes (RPG-324)', async operation => {
  const earlier: StoredClassDraft = { id: 14, classId: null, draft: { ...blankDraft(), name: { en: 'Earlier draft', pl: '' } }, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' };
  const latest = { ...earlier, draft: { ...earlier.draft, name: { en: 'Latest Navigator', pl: '' } }, revision: 2 };
  let finishSave: () => void = () => { throw new Error('Navigation save has not started'); };
  const pendingSave = () => new Promise<StoredClassDraft>(resolve => {
    finishSave = () => {
      vi.mocked(listClassDrafts).mockResolvedValue([latest]);
      vi.mocked(getClassDraft).mockResolvedValue(latest);
      resolve(latest);
    };
  });
  vi.mocked(createClassDraft).mockImplementation(pendingSave);
  vi.mocked(updateClassDraft).mockImplementation(pendingSave);
  if (operation === 'update') {
    vi.mocked(listClassDrafts).mockResolvedValue([earlier]);
    vi.mocked(getClassDraft).mockResolvedValue(earlier);
  }
  await openManagement();
  await expect.element(page.getByRole('heading', { name: 'My classes', exact: true })).toBeVisible();
  await userEvent.click(page.getByRole('link', { name: operation === 'create' ? 'Forge a class' : 'Resume', exact: true }));
  await userEvent.fill(page.getByRole('textbox', { name: 'Class name', exact: true }), 'Latest Navigator');
  const save = operation === 'create' ? createClassDraft : updateClassDraft;
  expect(save).not.toHaveBeenCalled();
  const reads = vi.mocked(listClassDrafts).mock.calls.length;
  await userEvent.click(page.getByRole('link', { name: 'My classes', exact: true }));
  await expect.poll(() => vi.mocked(listClassDrafts).mock.calls.length).toBeGreaterThan(reads);
  await expect.poll(() => save).toHaveBeenCalledTimes(1);
  await expect.element(page.getByRole('heading', { name: 'My classes', exact: true })).toBeVisible();
  finishSave();
  await expect.element(page.getByText('Latest Navigator', { exact: true })).toBeVisible();
  await userEvent.click(page.getByRole('link', { name: 'Resume', exact: true }));
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Latest Navigator');
});

it('keeps an existing class editor open when its own autosave finishes (RPG-324)', async () => {
  const draft = { ...blankDraft(), name: { en: 'Navigator', pl: '' } };
  vi.mocked(getClass).mockResolvedValue({ id: 16, version: 1, status: 'active', playingCount: 1, takenDownAt: null, takedownReason: null, draft });
  vi.mocked(createClassDraft).mockImplementation(async input => {
    const record: StoredClassDraft = { id: 14, classId: 16, draft: input.draft, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' };
    vi.mocked(listClassDrafts).mockResolvedValue([record]);
    return record;
  });
  vi.mocked(updateClassDraft).mockResolvedValue({ id: 14, classId: 16, draft, revision: 2, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' });
  await openManagement('/gm/classes/16');
  await userEvent.fill(page.getByRole('textbox', { name: 'Class name', exact: true }), 'Navigator II');
  await expect.element(page.getByText(/^Draft saved ·/)).toBeVisible();
  await userEvent.fill(page.getByRole('textbox', { name: 'Description', exact: true }), 'Still editing this class.');
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Navigator II');
});

it('waits for edits queued behind an in-flight autosave before refreshing My classes (RPG-324)', async () => {
  let finishCreate: () => void = () => { throw new Error('Create has not started'); };
  let finishUpdate: () => void = () => { throw new Error('Update has not started'); };
  vi.mocked(createClassDraft).mockImplementation(input => new Promise(resolve => {
    finishCreate = () => {
      const record: StoredClassDraft = { id: 14, classId: null, draft: input.draft, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' };
      vi.mocked(listClassDrafts).mockResolvedValue([record]);
      resolve(record);
    };
  }));
  vi.mocked(updateClassDraft).mockImplementation(input => new Promise(resolve => {
    finishUpdate = () => {
      const record: StoredClassDraft = { id: 14, classId: null, draft: input.draft, revision: 2, updatedAt: '2026-10-23T12:00:01Z', expiresAt: '2027-01-21T12:00:01Z' };
      vi.mocked(listClassDrafts).mockResolvedValue([record]);
      vi.mocked(getClassDraft).mockResolvedValue(record);
      resolve(record);
    };
  }));
  await openManagement();
  await userEvent.click(page.getByRole('link', { name: 'Forge a class', exact: true }));
  await userEvent.fill(page.getByRole('textbox', { name: 'Class name', exact: true }), 'Earlier Navigator');
  await expect.poll(() => createClassDraft).toHaveBeenCalledTimes(1);
  await userEvent.fill(page.getByRole('textbox', { name: 'Class name', exact: true }), 'Latest Navigator');
  await userEvent.click(page.getByRole('link', { name: 'My classes', exact: true }));
  await expect.element(page.getByRole('heading', { name: 'My classes', exact: true })).toBeVisible();
  finishCreate();
  await expect.poll(() => updateClassDraft).toHaveBeenCalledTimes(1);
  finishUpdate();
  await expect.element(page.getByText('Latest Navigator', { exact: true })).toBeVisible();
  await userEvent.click(page.getByRole('link', { name: 'Resume', exact: true }));
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Latest Navigator');
});

it.each(['before', 'after'] as const)('refreshes after consumed-draft deletion when autosave resolves %s the class save (RPG-324)', async order => {
  const draft = { ...blankDraft(), name: { en: 'Navigator', pl: '' }, description: { en: 'The ash road.', pl: '' }, origins: [{ en: 'A burnt chapel', pl: '' }] };
  vi.mocked(getClass).mockResolvedValue({ id: 16, version: 1, status: 'active', playingCount: 0, takenDownAt: null, takedownReason: null, draft });
  let finishCreate: () => void = () => { throw new Error('Create has not started'); };
  let finishDelete: () => void = () => { throw new Error('Delete has not started'); };
  let finishSave: () => void = () => { throw new Error('Save has not started'); };
  vi.mocked(createClassDraft).mockImplementation(input => new Promise(resolve => {
    finishCreate = () => {
      const record: StoredClassDraft = { id: 14, classId: 16, draft: input.draft, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' };
      vi.mocked(listClassDrafts).mockResolvedValue([record]);
      resolve(record);
    };
  }));
  vi.mocked(deleteClassDraft).mockImplementation(() => new Promise(resolve => {
    finishDelete = () => {
      vi.mocked(listClassDrafts).mockResolvedValue([]);
      resolve();
    };
  }));
  vi.mocked(saveClass).mockImplementation(input => new Promise(resolve => {
    finishSave = () => resolve({ id: 16, version: 1, status: 'active', playingCount: 0, takenDownAt: null, takedownReason: null, draft: input.draft, savedRefs: {} });
  }));
  await openManagement('/gm/classes/16');
  await userEvent.fill(page.getByRole('textbox', { name: 'Class name', exact: true }), 'Saved Navigator');
  await expect.poll(() => createClassDraft).toHaveBeenCalledTimes(1);
  await userEvent.click(page.getByRole('button', { name: /Test roll & save/ }).first());
  await userEvent.click(page.getByRole('button', { name: 'Save class', exact: true }));
  await expect.poll(() => saveClass).toHaveBeenCalledTimes(1);
  if (order === 'before') {
    finishCreate();
    await expect.element(page.getByText(/^Draft saved ·/)).toBeVisible();
    await userEvent.click(page.getByRole('link', { name: 'My classes', exact: true }));
  }
  finishSave();
  if (order === 'after') {
    await expect.element(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
    await userEvent.click(page.getByRole('link', { name: 'My classes', exact: true }));
  }
  await expect.element(page.getByRole('heading', { name: 'My classes', exact: true })).toBeVisible();
  if (order === 'after') {
    finishCreate();
  }
  await expect.poll(() => deleteClassDraft).toHaveBeenCalledWith(14);
  const reads = vi.mocked(listClassDrafts).mock.calls.length;
  finishDelete();
  await expect.poll(() => vi.mocked(listClassDrafts).mock.calls.length).toBeGreaterThan(reads);
  await expect.element(page.getByRole('link', { name: 'Resume', exact: true })).not.toBeInTheDocument();
});


it('navigates to the saved class on first save and reads it again on reload (RPG-361)', async () => {
  const draft = { ...blankDraft(), name: { en: 'Saved Navigator', pl: '' }, description: { en: 'The ash road.', pl: '' }, origins: [{ en: 'A burnt chapel', pl: '' }] };
  const saved: SavedClass = { id: 19, version: 1, status: 'active', playingCount: 0, takenDownAt: null, takedownReason: null, draft };
  vi.mocked(saveClass).mockResolvedValue({ ...saved, savedRefs: {} });
  vi.mocked(getClass).mockResolvedValue(saved);
  const { router, client } = await openManagement('/gm/classes/new');
  await userEvent.fill(page.getByRole('textbox', { name: 'Class name', exact: true }), 'Saved Navigator');
  await userEvent.fill(page.getByRole('textbox', { name: 'Description', exact: true }), 'The ash road.');
  await userEvent.click(page.getByRole('button', { name: /Origins/ }).first());
  await userEvent.click(page.getByRole('button', { name: 'Add origin', exact: true }));
  await userEvent.fill(page.getByRole('textbox', { name: 'Origin 1', exact: true }), 'A burnt chapel');
  await userEvent.click(page.getByRole('button', { name: /Test roll & save/ }).first());
  await userEvent.click(page.getByRole('button', { name: 'Save class', exact: true }));
  await expect.poll(() => router.state.location.pathname).toBe('/gm/classes/19');
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Saved Navigator');
  await router.navigate({ to: '/gm/classes' });
  client.clear();
  await router.navigate({ to: '/gm/classes/$classId', params: { classId: '19' } });
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Saved Navigator');
  expect(getClass).toHaveBeenCalledWith(19);
});

it('leaves a discarded draft URL for My classes (RPG-362)', async () => {
  vi.mocked(getClassDraft).mockResolvedValue({ id: 14, classId: null, draft: blankDraft(), revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' });
  vi.mocked(deleteClassDraft).mockResolvedValue(undefined);
  const { router, client } = await openManagement('/gm/classes/draft/14');
  await userEvent.click(page.getByRole('button', { name: 'Discard', exact: true }));
  await userEvent.click(page.getByRole('alertdialog').getByRole('button', { name: 'Discard', exact: true }));
  await expect.poll(() => router.state.location.pathname).toBe('/gm/classes');
  await expect.element(page.getByRole('heading', { name: 'My classes', exact: true })).toBeVisible();
  expect(deleteClassDraft).toHaveBeenCalledExactlyOnceWith(14);
  expect(getClassDraft).toHaveBeenCalledExactlyOnceWith(14);
  expect(client.getQueryData(classKeys.draft(14))).toBeUndefined();
  expect(listClassDrafts).toHaveBeenCalledTimes(1);
});

it('discards the saved-class prompt without refetching unrelated data or reopening it', async () => {
  const draft = { ...blankDraft(), name: { en: 'Ink Keeper', pl: '' } };
  const saved: SavedClass = { id: 7, version: 1, status: 'active', playingCount: 1, takenDownAt: null, takedownReason: null, draft };
  const record: StoredClassDraft = { id: 24, classId: 7, draft, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' };
  vi.mocked(getClass).mockResolvedValue(saved);
  vi.mocked(listClassDrafts).mockResolvedValueOnce([record]).mockResolvedValue([]);
  vi.mocked(deleteClassDraft).mockResolvedValue(undefined);
  const { client } = await openManagement('/gm/classes/7');
  await expect.element(page.getByRole('button', { name: 'Resume' })).toBeVisible();
  client.setQueryData(classKeys.draft(24), record);
  client.setQueryData(classKeys.creationBan(), { banned: false });
  localStorage.setItem('scvmrack-class-draft-unsaved-v1:24', 'mirror');
  await userEvent.click(page.getByRole('button', { name: 'Discard', exact: true }));
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Ink Keeper');
  await expect.poll(() => client.isMutating()).toBe(0);
  expect(deleteClassDraft).toHaveBeenCalledExactlyOnceWith(24);
  expect(listClassDrafts).toHaveBeenCalledTimes(2);
  expect(getClass).toHaveBeenCalledTimes(1);
  expect(client.getQueryData(classKeys.draft(24))).toBeUndefined();
  expect(client.getQueryState(classKeys.creationBan())?.isInvalidated).toBe(false);
  expect(localStorage.getItem('scvmrack-class-draft-unsaved-v1:24')).toBeNull();
  const next = { ...record, id: 25, draft: { ...draft, name: { en: 'Ink Keeper II', pl: '' } } };
  vi.mocked(createClassDraft).mockResolvedValue(next);
  vi.mocked(listClassDrafts).mockResolvedValue([next]);
  const name = page.getByRole('textbox', { name: 'Class name', exact: true });
  await userEvent.fill(name, 'Ink Keeper II');
  await expect.element(page.getByText(/^Draft saved ·/)).toBeVisible();
  await client.refetchQueries({ queryKey: classKeys.drafts(), exact: true });
  await userEvent.fill(page.getByRole('textbox', { name: 'Description', exact: true }), 'Still here');
  await expect.element(name).toHaveValue('Ink Keeper II');
  await expect.element(page.getByRole('button', { name: 'Resume' })).not.toBeInTheDocument();
});

it('does not redirect a different draft visit when the prior delete finishes', async () => {
  let finish!: () => void;
  vi.mocked(deleteClassDraft).mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }));
  vi.mocked(getClassDraft).mockImplementation(async id => ({
    id, classId: null, draft: { ...blankDraft(), name: { en: 'Draft ' + id, pl: '' } },
    revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z',
  }));
  const { router, client } = await openManagement('/gm/classes/draft/14');
  await userEvent.click(page.getByRole('button', { name: 'Discard', exact: true }));
  await userEvent.click(page.getByRole('alertdialog').getByRole('button', { name: 'Discard', exact: true }));
  await expect.poll(() => deleteClassDraft).toHaveBeenCalledExactlyOnceWith(14);
  await router.navigate({ to: '/gm/classes/draft/$draftId', params: { draftId: '15' } });
  await expect.element(page.getByRole('textbox', { name: 'Class name', exact: true })).toHaveValue('Draft 15');
  finish();
  await expect.poll(() => client.isMutating()).toBe(0);
  expect(router.state.location.pathname).toBe('/gm/classes/draft/15');
  expect(getClassDraft).toHaveBeenCalledTimes(2);
});

it('keeps the resumed editor and its undo history through a failed class refetch and recovery', async () => {
  const draft = { ...blankDraft(), name: { en: 'Ember', pl: '' } };
  const record = { id: 14, classId: 7, draft, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' };
  vi.mocked(getClassDraft).mockResolvedValue(record);
  vi.mocked(getClass).mockResolvedValue({ id: 7, version: 1, status: 'active', playingCount: 1, takenDownAt: null, takedownReason: null, draft });
  vi.mocked(updateClassDraft).mockImplementation(async input => ({ ...record, draft: input.draft, revision: input.revision + 1 }));
  const { client } = await openManagement('/gm/classes/draft/14');
  const name = page.getByRole('textbox', { name: 'Class name', exact: true });
  await userEvent.fill(name, 'Ember II');
  await expect.poll(() => updateClassDraft).toHaveBeenCalledTimes(1);
  vi.mocked(getClass).mockRejectedValueOnce(new Error('offline'));
  const detail = { queryKey: classKeys.one(7), exact: true };
  await client.refetchQueries(detail);
  await expect.element(page.getByText("Couldn't refresh the class. Your current edits are still open.")).toBeVisible();
  await expect.element(name).toHaveValue('Ember II');
  await client.refetchQueries(detail);
  await expect.element(page.getByText("Couldn't refresh the class. Your current edits are still open.")).not.toBeInTheDocument();
  await userEvent.click(page.getByRole('button', { name: /Undo/ }));
  await expect.element(name).toHaveValue('Ember');
  await expect.poll(() => updateClassDraft).toHaveBeenLastCalledWith(expect.objectContaining({ revision: 2, force: false }));
});

it.each(['refresh', 'close'])('clears history as soon as discard commits, then allows %s after refresh fails', async action => {
  const draft = { ...blankDraft(), name: { en: 'Ash', pl: '' } };
  const record = { id: 14, classId: null, draft, revision: 1, updatedAt: '2026-10-23T12:00:00Z', expiresAt: '2027-01-21T12:00:00Z' };
  vi.mocked(getClassDraft).mockResolvedValue(record);
  vi.mocked(updateClassDraft).mockResolvedValue({ ...record, revision: 2 });
  vi.mocked(deleteClassDraft).mockResolvedValue(undefined);
  const { router, client } = await openManagement('/gm/classes/draft/14');
  const name = page.getByRole('textbox', { name: 'Class name', exact: true });
  await userEvent.fill(name, 'Ash II');
  const input = name.element();
  vi.spyOn(client, 'invalidateQueries').mockRejectedValueOnce(new Error('offline'));
  await userEvent.click(page.getByRole('button', { name: 'Discard', exact: true }));
  const dialog = page.getByRole('alertdialog');
  await userEvent.click(dialog.getByRole('button', { name: 'Discard', exact: true }));
  const refresh = dialog.getByRole('button', { name: 'Refresh drafts' });
  await expect.element(refresh).toBeVisible();
  await expect.element(input).toHaveValue('');
  await userEvent.keyboard('{Control>}z{/Control}');
  await expect.element(input).toHaveValue('');
  if (action === 'refresh') {
    await userEvent.click(refresh);
  } else {
    await userEvent.click(dialog.getByRole('button', { name: 'Close', exact: true }));
  }
  await expect.poll(() => router.state.location.pathname).toBe('/gm/classes');
  expect(deleteClassDraft).toHaveBeenCalledExactlyOnceWith(14);
  expect(createClassDraft).not.toHaveBeenCalled();
});

it('never redirects away from My classes when the previous editor finishes saving', async () => {
  const draft = { ...blankDraft(), name: { en: 'Ink Keeper', pl: '' }, description: { en: 'A scribe.', pl: '' }, origins: [{ en: 'A library', pl: '' }] };
  const saved: SavedClass = { id: 7, version: 1, status: 'active', playingCount: 1, takenDownAt: null, takedownReason: null, draft };
  vi.mocked(getClass).mockResolvedValue(saved);
  let finish!: () => void;
  vi.mocked(saveClass).mockImplementationOnce(() => new Promise(resolve => {
    finish = () => resolve({ ...saved, id: 8, version: 2, savedRefs: {} });
  }));
  const { router, client } = await openManagement('/gm/classes/7');
  await userEvent.click(page.getByRole('button', { name: /Test roll & save/ }).first());
  await userEvent.click(page.getByRole('button', { name: 'Save class', exact: true }));
  await expect.poll(() => saveClass).toHaveBeenCalledTimes(1);
  await router.navigate({ to: '/gm/classes' });
  await expect.element(page.getByRole('heading', { name: 'My classes', exact: true })).toBeVisible();
  finish();
  await expect.poll(() => client.isMutating()).toBe(0);
  expect(client.getQueryData(classKeys.one(8))).toMatchObject({ id: 8, version: 2 });
  expect(router.state.location.pathname).toBe('/gm/classes');
});
