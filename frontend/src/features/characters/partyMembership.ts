import type { QueryClient } from '@tanstack/react-query';
import { clearStalePartyMembership as clearCachedPartyMembership } from '@/api/characterCache';

/**
 * Public character-feature operation invoked on confirmed party membership loss:
 * clears only the matching stale `partyId` from cached character copies so the
 * plain sheet cannot bounce back to the vacated party URL.
 */
export function clearStalePartyMembership(
  queryClient: QueryClient,
  characterId: string,
  expectedPartyId: string,
): void {
  clearCachedPartyMembership(queryClient, characterId, expectedPartyId);
}
