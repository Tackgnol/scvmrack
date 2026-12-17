import type { QueryClient } from "@tanstack/react-query";
import { authKeys } from "@/api";
import type { AuthSession } from "@/auth";
import { hasCurrentSearchParam, SESSION_EXPIRED_QUERY_PARAM } from "@/router/navigation";

export function getSessionExpiredSnapshot() {
  return hasCurrentSearchParam(SESSION_EXPIRED_QUERY_PARAM);
}

export function currentOwner(client: QueryClient) {
  if (getSessionExpiredSnapshot()) {
    return undefined;
  }
  return client.getQueryData<AuthSession | null>(authKeys.session())?.user.id;
}
