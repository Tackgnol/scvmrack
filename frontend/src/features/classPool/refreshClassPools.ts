import type { QueryClient } from "@tanstack/react-query";

/** Publishing can add a previously absent lineage to any party's available classes. */
export function refreshClassPools(client: QueryClient) {
  return client.invalidateQueries({
    queryKey: ["party"],
    predicate: ({ queryKey }) => queryKey[2] === "class-pool",
  });
}
