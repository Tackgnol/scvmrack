import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  EventStreamContentType,
  fetchEventSource,
} from "@microsoft/fetch-event-source";
import { authKeys } from "@/api";
import { markCharacterRemoteUpdate } from "@/api/characterCache";
import { partyKeys, type PartyDetail } from "@/api/party";
import { refreshPartyClassPool } from "@/features/classPool/refreshClassPools";
import type { AuthSession } from "@/auth";
import { embeddedSessionHeaders } from "@/utils/embed";
import {
  authHeaders,
  subscribeTabSession,
  tabSessionSnapshot,
  isTabSessionUnverified,
} from "@/utils/tabSession";

export type PartyStreamEvent =
  | { type: "character.updated"; characterId: string; fields: string[] }
  | { type: "character.joined"; characterId: string }
  | { type: "character.left"; characterId: string }
  | { type: "character.kicked"; characterId: string }
  | { type: "character.presence"; characterId: string; connected: boolean }
  | { type: "party.presenceSnapshot"; presence: Record<string, boolean> }
  | { type: "party.linkRotated" }
  | { type: "party.closed" };

export type PartyStreamStatus =
  | "idle"
  | "connecting"
  | "open"
  | "error"
  | "closed";

export type ChangedFieldsByCharacter = Record<string, string[]>;
export type PresenceByCharacter = Record<string, boolean>;

type UsePartyStreamOptions = {
  enabled?: boolean;
  /** Identifies the signed-in/guest account so account switches abort and ignore prior-account events. */
  accountKey?: string | null;
  /** A different active sheet or room must retire the previous stream even within one party. */
  ownerKey?: string;
  /** Optional known member IDs used alongside cached party detail to refresh member cards on reconnect. */
  memberIds?: readonly string[];
  onClosed?: () => void;
  onChanged?: () => void;
  /** Called when stream open, membership, link rotation, or close invalidates the party roster. */
  onRosterChanged?: () => void;
  /** Called when the stream comes back after a drop, so a consumer can catch up on events it missed. */
  onReconnected?: () => void;
};

export const partyRosterQueryKey = partyKeys.roster;

export const partyDetailQueryKey = partyKeys.detail;

function partyStreamUrl(partyId: string): string {
  const baseUrl = import.meta.env.VITE_BACKEND_URL || "";
  return `${baseUrl}/api/parties/${partyId}/stream`;
}

// Thrown from onopen for a non-retryable response (auth failure, wrong stream) so
// onerror can stop reconnecting instead of looping.
class FatalStreamError extends Error {}

function parsePartyEvent(data: string): PartyStreamEvent | null {
  if (typeof data !== "string") {
    return null;
  }

  try {
    const parsed = JSON.parse(data) as Partial<PartyStreamEvent>;
    if (!parsed || typeof parsed.type !== "string") {
      return null;
    }
    return parsed as PartyStreamEvent;
  } catch {
    return null;
  }
}

function characterIdFrom(data: string): string | null {
  const parsed = parsePartyEvent(data);
  return parsed &&
    "characterId" in parsed &&
    typeof parsed.characterId === "string"
    ? parsed.characterId
    : null;
}

export function usePartyStream(
  partyId: string | null | undefined,
  options: UsePartyStreamOptions = {},
) {
  const tabSession = useSyncExternalStore(
    subscribeTabSession,
    tabSessionSnapshot,
    () => null,
  );
  const unverifiedSession = useSyncExternalStore(
    subscribeTabSession,
    isTabSessionUnverified,
    () => false,
  );
  const queryClient = useQueryClient();
  const subscribeSessionAccount = useCallback(
    (onStoreChange: () => void) => {
      if (typeof queryClient.getQueryCache !== "function") {
        return () => {};
      }
      return queryClient.getQueryCache().subscribe(onStoreChange);
    },
    [queryClient],
  );
  const getSessionAccountSnapshot = useCallback(
    () =>
      queryClient.getQueryData<AuthSession | null>(authKeys.session())?.user
        ?.id ?? null,
    [queryClient],
  );
  const sessionAccountKey = useSyncExternalStore(
    subscribeSessionAccount,
    getSessionAccountSnapshot,
    () => null,
  );
  const {
    enabled = true,
    accountKey: explicitAccountKey,
    ownerKey,
    memberIds,
    onClosed,
    onChanged,
    onRosterChanged,
    onReconnected,
  } = options;
  const accountKey =
    explicitAccountKey !== undefined ? explicitAccountKey : sessionAccountKey;
  const onClosedRef = useRef(onClosed);
  const onChangedRef = useRef(onChanged);
  const onRosterChangedRef = useRef(onRosterChanged);
  const onReconnectedRef = useRef(onReconnected);
  const memberIdsRef = useRef(memberIds);
  const [status, setStatus] = useState<PartyStreamStatus>("idle");
  const [changedFieldsByCharacter, setChangedFieldsByCharacter] =
    useState<ChangedFieldsByCharacter>({});
  const [presenceByCharacter, setPresenceByCharacter] =
    useState<PresenceByCharacter>({});

  useEffect(() => {
    onClosedRef.current = onClosed;
    onChangedRef.current = onChanged;
    onRosterChangedRef.current = onRosterChanged;
    onReconnectedRef.current = onReconnected;
    memberIdsRef.current = memberIds;
  }, [onClosed, onChanged, onRosterChanged, onReconnected, memberIds]);

  const clearChangedFields = useCallback((characterId?: string) => {
    setChangedFieldsByCharacter((current) => {
      if (!characterId) {
        return {};
      }

      const next = { ...current };
      delete next[characterId];
      return next;
    });
  }, []);

  useEffect(() => {
    // Discard any prior party/account highlights and presence immediately on scope switch.
    setChangedFieldsByCharacter({});
    setPresenceByCharacter({});

    if (!enabled || !partyId || unverifiedSession) {
      setStatus("idle");
      return;
    }

    // fetch-based SSE (not native EventSource) so the stream rides the same
    // credentialed-fetch path as the rest of the API and can carry the
    // `x-embedded-session` marker — native EventSource cannot send headers, which
    // breaks the cross-site itch.io embed. AbortController replaces source.close().
    const controller = new AbortController();
    let active = true;
    let isCurrentlyOpen = false;
    let hasOpenedBefore = false;
    setStatus("connecting");

    const isStale = () => !active || controller.signal.aborted || getSessionAccountSnapshot() !== sessionAccountKey;

    const invalidateRoster = () => {
      onChangedRef.current?.();
      onRosterChangedRef.current?.();
      void queryClient.invalidateQueries({ queryKey: partyRosterQueryKey() });
      void queryClient.invalidateQueries({
        queryKey: partyDetailQueryKey(partyId),
      });
    };

    const invalidateMember = (characterId: string) => {
      markCharacterRemoteUpdate(queryClient, characterId);
    };

    const refreshReconnectedMembers = () => {
      const cachedDetail = queryClient.getQueryData<PartyDetail>(
        partyDetailQueryKey(partyId),
      );
      const ids = new Set<string>();
      for (const member of cachedDetail?.members ?? []) {
        ids.add(member.characterId);
      }
      for (const id of memberIdsRef.current ?? []) {
        if (id) {
          ids.add(id);
        }
      }
      for (const id of ids) {
        invalidateMember(id);
      }
    };

    const handleCharacterUpdated = (data: string) => {
      const parsed = parsePartyEvent(data);
      if (
        !parsed ||
        parsed.type !== "character.updated" ||
        typeof parsed.characterId !== "string" ||
        !Array.isArray(parsed.fields)
      ) {
        return;
      }

      const fields = parsed.fields.filter(
        (field): field is string => typeof field === "string",
      );
      setChangedFieldsByCharacter((current) => ({
        ...current,
        [parsed.characterId]: fields,
      }));
      invalidateMember(parsed.characterId);
      onChangedRef.current?.();
    };

    const handleRosterEvent = (data: string) => {
      const characterId = characterIdFrom(data);
      invalidateRoster();
      void refreshPartyClassPool(queryClient, partyId);
      if (characterId) {
        invalidateMember(characterId);
      }
    };

    const handlePresenceSnapshot = (data: string) => {
      const parsed = parsePartyEvent(data);
      if (!parsed || parsed.type !== "party.presenceSnapshot") {
        return;
      }

      const entries = Object.entries(parsed.presence ?? {}).filter(
        (entry): entry is [string, boolean] =>
          typeof entry[0] === "string" && typeof entry[1] === "boolean",
      );
      setPresenceByCharacter(Object.fromEntries(entries));
    };

    const handlePresenceEvent = (data: string) => {
      const parsed = parsePartyEvent(data);
      if (
        !parsed ||
        parsed.type !== "character.presence" ||
        typeof parsed.characterId !== "string" ||
        typeof parsed.connected !== "boolean"
      ) {
        return;
      }

      setPresenceByCharacter((current) => ({
        ...current,
        [parsed.characterId]: parsed.connected,
      }));
    };

    const handlePartyClosed = () => {
      invalidateRoster();
      setStatus("closed");
      onClosedRef.current?.();
      active = false;
      isCurrentlyOpen = false;
      controller.abort();
    };

    void fetchEventSource(partyStreamUrl(partyId), {
      credentials: "include",
      headers: { ...embeddedSessionHeaders(), ...authHeaders() },
      signal: controller.signal,
      // Keep the stream live in a backgrounded tab, matching native EventSource;
      // fetch-event-source otherwise drops the connection while hidden.
      openWhenHidden: true,
      async onopen(response) {
        if (isStale()) {
          return;
        }
        const contentType = response.headers.get("content-type");
        if (response.ok && contentType?.startsWith(EventStreamContentType)) {
          // Ignore duplicate connection notifications while already open.
          if (isCurrentlyOpen) {
            return;
          }
          isCurrentlyOpen = true;
          const isReconnect = hasOpenedBefore;
          hasOpenedBefore = true;
          setStatus("open");
          invalidateRoster();
          if (isReconnect) {
            void refreshPartyClassPool(queryClient, partyId);
            refreshReconnectedMembers();
            onReconnectedRef.current?.();
          }
          return;
        }
        throw new FatalStreamError(
          `party stream open failed: ${response.status}`,
        );
      },
      onmessage(event) {
        if (isStale()) {
          return;
        }
        switch (event.event) {
          case "character.updated":
            handleCharacterUpdated(event.data);
            break;
          case "character.joined":
          case "character.left":
          case "character.kicked":
            handleRosterEvent(event.data);
            break;
          case "party.presenceSnapshot":
            handlePresenceSnapshot(event.data);
            break;
          case "character.presence":
            handlePresenceEvent(event.data);
            break;
          case "party.linkRotated":
            invalidateRoster();
            break;
          case "party.closed":
            handlePartyClosed();
            break;
        }
      },
      onclose() {
        // fetch-event-source treats EOF as success. Only party.closed and deliberate aborts are terminal.
        if (!isStale()) {
          throw new Error("Party stream ended unexpectedly");
        }
      },
      onerror(err) {
        if (isStale()) {
          return;
        }
        isCurrentlyOpen = false;
        setStatus(err instanceof FatalStreamError ? "closed" : "error");
        if (err instanceof FatalStreamError) {
          throw err; // stop reconnecting
        }
        // returning undefined lets fetch-event-source retry with backoff
      },
    }).catch(() => {
      // Swallow terminal rejections (fatal open error / abort); status is set above.
    });

    return () => {
      active = false;
      isCurrentlyOpen = false;
      controller.abort();
    };
  }, [enabled, partyId, queryClient, tabSession, unverifiedSession, accountKey, ownerKey, getSessionAccountSnapshot, sessionAccountKey]);

  return {
    status,
    changedFieldsByCharacter,
    presenceByCharacter,
    clearChangedFields,
  };
}
