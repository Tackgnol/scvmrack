import { useSyncExternalStore } from "react";
import { authHeaders, subscribeTabSession } from "@/utils/tabSession";

export function useTabSessionActive() {
  return useSyncExternalStore(
    subscribeTabSession,
    () => Boolean(authHeaders().Authorization),
    () => false,
  );
}
