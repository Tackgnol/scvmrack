import { render } from 'vitest-browser-react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import BrowserTestProvider from '../BrowserTestProvider';
import { ClassGate } from '@/components/organisms/character-create/ClassGate';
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

describe('ClassGate', () => {
  const onPick = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchClasses).mockResolvedValue(classes);
  });

  it("lists the classes of a party's pool when given its invite", async () => {
    render(
      <BrowserTestProvider>
        <ClassGate onPick={onPick} busy={false} scope={{ kind: 'party-invite', inviteToken: 'tok-1' }} />
      </BrowserTestProvider>
    );

    await expect.element(page.getByText('Esoteric Hermit')).toBeVisible();
    expect(fetchClasses).toHaveBeenCalledWith('en', expect.anything(), { kind: 'party-invite', inviteToken: 'tok-1' });
  });

  it('renders a card per class plus Classless and Random', async () => {
    render(
      <BrowserTestProvider>
        <ClassGate onPick={onPick} busy={false} />
      </BrowserTestProvider>
    );

    await expect.element(page.getByText('Esoteric Hermit')).toBeVisible();
    await expect.element(page.getByText('Fanged Deserter')).toBeVisible();
    await expect.element(page.getByTestId('class-gate-classless')).toBeVisible();
    await expect.element(page.getByTestId('class-gate-random')).toBeVisible();
    await expect.element(page.getByTestId('class-gate-random-mark')).toBeVisible();
  });

  it('leaves Classless out when the pool switches it off (RPG-321)', async () => {
    vi.mocked(fetchClasses).mockResolvedValue({ ...classes, classlessEnabled: false });
    render(
      <BrowserTestProvider>
        <ClassGate onPick={onPick} busy={false} scope={{ kind: 'party-invite', inviteToken: 'tok-1' }} />
      </BrowserTestProvider>
    );

    await expect.element(page.getByTestId('class-gate-random')).toBeVisible();
    await expect.element(page.getByTestId('class-gate-classless')).not.toBeInTheDocument();
    await expect.element(page.getByText('Pick a class or let the dice decide.')).toBeVisible();
  });

  it('dispatches the right choice per card', async () => {
    render(
      <BrowserTestProvider>
        <ClassGate onPick={onPick} busy={false} />
      </BrowserTestProvider>
    );

    await userEvent.click(page.getByText('Fanged Deserter'));
    expect(onPick).toHaveBeenCalledWith({ classId: 2 });

    await userEvent.click(page.getByTestId('class-gate-classless'));
    expect(onPick).toHaveBeenCalledWith({ classless: true });

    await userEvent.click(page.getByTestId('class-gate-random'));
    expect(onPick).toHaveBeenCalledWith({});
  });

  it('disables cards while busy', async () => {
    render(
      <BrowserTestProvider>
        <ClassGate onPick={onPick} busy={true} />
      </BrowserTestProvider>
    );

    await expect.element(page.getByTestId('class-gate-random')).toBeDisabled();
  });

  it('reports a failed class load and recovers when retry succeeds', async () => {
    vi.mocked(fetchClasses)
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(classes);

    render(
      <BrowserTestProvider>
        <ClassGate onPick={onPick} busy={false} />
      </BrowserTestProvider>
    );

    await expect.element(page.getByText(/failed to load classes/i)).toBeVisible();
    expect(sentryMocks.captureException).toHaveBeenCalledWith(
      expect.any(TypeError),
      expect.objectContaining({
        tags: {
          source: 'class_gate',
          operation: 'load_classes',
        },
      })
    );

    await userEvent.click(page.getByRole('button', { name: /retry/i }));

    await expect.element(page.getByText('Esoteric Hermit')).toBeVisible();
    expect(fetchClasses).toHaveBeenCalledTimes(2);
  });
});
