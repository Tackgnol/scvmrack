import { useEffect, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { clearStalePartyMembership } from '@/features/characters/partyMembership';
import { useAuth } from '@/hooks/useAuth';
import { usePartyDetail } from '@/hooks/usePartyRepository';
import { isApiNotFound } from '@/utils/errorUtils';
import { isTabSessionUnverified, subscribeTabSession } from '@/utils/tabSession';

export type PartyCharacterMembershipState =
  | { status: 'loading' }
  | { status: 'left' }
  | { status: 'member' }
  | { status: 'error'; error: unknown; retry: () => void };

/**
 * Confirms whether `characterId` still belongs to `partyId`.
 * On confirmed membership loss (404 or loaded roster for this party excluding the character),
 * asks the character feature to clear only the matching stale `partyId` before signalling `left`.
 * Never clears membership or redirects on pending auth, unverified tab session, transient errors,
 * or stale responses belonging to a different party.
 */
export function usePartyCharacterMembership(
  partyId: string | null,
  characterId: string | null,
): PartyCharacterMembershipState {
  const queryClient = useQueryClient();
  const { isLoading: authLoading, isSessionPaused, error: authError, retrySession } = useAuth({
    bootstrapAnonymous: false,
  });
  const unverifiedSession = useSyncExternalStore(
    subscribeTabSession,
    isTabSessionUnverified,
    () => false,
  );
  const authSettled = !authError && !authLoading && !isSessionPaused && !unverifiedSession;
  const canConfirm = Boolean(partyId && characterId) && authSettled;
  const partyQuery = usePartyDetail(partyId, canConfirm, true);

  const partyData = partyQuery.data;
  const dataMatchesParty = partyData?.id === partyId;
  const member = dataMatchesParty
    ? partyData?.members.find((candidate) => candidate.characterId === characterId)
    : undefined;

  // A scvm the GM kicked keeps its sheet at the plain URL; this party-scoped URL no longer applies.
  // A missing row only counts once auth settled and the roster for THIS party actually loaded.
  const confirmedLoss =
    canConfirm &&
    !partyQuery.isPlaceholderData &&
    partyQuery.isFetchedAfterMount &&
    !partyQuery.isFetching &&
    (partyQuery.error
      ? isApiNotFound(partyQuery.error)
      : partyQuery.isSuccess && dataMatchesParty && !member);

  useEffect(() => {
    if (!confirmedLoss || !characterId || !partyId) {
      return;
    }
    // Clear only the vacated partyId so the plain sheet cannot bounce back, while keeping any new party.
    clearStalePartyMembership(queryClient, characterId, partyId);
  }, [confirmedLoss, characterId, partyId, queryClient]);

  if (authError) {
    return { status: 'error', error: authError, retry: () => void retrySession() };
  }

  if (!authSettled || partyQuery.isLoading || (!member && partyQuery.isFetching)) {
    return { status: 'loading' };
  }

  if (confirmedLoss) {
    return { status: 'left' };
  }

  if (partyQuery.error) {
    return {
      status: 'error',
      error: partyQuery.error,
      retry: () => {
        void partyQuery.refetch();
      },
    };
  }

  if (!member) {
    return { status: 'loading' };
  }

  return { status: 'member' };
}
