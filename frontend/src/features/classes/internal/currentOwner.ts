import type { QueryClient } from "@tanstack/react-query";
import { authKeys } from "@/api";
import type { AuthSession } from "@/auth";

/** Check the live session again before a late save touches the next GM's cache. */
export function currentOwner(client: QueryClient) {
  return client.getQueryData<AuthSession | null>(authKeys.session())?.user.id;
}
