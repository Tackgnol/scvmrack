import { render } from 'vitest-browser-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import BrowserTestProvider from '../BrowserTestProvider';
import { ClassPoolPanel } from '@/components/organisms/class-pool/ClassPoolPanel/ClassPoolPanel';
import { useKickPartyMember } from '@/hooks/usePartyRepository';
import { kickPartyMember } from '@/api/party';
import {
  getClassPool,
  setPoolClass,
  setPoolClassless,
  type ClassPoolView,
  type PoolClass,
} from '@/api/classPool';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, params, search, className }: {
    children: ReactNode;
    to: string;
    params?: Record<string, string>;
    search?: Record<string, string>;
    className?: string;
  }) => (
    <a
      className={className}
      href={(params ? to.replace('$classId', params.classId) : to) + (search ? `?${new URLSearchParams(search)}` : '')}
    >
      {children}
    </a>
  ),
}));
vi.mock('@/api/party', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/party')>()),
  kickPartyMember: vi.fn(),
}));
vi.mock('@/api/classPool', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/classPool')>()),
  getClassPool: vi.fn(),
  setPoolClass: vi.fn(),
  setPoolClassless: vi.fn(),
}));

const cls = (name: string, overrides: Partial<PoolClass> = {}): PoolClass => ({
  lineageId: `lin-${name}`,
  classId: 1,
  group: 'book',
  name,
  blurb: `${name} blurb`,
  languages: ['en', 'pl'],
  attribution: null,
  abilityCount: 7,
  randomAbilityCount: 1,
  classItemCount: 0,
  gettingBetterRule: 'book',
  version: 1,
  playingHere: 0,
  enabled: true,
  ...overrides,
});

const baseView = (): ClassPoolView => ({
  classlessEnabled: true,
  classes: [
    cls('Fanged Deserter', { playingHere: 2 }),
    cls('Esoteric Hermit', { enabled: false }),
    cls('Ossuary Knight', {
      group: 'zine',
      enabled: false,
      attribution: { kind: 'credit', work: 'Terrible Dungeons', author: 'Toby', url: null },
    }),
  ],
  removed: [],
});

function KickLastMember() {
  const kick = useKickPartyMember('p1');
  return <button onClick={() => kick.mutate('last-member')}>Kick</button>;
}

function renderPanel(actions?: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserTestProvider>
        {actions}
        <ClassPoolPanel partyId="p1" />
      </BrowserTestProvider>
    </QueryClientProvider>
  );
}

describe('ClassPoolPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getClassPool).mockResolvedValue(baseView());
  });

  it('shows the tally, Classless and the open Book group with its fraction', async () => {
    renderPanel();

    await expect
      .element(page.getByTestId('class-pool-tally'))
      .toHaveAttribute('aria-label', 'Pool summary: 1 class on, plus Classless');
    await expect.element(page.getByRole('switch', { name: 'Classless scvm in the pool' })).toBeChecked();
    await expect.element(page.getByRole('switch', { name: 'Fanged Deserter in the pool' })).toBeChecked();
    await expect.element(page.getByText('2 scvm play it here')).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: /Book Classes/ }))
      .toHaveAccessibleName(/1 of 2 on/);
    // Zine starts collapsed
    await expect.element(page.getByText('Ossuary Knight')).not.toBeInTheDocument();
  });

  it('clears the last player count after a successful kick without a reload or stream event', async () => {
    const before = baseView();
    before.classes[0].playingHere = 1;
    const after = baseView();
    after.classes[0].playingHere = 0;
    vi.mocked(getClassPool).mockResolvedValueOnce(before).mockResolvedValue(after);
    vi.mocked(kickPartyMember).mockResolvedValue(undefined);
    renderPanel(<KickLastMember />);

    const count = page.getByText('1 scvm plays it here');
    await expect.element(count).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Kick' }));
    await expect.poll(() => kickPartyMember).toHaveBeenCalledWith({ partyId: 'p1', characterId: 'last-member' });
    await expect.element(count).not.toBeInTheDocument();
    await expect.element(page.getByRole('switch', { name: 'Fanged Deserter in the pool' })).toBeChecked();
  });

  it('saves a switch at once and announces it', async () => {
    const after = baseView();
    after.classes[1].enabled = true;
    vi.mocked(setPoolClass).mockResolvedValue(after);
    renderPanel();

    const hermit = page.getByRole('switch', { name: 'Esoteric Hermit in the pool' });
    await userEvent.click(hermit);

    await expect.element(hermit).toBeChecked();
    await expect.poll(() => setPoolClass).toHaveBeenCalledWith({
      partyId: 'p1',
      lineageId: 'lin-Esoteric Hermit',
      enabled: true,
      locale: 'en',
    });
    await expect
      .element(page.getByRole('status').filter({ hasText: 'Saved' }))
      .toHaveTextContent('Esoteric Hermit added to the pool. Saved.');
  });

  it('rolls a switch back when the save fails', async () => {
    vi.mocked(setPoolClass).mockRejectedValue(new Error('nope'));
    renderPanel();

    const deserter = page.getByRole('switch', { name: 'Fanged Deserter in the pool' });
    await userEvent.click(deserter);

    await expect.element(page.getByText("That change didn't save. Try again.")).toBeVisible();
    await expect.element(deserter).toBeChecked();
  });

  it('opens the sections a filter shows', async () => {
    renderPanel();

    await userEvent.click(page.getByRole('button', { name: 'Zine & Rack' }));

    await expect.element(page.getByText('Ossuary Knight').first()).toBeVisible();
    await expect.element(page.getByText('from Terrible Dungeons by Toby').first()).toBeVisible();
    await expect.element(page.getByText('Fanged Deserter')).not.toBeInTheDocument();
  });

  it('a search opens the groups it matches, which still collapse', async () => {
    renderPanel();

    await page.getByRole('searchbox', { name: 'Search classes' }).fill('toby');
    await expect.element(page.getByText('Ossuary Knight').first()).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: /Zine Classes/ }));
    await expect.element(page.getByText('Ossuary Knight')).not.toBeInTheDocument();
  });

  it('links a public Custom Class to its report form', async () => {
    const withPublic = baseView();
    withPublic.classes.push(
      cls('Public Wretch', {
        classId: 77,
        group: 'public',
        attribution: { kind: 'owner', name: 'Ada', private: false },
      })
    );
    vi.mocked(getClassPool).mockResolvedValue(withPublic);
    renderPanel();

    await userEvent.click(page.getByRole('button', { name: /Other GMs' public classes/ }));
    await expect
      .element(page.getByRole('link', { name: 'Report a class' }))
      .toHaveAttribute('href', '/report?classId=77');
    await expect
      .element(page.getByRole('link', { name: 'Public Wretch' }))
      .toHaveAttribute('href', '/classes/77');
  });

  it('a class whose author is gone is not called taken down', async () => {
    const withRemoved = baseView();
    withRemoved.removed = [{ lineageId: 'lin-gone', name: 'Orphan', by: null, reason: 'unpublished' }];
    vi.mocked(getClassPool).mockResolvedValue(withRemoved);
    renderPanel();

    await expect
      .element(page.getByTestId('removed-class-notice'))
      .toHaveTextContent('“Orphan” has been removed by its author (made private by its author).');
  });

  it('reports a failed switch even after a later one saved', async () => {
    let failFirst!: (error: Error) => void;
    vi.mocked(setPoolClass)
      .mockImplementationOnce(() => new Promise((_resolve, reject) => (failFirst = reject)))
      .mockResolvedValueOnce(baseView());
    renderPanel();

    const deserter = page.getByRole('switch', { name: 'Fanged Deserter in the pool' });
    const hermit = page.getByRole('switch', { name: 'Esoteric Hermit in the pool' });
    await userEvent.click(deserter);
    await userEvent.click(hermit);
    await expect.element(hermit).toBeChecked();
    // switches save one at a time: the second waits for the first
    await expect.poll(() => setPoolClass).toHaveBeenCalledTimes(1);

    failFirst(new Error('nope'));

    await expect.poll(() => vi.mocked(setPoolClass).mock.calls.length).toBe(2);
    await expect.element(page.getByText('Esoteric Hermit added to the pool. Saved.')).toBeVisible();
    await expect.element(deserter).toBeChecked();
  });

  it('warns when the pool is empty', async () => {
    const empty = baseView();
    empty.classlessEnabled = false;
    empty.classes = empty.classes.map((c) => ({ ...c, enabled: false }));
    vi.mocked(getClassPool).mockResolvedValue(empty);
    renderPanel();

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Nobody can roll a scvm with an empty pool.');
  });

  it('refuses to switch off the last class while Classless is off', async () => {
    const last = baseView();
    last.classlessEnabled = false;
    vi.mocked(getClassPool).mockResolvedValue(last);
    renderPanel();

    const deserter = page.getByRole('switch', { name: 'Fanged Deserter in the pool' });
    await userEvent.click(deserter);

    await expect
      .element(page.getByRole('status').filter({ hasText: 'Keep at least one' }))
      .toBeVisible();
    expect(setPoolClass).not.toHaveBeenCalled();
    await expect.element(deserter).toBeChecked();
  });

  it('refuses to switch Classless off when no class is in the pool', async () => {
    const none = baseView();
    none.classes = none.classes.map((c) => ({ ...c, enabled: false }));
    vi.mocked(getClassPool).mockResolvedValue(none);
    renderPanel();

    await userEvent.click(page.getByRole('switch', { name: /Classless/ }));

    await expect
      .element(page.getByRole('status').filter({ hasText: 'Keep at least one' }))
      .toBeVisible();
    expect(setPoolClassless).not.toHaveBeenCalled();
  });

  it('dismissing a removed notice takes the class out of the pool', async () => {
    const withRemoved = baseView();
    withRemoved.removed = [
      { lineageId: 'lin-gone', name: "Grave Warden's Due", by: 'Morbid Marta', reason: 'archived' },
    ];
    vi.mocked(getClassPool).mockResolvedValue(withRemoved);
    vi.mocked(setPoolClass).mockResolvedValue(baseView());
    renderPanel();

    await expect
      .element(page.getByTestId('removed-class-notice'))
      .toHaveTextContent(
        "“Grave Warden's Due” has been removed by Morbid Marta (archived by its author)."
      );
    await userEvent.click(page.getByRole('button', { name: 'Got it' }));

    await expect.element(page.getByTestId('removed-class-notice')).not.toBeInTheDocument();
    await expect.poll(() => setPoolClass).toHaveBeenCalledWith(
      expect.objectContaining({ lineageId: 'lin-gone', enabled: false })
    );
  });

  it('switches Classless', async () => {
    vi.mocked(setPoolClassless).mockResolvedValue({ ...baseView(), classlessEnabled: false });
    renderPanel();

    const classless = page.getByRole('switch', { name: 'Classless scvm in the pool' });
    await userEvent.click(classless);

    await expect.element(classless).not.toBeChecked();
    await expect.poll(() => setPoolClassless).toHaveBeenCalledWith({ partyId: 'p1', enabled: false, locale: 'en' });
  });
});


it('only offers reporting for another author’s public class (RPG-374)', async () => {
  vi.mocked(getClassPool).mockResolvedValue({ ...baseView(), classes: [cls('My public class', { classId: 71, group: 'mine', attribution: { kind: 'owner', name: 'Author', private: false } }), cls('Other public class', { classId: 72, group: 'public', attribution: { kind: 'owner', name: 'Author', private: false } })] });
  await renderPanel();
  await userEvent.click(page.getByRole('button', { name: /Other GMs' public classes/ }));
  await expect.element(page.getByRole('link', { name: 'Report a class', exact: true })).toHaveAttribute('href', '/report?classId=72');
});
