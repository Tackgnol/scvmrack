import { loginUrl, profileUrl } from '@/auth';
import { trackEvent } from '@/analytics/googleAnalytics';

export function useAccountLink(isAuthenticated: boolean, returnTo?: string) {
  const href = isAuthenticated ? profileUrl() : loginUrl(returnTo);
  const onClick = () => {
    if (!isAuthenticated) {
      trackEvent('sign_in', { method: 'logto' });
    }
  };

  return { href, onClick };
}
