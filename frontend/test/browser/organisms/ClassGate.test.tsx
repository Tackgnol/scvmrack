import type { ReactNode } from 'react';
import { onlineManager, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from 'vitest-browser-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import BrowserTestProvider from '../BrowserTestProvider';
import { ClassGate } from '@/components/organisms/character-create/ClassGate';
import { captureQueryCacheError } from '@/monitoring';
import { fetchClasses } from '@/api/draft';

const sentryMocks = vi.hoisted(() => ({
  captureException: vi.fn(),
}));

vi.mock('@/api/draft', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/draft')>()),
  fetchClasses: vi.fn(),
}));

vi.mock('@sentry/react', () => sentryMocks);

const classes = {
  classes: [
    { id: 1, name: 'Esoteric Hermit', description: 'A lonely mystic.' },
    { id: 2, name: 'Fanged Deserter', description: 'Bites first.' },
  ],
  classlessEnabled: true,
};

function renderWithQuery(ui: ReactNode, queryClient = new QueryClient()) {
  return render(
    <BrowserTestProvider>
      <QueryClientProvider client={queryClient}>
        {ui}
      </QueryClientProvider>
    </BrowserTestProvider>,
  );
}

describe('ClassGate', () => {
  const onPick = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchClasses).mockResolvedValue(classes);
  });

  it("lists the classes of a party's pool when given its invite", async () => {
    renderWithQuery(
      <ClassGate onPick={onPick} busy={false} scope={{ kind: 'party-invite', inviteToken: 'tok-1' }} />,
    );

    await expect.element(page.getByText('Esoteric Hermit')).toBeVisible();
    expect(fetchClasses).toHaveBeenCalledWith('en', expect.anything(), { kind: 'party-invite', inviteToken: 'tok-1' });
  });

  it('renders a card per class plus Classless and Random', async () => {
    renderWithQuery(<ClassGate onPick={onPick} busy={false} />);

    await expect.element(page.getByText('Esoteric Hermit')).toBeVisible();
    await expect.element(page.getByText('Fanged Deserter')).toBeVisible();
    await expect.element(page.getByTestId('class-gate-classless')).toBeVisible();
    await expect.element(page.getByTestId('class-gate-random')).toBeVisible();
    await expect.element(page.getByTestId('class-gate-random-mark')).toBeVisible();
  });

  it('leaves Classless out when the pool switches it off (RPG-321)', async () => {
    vi.mocked(fetchClasses).mockResolvedValue({ ...classes, classlessEnabled: false });
    renderWithQuery(
      <ClassGate onPick={onPick} busy={false} scope={{ kind: 'party-invite', inviteToken: 'tok-1' }} />,
    );

    await expect.element(page.getByTestId('class-gate-random')).toBeVisible();
    await expect.element(page.getByTestId('class-gate-classless')).not.toBeInTheDocument();
    await expect.element(page.getByText('Pick a class or let the dice decide.')).toBeVisible();
  });

  it('dispatches the right choice per card', async () => {
    renderWithQuery(<ClassGate onPick={onPick} busy={false} />);

    await userEvent.click(page.getByText('Fanged Deserter'));
    expect(onPick).toHaveBeenCalledWith({ classId: 2 });

    await userEvent.click(page.getByTestId('class-gate-classless'));
    expect(onPick).toHaveBeenCalledWith({ classless: true });

    await userEvent.click(page.getByTestId('class-gate-random'));
    expect(onPick).toHaveBeenCalledWith({});
  });

  it('disables cards while busy', async () => {
    renderWithQuery(<ClassGate onPick={onPick} busy={true} />);

    await expect.element(page.getByTestId('class-gate-random')).toBeDisabled();
  });

  it('shows an offline warning and loads classes automatically on reconnect', async () => {
    const wasOnline = onlineManager.isOnline();
    onlineManager.setOnline(false);
    try {
      renderWithQuery(<ClassGate onPick={onPick} busy={false} />);

      await expect.element(page.getByRole('alert')).toHaveTextContent(/offline/i);
      await expect.element(page.getByRole('progressbar')).not.toBeInTheDocument();
      await expect.element(page.getByRole('button', { name: /retry/i })).not.toBeInTheDocument();
      expect(fetchClasses).not.toHaveBeenCalled();

      onlineManager.setOnline(true);

      await expect.element(page.getByText('Esoteric Hermit')).toBeVisible();
      await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
      expect(fetchClasses).toHaveBeenCalledTimes(1);
      expect(sentryMocks.captureException).not.toHaveBeenCalled();
    } finally {
      onlineManager.setOnline(wasOnline);
    }
  });

  it('reports a failed class load and recovers when retry succeeds', async () => {
    vi.mocked(fetchClasses)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(classes);

    renderWithQuery(<ClassGate onPick={onPick} busy={false} />);

    await expect.element(page.getByText(/failed to load classes/i)).toBeVisible();
    expect(sentryMocks.captureException).toHaveBeenCalledWith(
      expect.any(TypeError),
      expect.objectContaining({
        tags: {
          source: 'class_gate',
          operation: 'load_classes',
        },
      }),
    );

    await userEvent.click(page.getByRole('button', { name: /retry/i }));

    await expect.element(page.getByText('Esoteric Hermit')).toBeVisible();
    expect(fetchClasses).toHaveBeenCalledTimes(2);
  });

  it('aborts and surfaces retry when a slow class catalog response exceeds the timeout', async () => {
    let firstSignal: AbortSignal | undefined;
    vi.mocked(fetchClasses)
      .mockImplementationOnce((_locale, signal) => {
        firstSignal = signal;
        return new Promise((_resolve, reject) => {
          signal?.addEventListener(
            'abort',
            () => {
              reject(new DOMException('The operation was aborted.', 'AbortError'));
            },
            { once: true },
          );
        });
      })
      .mockResolvedValueOnce(classes);

    const queryClient = new QueryClient({
      queryCache: new QueryCache({ onError: captureQueryCacheError }),
    });
    renderWithQuery(<ClassGate onPick={onPick} busy={false} loadTimeoutMs={40} />, queryClient);

    await expect.element(page.getByText(/failed to load classes/i)).toBeVisible();
    expect(firstSignal?.aborted).toBe(true);
    expect(sentryMocks.captureException).toHaveBeenCalledTimes(1);
    expect(sentryMocks.captureException).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Class catalog request timed out' }),
      expect.objectContaining({
        tags: {
          source: 'class_gate',
          operation: 'load_classes',
        },
        extra: expect.objectContaining({
          timedOut: true,
        }),
      }),
    );

    await userEvent.click(page.getByRole('button', { name: /retry/i }));

    await expect.element(page.getByText('Esoteric Hermit')).toBeVisible();
    expect(fetchClasses).toHaveBeenCalledTimes(2);
  });

  it('hides seeded stale pool choices until a delayed refresh succeeds', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['characters', 'classes', 'en', 'party-invite', 'tok-1'], classes);

    let resolveRefresh!: (value: typeof classes) => void;
    vi.mocked(fetchClasses).mockImplementationOnce(
      () => new Promise((resolve) => {
        resolveRefresh = resolve;
      }),
    );

    renderWithQuery(
      <ClassGate onPick={onPick} busy={false} scope={{ kind: 'party-invite', inviteToken: 'tok-1' }} />,
      queryClient,
    );

    await expect.element(page.getByRole('progressbar')).toBeVisible();
    await expect.element(page.getByText('Esoteric Hermit')).not.toBeInTheDocument();
    await expect.element(page.getByText('Fanged Deserter')).not.toBeInTheDocument();

    resolveRefresh({
      classes: [{ id: 2, name: 'Fanged Deserter', description: 'Bites first.' }],
      classlessEnabled: true,
    });

    await expect.element(page.getByText('Fanged Deserter')).toBeVisible();
    await expect.element(page.getByText('Esoteric Hermit')).not.toBeInTheDocument();
  });

  it('keeps seeded stale pool choices hidden when the refresh fails and recovers on retry', async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(['characters', 'classes', 'en', 'party-invite', 'tok-1'], classes);

    const updatedPool = {
      classes: [{ id: 2, name: 'Fanged Deserter', description: 'Bites first.' }],
      classlessEnabled: true,
    };
    vi.mocked(fetchClasses)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(updatedPool);

    renderWithQuery(
      <ClassGate onPick={onPick} busy={false} scope={{ kind: 'party-invite', inviteToken: 'tok-1' }} />,
      queryClient,
    );

    await expect.element(page.getByText(/failed to load classes/i)).toBeVisible();
    await expect.element(page.getByText('Esoteric Hermit')).not.toBeInTheDocument();
    await expect.element(page.getByText('Fanged Deserter')).not.toBeInTheDocument();

    await userEvent.click(page.getByRole('button', { name: /retry/i }));

    await expect.element(page.getByText('Fanged Deserter')).toBeVisible();
    await expect.element(page.getByText('Esoteric Hermit')).not.toBeInTheDocument();
    expect(fetchClasses).toHaveBeenCalledTimes(2);
  });
});
