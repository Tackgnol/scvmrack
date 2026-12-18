import { useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { SessionNavigationProvider, type SessionNavigation } from '@/hooks/useSessionNavigation';
import { appHistory } from './history';
import {
    buildHomeCallbackUrl,
    clearCurrentSearchParam,
    getCurrentCharacterIdParam,
    hasCurrentSearchParam,
    LOGGED_OUT_QUERY_PARAM,
    navigateToLoggedOut,
    SESSION_EXPIRED_QUERY_PARAM,
    setCurrentCharacterIdParam,
} from './navigation';

const subscribe = (notify: () => void) => appHistory.subscribe(() => notify());
const getLocation = () => appHistory.location;

const outcomes = {
    onSignedOut: () => navigateToLoggedOut(),
    clearSessionExpiredFlag: () => clearCurrentSearchParam(SESSION_EXPIRED_QUERY_PARAM),
    onCreated: (id: string) => {
        // Flush the sheet URL before confirmation closes, without a second editor selection.
        void appHistory.push(`/character/${id}`);
        appHistory.flush();
    },
    onListCreated: (id: string) => {
        void appHistory.push(buildHomeCallbackUrl(id));
    },
    characterUrl: (id: string | null) => buildHomeCallbackUrl(id),
    getSelectedId: () => getCurrentCharacterIdParam(),
    subscribeToSelection: (notify) => subscribe(() => notify(getCurrentCharacterIdParam())),
    onSelect: (id, options) => setCurrentCharacterIdParam(id, options),
} satisfies Partial<SessionNavigation>;

// This provider sits above both routers. TanStack history sees /join -> /character/new
// before window.location does, so guest bootstrap sees the new path immediately.
export function SessionRouteProvider({ children }: { children: ReactNode }) {
    const { pathname } = useSyncExternalStore(subscribe, getLocation);
    const isJustLoggedOut = hasCurrentSearchParam(LOGGED_OUT_QUERY_PARAM);
    const isSessionExpired = hasCurrentSearchParam(SESSION_EXPIRED_QUERY_PARAM);
    const value = useMemo(() => ({
        ...outcomes,
        pathname,
        isInviteRoute: pathname.startsWith('/join/'),
        isJustLoggedOut,
        isSessionExpired,
    }), [pathname, isJustLoggedOut, isSessionExpired]);

    return <SessionNavigationProvider value={value}>{children}</SessionNavigationProvider>;
}
