import { useMemo } from "react";
import {
  useKickPartyMember,
  usePartyDetail,
  useRegeneratePartyLink,
  useRenameParty,
} from "@/hooks/usePartyRepository";
import { usePartyStream } from "@/hooks/usePartyStream";

/**
 * Public party-management feature hook for the GM overview screen.
 * Owns party detail, live stream subscription (including reconnect member-card refreshes),
 * and party mutations without leaking cache/query internals to pages or components.
 */
export function usePartyManagement(partyId: string | null) {
  const partyQuery = usePartyDetail(partyId);
  const party = partyQuery.data;

  const memberIds = useMemo(
    () => party?.members.map((member) => member.characterId) ?? [],
    [party?.members],
  );

  const partyStream = usePartyStream(partyId, {
    enabled: Boolean(partyId && party),
    memberIds,
  });

  const regenerateMutation = useRegeneratePartyLink(partyId ?? "");
  const kickMutation = useKickPartyMember(partyId ?? "");
  const renameMutation = useRenameParty(partyId ?? "");

  return {
    party,
    isLoading: partyQuery.isLoading,
    error: partyQuery.error,
    stream: partyStream,
    regenerateLink: regenerateMutation,
    kickMember: kickMutation,
    renameParty: renameMutation,
  };
}
