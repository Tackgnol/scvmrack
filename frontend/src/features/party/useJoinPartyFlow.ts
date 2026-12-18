import { useQuery } from '@tanstack/react-query';
import { partyKeys } from '@/api/party';
import { fetchCharacterList } from '@/hooks/charactersListQuery';
import { useAuth } from '@/hooks/useAuth';
import {
  useJoinParty,
  useLeaveParty,
  usePartyInvite,
} from '@/hooks/usePartyRepository';

/**
 * Public party-invite join feature hook.
 * Loads the invite summary and eligible characters (without bootstrapping an anonymous session)
 * and exposes join/leave commands.
 */
export function useJoinPartyFlow(token: string | null) {
  const { session, isLoading: authLoading } = useAuth({ bootstrapAnonymous: false });
  const joinMutation = useJoinParty();
  const leaveMutation = useLeaveParty();
  const inviteQuery = usePartyInvite(token);
  const charactersQuery = useQuery({
    queryKey: partyKeys.joinCharacters(),
    queryFn: ({ signal }) => fetchCharacterList(signal),
    enabled: Boolean(token) && !authLoading && Boolean(session?.user),
    retry: false,
  });

  return {
    invite: inviteQuery.data,
    inviteError: inviteQuery.error,
    inviteLoading: inviteQuery.isLoading,
    authLoading,
    characters: charactersQuery.data ?? [],
    charactersError: charactersQuery.error,
    charactersLoading: charactersQuery.isLoading,
    joinParty: joinMutation,
    leaveParty: leaveMutation,
  };
}
