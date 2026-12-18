import { loginUrl } from '@/auth';
import { useSessionExpiredFlag } from '@/hooks/useSessionExpiredFlag';
import { getLastAuthKind } from '@/preferences/lastAuthKind';

export function useSessionRecovery(getReturnPath: () => string | undefined) {
    const { isSessionExpired, clearSessionExpiredFlag } = useSessionExpiredFlag();
    const lastAuthKind = getLastAuthKind();
    const wasAccount = lastAuthKind === 'account';

    const signInHref = () => loginUrl(getReturnPath());
    return { isSessionExpired, clearSessionExpiredFlag, lastAuthKind, wasAccount, signInHref };
}
