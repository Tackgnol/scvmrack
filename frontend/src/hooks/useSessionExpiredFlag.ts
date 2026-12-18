import { useSessionNavigation } from '@/hooks/useSessionNavigation';

export function useSessionExpiredFlag() {
    const { isSessionExpired, clearSessionExpiredFlag } = useSessionNavigation();
    return { isSessionExpired, clearSessionExpiredFlag };
}
