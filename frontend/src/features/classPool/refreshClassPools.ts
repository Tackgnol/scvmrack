import type { QueryClient } from "@tanstack/react-query";
import { classPoolKeys } from "./classPoolKeys";

/** Membership changes affect the server's playingHere counts in every locale. */
export function refreshPartyClassPool(client: QueryClient, partyId: string) {
  return client.invalidateQueries({ queryKey: classPoolKeys.forParty(partyId) });
}

/** Publishing can add a previously absent lineage to any party's available classes. */
export function refreshClassPools(client: QueryClient) {
  return client.invalidateQueries({
    predicate: ({ queryKey }) => classPoolKeys.isPool(queryKey),
  });
}
