import { render } from 'vitest-browser-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import BrowserTestProvider from '../BrowserTestProvider';
import { LandingPage } from '@/pages/LandingPage';
import { buildHomeCallbackUrl } from '@/router/navigation';
import type { AnchorHTMLAttributes, ReactNode } from 'react';

type MockLinkProps = {
  children: ReactNode;
  to: string;
} & AnchorHTMLAttributes<HTMLAnchorElement>;

const mockFetch = vi.fn();
const mockAuth = vi.hoisted(() => ({
  current: { user: { id: 'visitor' } as { id: string } | null },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => mockAuth.current,
}));

vi.mock('@/seo/Seo', () => ({
  Seo: () => null,
}));

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, ...props }: MockLinkProps) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/router/navigation', () => ({
  buildHomeCallbackUrl: vi.fn((characterId: string | null) =>
    characterId ? `/character/${characterId}` : '/character/new'
  ),
}));

describe('LandingPage', () => {
  const renderLanding = () =>
    render(
      <BrowserTestProvider>
        <LandingPage />
      </BrowserTestProvider>
    );

  beforeEach(() => {
    vi.clearAllMocks();
    window.sessionStorage.clear();
    mockAuth.current = { user: { id: 'visitor' } };
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValue({ ok: true, json: async () => [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('links the Open sheet CTA to the new-character bootstrap route when none exists', async () => {
    await renderLanding();

    await expect
      .element(page.getByRole('link', { name: /open sheet/i }))
      .toHaveAttribute('href', '/character/new');
    expect(buildHomeCallbackUrl).toHaveBeenCalledWith(null);
  });

  it('links the Open sheet CTA to an existing character when one is found', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => [{ id: 'existing-char' }],
    });

    await renderLanding();

    await expect
      .element(page.getByRole('link', { name: /open sheet/i }))
      .toHaveAttribute('href', '/character/existing-char');
    expect(buildHomeCallbackUrl).toHaveBeenCalledWith('existing-char');
  });

  it('keeps the Open sheet CTA on the bootstrap route when the list check fails', async () => {
    mockFetch.mockRejectedValueOnce(new Error('network down'));

    await renderLanding();

    await expect
      .element(page.getByRole('link', { name: /open sheet/i }))
      .toHaveAttribute('href', '/character/new');
    expect(buildHomeCallbackUrl).toHaveBeenCalledWith(null);
  });

  it('skips the list check until the visitor has a session', async () => {
    mockAuth.current = { user: null };

    await renderLanding();

    await expect
      .element(page.getByRole('link', { name: /open sheet/i }))
      .toHaveAttribute('href', '/character/new');
    expect(
      mockFetch.mock.calls.some(([url]) => String(url).includes('/api/characters'))
    ).toBe(false);
  });

  it('drops the previous account’s sheet link when the session changes', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, json: async () => [{ id: 'previous' }] });
    const view = await renderLanding();
    const link = page.getByRole('link', { name: /open sheet/i });
    await expect.element(link).toHaveAttribute('href', '/character/previous');

    mockAuth.current = { user: null };
    await view.rerender(<BrowserTestProvider><LandingPage /></BrowserTestProvider>);
    await expect.element(link).toHaveAttribute('href', '/character/new');
  });

  it('does not pre-generate a character from the landing page', async () => {
    await renderLanding();

    await expect.element(page.getByRole('link', { name: /open sheet/i })).toBeVisible();
    // The landing only performs the read-side list check; creation remains on
    // /character/new after the storage notice is acknowledged.
    expect(
      mockFetch.mock.calls.some(([url]) =>
        String(url).includes('/api/characters/new')
      )
    ).toBe(false);
  });

  it('links the production credit to the author site', async () => {
    await renderLanding();

    await expect
      .element(page.getByRole('link', { name: /adam kościelniak/i }))
      .toHaveAttribute('href', 'https://adamkoscielniak.me');
  });

  it('links the production credit to the rpgtools suite', async () => {
    await renderLanding();

    await expect
      .element(page.getByRole('link', { name: /rpgtools\.co/i }))
      .toHaveAttribute('href', 'https://rpgtools.co');
  });
});
