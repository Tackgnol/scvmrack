import { render } from 'vitest-browser-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import BrowserTestProvider from '../BrowserTestProvider';
import { GmOverviewPage } from '@/pages/GmOverviewPage';
import { useAuth } from '@/hooks/useAuth';
import { useCreateParty, usePartyList } from '@/hooks/usePartyRepository';
import { appHistory } from '@/router/history';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import i18n, { loadLanguage } from '@/i18n';

type MockLinkProps = { children: ReactNode; to: string } & AnchorHTMLAttributes<HTMLAnchorElement>;

vi.mock('@/seo/Seo', () => ({ Seo: () => null }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: MockLinkProps) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('@/router/history', () => ({
  appHistory: { push: vi.fn().mockResolvedValue({ type: 'PUSHED' }), flush: vi.fn() },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: vi.fn() }));
vi.mock('@/hooks/usePartyRepository', () => ({
  usePartyList: vi.fn(),
  useCreateParty: vi.fn(),
}));

const mockedUseAuth = vi.mocked(useAuth);
const mockedUsePartyList = vi.mocked(usePartyList);
const mockedUseCreateParty = vi.mocked(useCreateParty);

function authed() {
  mockedUseAuth.mockReturnValue({ isAuthenticated: true, isGuest: false, isLoading: false } as never);
}
function partyList(over: Partial<ReturnType<typeof usePartyList>> = {}) {
  mockedUsePartyList.mockReturnValue({
    data: [],
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    ...over,
  } as never);
}
function createParty(mutateAsync = vi.fn()) {
  mockedUseCreateParty.mockReturnValue({ mutateAsync, isPending: false } as never);
  return mutateAsync;
}

const renderPage = () =>
  render(
    <BrowserTestProvider>
      <GmOverviewPage />
    </BrowserTestProvider>
  );

describe('GmOverviewPage', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await i18n.changeLanguage('en');
    authed();
    partyList();
    createParty();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('shows a locked GM overview that returns from Logto to this tab', async () => {
    vi.stubEnv('VITE_BACKEND_URL', 'https://api.example.test');
    mockedUseAuth.mockReturnValue({ isAuthenticated: false, isGuest: false, isLoading: false } as never);
    await renderPage();

    await expect.element(page.getByTestId('gm-overview')).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Party control' })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'This is the GM screen. Sign up to run it.' })).toBeVisible();
    await expect.element(page.getByText('Choose the classes they roll from, or forge your own.')).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Owlbear Rodeo' })).toBeVisible();
    await expect.element(page.getByRole('heading', { name: 'Custom Classes' })).toBeVisible();
    const preview = page.getByTestId('gm-locked-preview');
    await expect.element(preview).toBeVisible();
    await expect.element(preview).toHaveAttribute('aria-hidden', 'true');
    expect((preview.element() as HTMLElement | null)?.inert).toBe(true);
    expect(preview.element()?.querySelector('form')).not.toBeNull();
    const loginHref = 'https://api.example.test/api/auth/oauth2/login/logto?returnTo=%2Fgm';
    await expect
      .element(page.getByRole('link', { name: 'Sign up' }))
      .toHaveAttribute('href', loginHref);
    await expect
      .element(page.getByRole('link', { name: 'Log in' }))
      .toHaveAttribute('href', loginHref);
  });

  it('tells guests that their scvm comes with them', async () => {
    mockedUseAuth.mockReturnValue({ isAuthenticated: false, isGuest: true, isLoading: false } as never);
    await renderPage();

    await expect.element(page.getByText(
      'Your guest scvm comes with you when you sign up.'
    )).toBeVisible();
  });

  it('puts the sign-up slab before the locked preview on a phone', async () => {
    await page.viewport(375, 812);
    mockedUseAuth.mockReturnValue({ isAuthenticated: false, isGuest: false, isLoading: false } as never);
    await renderPage();

    const slab = page.getByRole('region', { name: 'This is the GM screen. Sign up to run it.' });
    const preview = page.getByTestId('gm-locked-preview');
    await expect.element(slab).toBeVisible();
    await expect.element(preview).toBeVisible();
    expect(slab.element()!.getBoundingClientRect().bottom).toBeLessThan(preview.element()!.getBoundingClientRect().top);
    expect(getComputedStyle(document.querySelector('.gm-locked-overview__pin')!).display).toBe('none');
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    await page.viewport(1280, 720);
  });

  it('explains the locked GM screen in Polish', async () => {
    await loadLanguage('pl');
    await i18n.changeLanguage('pl');
    mockedUseAuth.mockReturnValue({ isAuthenticated: false, isGuest: false, isLoading: false } as never);
    await renderPage();

    await expect.element(page.getByRole('heading', { name: 'To ekran MG. Zarejestruj się, by nim dowodzić.' })).toBeVisible();
    await expect.element(page.getByText('Wybierz klasy, którymi mogą grać, albo stwórz własną.')).toBeVisible();
    await expect.element(page.getByRole('link', { name: 'Zarejestruj się' })).toBeVisible();
  });

  it('shows the empty state with no parties', async () => {
    await renderPage();
    await expect.element(page.getByTestId('gm-empty')).toBeVisible();
  });

  it('renders legible black text inside the yellow party-name input', async () => {
    await renderPage();

    const input = page.getByRole('textbox', { name: /party name/i });
    await expect.element(input).toBeVisible();

    expect(getComputedStyle(input.element()!).color).toBe('rgb(10, 10, 10)');
  });

  it('keeps the party-name input aligned with the create button when validation appears', async () => {
    await renderPage();

    const input = page.getByRole('textbox', { name: /party name/i });
    const button = page.getByRole('button', { name: /create party/i });
    await expect.element(input).toBeVisible();
    await expect.element(button).toBeVisible();
    expect(document.body.textContent).not.toContain('0/100');

    const getControlTops = () => {
      const inputFrame = input.element()!.closest('.MuiInputBase-root');
      if (!inputFrame) {
        throw new Error('Expected the party-name input frame to render');
      }

      return {
        input: Math.round(inputFrame.getBoundingClientRect().top),
        button: Math.round(button.element()!.getBoundingClientRect().top),
      };
    };

    const initial = getControlTops();
    expect(Math.abs(initial.input - initial.button)).toBeLessThanOrEqual(2);

    await userEvent.fill(input, 'x'.repeat(101));
    await expect.element(page.getByText('Keep it to 100 characters or fewer.')).toBeVisible();

    const invalid = getControlTops();
    expect(Math.abs(invalid.input - invalid.button)).toBeLessThanOrEqual(2);
    expect(Math.abs(invalid.input - initial.input)).toBeLessThanOrEqual(2);
  });

  it('renders owned parties with member counts', async () => {
    partyList({
      data: [
        { id: 'p1', name: 'The Doomed', inviteToken: 't', invitePath: '/join/t', memberCount: 2, maxMembers: 10 },
      ],
    } as never);
    await renderPage();
    await expect.element(page.getByText('The Doomed')).toBeVisible();
  });

  it('renders the party controls in Polish', async () => {
    await loadLanguage('pl');
    await i18n.changeLanguage('pl');
    partyList({
      data: [
        { id: 'p1', name: 'Pest control', inviteToken: 't', invitePath: '/join/t', memberCount: 3, maxMembers: 10 },
      ],
    } as never);

    await renderPage();

    await expect.element(page.getByRole('heading', { name: /kontrola kompanii/i })).toBeVisible();
    await expect.element(page.getByRole('textbox', { name: /nazwa kompanii/i })).toBeVisible();
    await expect.element(page.getByRole('button', { name: /utwórz kompanię/i })).toBeVisible();
    await expect.element(page.getByText('3/10 scvmów')).toBeVisible();
    await expect.element(page.getByText('Zarządzaj')).toBeVisible();
  });

  it('shows the party-name length validation in Polish', async () => {
    await loadLanguage('pl');
    await i18n.changeLanguage('pl');
    const mutateAsync = vi.fn().mockResolvedValue({ id: 'new-party' });
    createParty(mutateAsync);
    await renderPage();

    await userEvent.fill(page.getByRole('textbox', { name: /nazwa kompanii/i }), 'x'.repeat(101));

    await expect.element(page.getByText('Maksymalnie 100 znaków.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: /utwórz kompanię/i })).toBeDisabled();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('creates a party and navigates to it', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({ id: 'new-party' });
    createParty(mutateAsync);
    await renderPage();

    await userEvent.fill(page.getByRole('textbox'), 'Sarkash Six');
    await userEvent.click(page.getByRole('button', { name: /create party/i }));

    await vi.waitFor(() => expect(mutateAsync).toHaveBeenCalledWith('Sarkash Six'));
    await vi.waitFor(() =>
      expect(vi.mocked(appHistory.push)).toHaveBeenCalledWith('/party/new-party')
    );
  });

  it('blocks party creation when the name is over 100 characters', async () => {
    const mutateAsync = vi.fn().mockResolvedValue({ id: 'new-party' });
    createParty(mutateAsync);
    await renderPage();

    await userEvent.fill(page.getByRole('textbox'), 'x'.repeat(101));

    await expect.element(page.getByText('Keep it to 100 characters or fewer.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: /create party/i })).toBeDisabled();
    expect(mutateAsync).not.toHaveBeenCalled();
  });

  it('surfaces a party-list load error with retry', async () => {
    partyList({ error: new Error('boom') } as never);
    await renderPage();
    await expect.element(page.getByTestId('gm-error')).toBeVisible();
  });
});
