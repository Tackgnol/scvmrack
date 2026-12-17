import type { QueryClient } from "@tanstack/react-query";
import { classPoolKeys } from "./classPoolKeys";

/** Publishing can add a previously absent lineage to any party's available classes. */
export function refreshClassPools(client: QueryClient) {
  return client.invalidateQueries({
    predicate: ({ queryKey }) => classPoolKeys.isPool(queryKey),
  });
}
