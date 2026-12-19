import { createContext, use } from 'react';

/** Route inputs and outcomes shared by the web and standalone Owlbear roots. */
export interface SessionNavigation {
    pathname: string;
    isInviteRoute: boolean;
    isSessionExpired: boolean;
    isJustLoggedOut: boolean;
    onSignedOut: () => Promise<void>;
    clearSessionExpiredFlag: () => Promise<void>;
    onCreated: (id: string) => void;
    onListCreated: (id: string) => void;
    characterUrl: (id: string | null) => string;
    getSelectedId: () => string | null;
    subscribeToSelection: (notify: (id: string | null) => void) => () => void;
    onSelect: (id: string | null, options?: { ignoreBlocker?: boolean }) => Promise<void>;
}

export const SessionNavigationProvider = createContext<SessionNavigation | null>(null);

export function useSessionNavigation() {
    const navigation = use(SessionNavigationProvider);
    if (!navigation) {
        throw new Error('Session navigation requires a SessionRouteProvider');
    }
    return navigation;
}
