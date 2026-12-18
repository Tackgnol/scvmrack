import { act, renderHook } from '@testing-library/react';
import { expect, test } from 'vitest';
import { useSessionExpiredFlag } from '@/hooks/useSessionExpiredFlag';
import { SessionRouteProvider } from '@/router/SessionRouteProvider';
import { appHistory } from '@/router/history';

test('expiry follows SPA navigation and clears only the expired flag without a mounted router', async () => {
  await appHistory.replace('/obr.html?room=abc#sheet');
  const { result } = renderHook(() => useSessionExpiredFlag(), { wrapper: SessionRouteProvider });
  expect(result.current.isSessionExpired).toBe(false);

  await act(async () => {
    await appHistory.replace('/obr.html?room=abc&expired=true#sheet');
  });
  expect(result.current.isSessionExpired).toBe(true);

  await act(async () => {
    await result.current.clearSessionExpiredFlag();
  });
  expect(result.current.isSessionExpired).toBe(false);
  expect(appHistory.location.href).toBe('/obr.html?room=abc#sheet');
});
