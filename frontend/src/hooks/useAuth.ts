import { authKeys } from "@/api";
import {
  fetchSession,
  bootstrapAnonymousSession,
  signOut as signOutRequest,
  type AuthSession,
  type AuthSessionUser,
} from "@/auth";
import { trackEvent } from "@/analytics/googleAnalytics";
import { useSessionNavigation } from "@/hooks/useSessionNavigation";
import { clearLastAuthKind, setLastAuthKind } from "@/preferences/lastAuthKind";
import { synchronizeOwnershipScope } from "@/auth/ownershipScope";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

// ============================================
// Types
// ============================================
export interface AuthUser {
  id: string;
  name?: string | null;
  email?: string | null;
  emailVerified?: boolean;
  isAnonymous?: boolean | null;
}

type UseAuthOptions = {
  bootstrapAnonymous?: boolean;
  fetchSession?: boolean;
};

// ============================================
// Auth Hook
// ============================================
export function useAuth(options: UseAuthOptions = {}) {
  const {
    bootstrapAnonymous = false,
    fetchSession: fetchSessionEnabled = true,
  } = options;
  const queryClient = useQueryClient();
  const { isInviteRoute, isSessionExpired, onSignedOut } = useSessionNavigation();
  const shouldBootstrapAnonymous = bootstrapAnonymous && !isInviteRoute;

  // Session query - validates cookie on load
  const sessionQuery = useQuery({
    queryKey: authKeys.session(),
    queryFn: fetchSession,
    enabled: fetchSessionEnabled,
    staleTime: 1000 * 60 * 5,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const sessionData = sessionQuery.data as AuthSession | null | undefined;
  const sessionUser = sessionData?.user as
    | (AuthSessionUser & AuthUser)
    | undefined;
  const effectiveSessionUser = isSessionExpired ? undefined : sessionUser;
  const isAnonymousUser = Boolean(sessionUser?.isAnonymous);

  const scopeUserId = sessionQuery.isSuccess
    ? (sessionUser?.id ?? null)
    : undefined;
  useEffect(() => {
    synchronizeOwnershipScope(queryClient, scopeUserId);
  }, [queryClient, scopeUserId]);

  // Record the kind of the live session so the session-expired recovery can
  // tell a real account (prompt to sign in) apart from a guest (silently
  // re-bootstrap) after the session — and thus this signal — is gone.
  useEffect(() => {
    if (sessionUser?.id) {
      setLastAuthKind(isAnonymousUser ? "anonymous" : "account");
    }
  }, [sessionUser?.id, isAnonymousUser]);

  // We know we must mint an anonymous session: bootstrap is allowed, the
  // session query has settled, and it found no user. This is the `enabled`
  // condition for the bootstrap query, lifted out so the loading state can
  // also depend on it (see `isLoading` below).
  const anonymousBootstrapEnabled =
    shouldBootstrapAnonymous &&
    !isSessionExpired &&
    fetchSessionEnabled &&
    !sessionQuery.isLoading &&
    !sessionQuery.isError &&
    !sessionUser;

  const anonymousBootstrapQuery = useQuery({
    queryKey: ["auth", "anonymous-bootstrap"],
    enabled: anonymousBootstrapEnabled,
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const createdSession = await bootstrapAnonymousSession();
      queryClient.setQueryData(authKeys.session(), createdSession);
      return createdSession;
    },
  });

  // Treat the window from "we know we must bootstrap" until the sign-in
  // request resolves as loading — not just while it is in flight. On SPA
  // navigation the session query is often already cached as null (not
  // loading), so there is a render where neither query reports loading but no
  // anonymous cookie exists yet. Without this, first-run flows (guest
  // auto-create, party-join redemption) fire against a not-yet-minted session,
  // race the bootstrap, and stall on an endless spinner. Loading ends when
  // the session cache receives its user or bootstrap reports an error.
  const isBootstrappingAnonymous =
    anonymousBootstrapEnabled && !anonymousBootstrapQuery.isError;

  // Sign out
  const signOut = useMutation({
    mutationFn: async () => {
      await signOutRequest();
    },
    onSuccess: () => {
      trackEvent("sign_out");
      clearLastAuthKind();
      queryClient.setQueryData(authKeys.session(), null);
      void onSignedOut();
    },
  });

  return {
    user: (isSessionExpired ? null : sessionUser) as AuthUser | null,
    session: isSessionExpired ? null : sessionData,
    isAuthenticated: Boolean(effectiveSessionUser) && !isAnonymousUser,
    isGuest: !isSessionExpired && isAnonymousUser,
    isSessionless: !isSessionExpired && sessionQuery.isSuccess && !sessionUser,
    error:
      sessionQuery.error ??
      (anonymousBootstrapEnabled ? anonymousBootstrapQuery.error : null),
    isSessionPaused: sessionQuery.isPaused && sessionData === undefined,
    retrySession: () => sessionQuery.refetch(),
    isLoading:
      sessionQuery.isLoading ||
      anonymousBootstrapQuery.isFetching ||
      isBootstrappingAnonymous,
    isAnonymous: !isSessionExpired && isAnonymousUser,

    signOut,
  };
}
