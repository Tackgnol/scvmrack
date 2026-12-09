import { act, renderHook, waitFor } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from "@tanstack/react-query";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { useObrRosterCards } from "@/obr/useObrRosterCards";
import {
  fetchRoomParticipation,
  removeRoomCharacter,
  type RoomParticipation,
} from "@/api/roomParticipation";
import { finishSceneCleanup } from "@/obr/sceneCleanup";
import { bindRoomSelectedTokens } from "@/obr/roomTokenMetadata";
import { obrKeys } from "@/api/obrKeys";
import { usePartyStream } from "@/hooks/usePartyStream";

vi.mock("@/obr/useObrRoomId", () => ({ useObrRoomId: () => "room" }));
vi.mock("@/hooks/usePartyStream", () => ({ usePartyStream: vi.fn() }));
vi.mock("@/obr/sceneCleanup", () => ({ finishSceneCleanup: vi.fn() }));
vi.mock("@/obr/roomTokenMetadata", () => ({
  bindRoomSelectedTokens: vi.fn(),
  unbindRoomToken: vi.fn(),
}));
const getSelection = vi.hoisted(() => vi.fn());
vi.mock("@/api/roomParticipation", async (original) => ({
  ...(await original<typeof import("@/api/roomParticipation")>()),
  fetchRoomParticipation: vi.fn(),
  removeRoomCharacter: vi.fn(),
}));
const sendMessage = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock("@owlbear-rodeo/sdk", () => ({
  default: {
    broadcast: { sendMessage },
    onReady: (callback: () => void) => {
      callback();
      return () => {};
    },
    scene: { onReadyChange: () => () => {} },
    player: { getSelection },
  },
}));
const core = vi.hoisted(() => ({
  onRefresh: null as null | (() => Promise<void>),
  client: null as null | {
    fetchRoomBindings: (roomId: string) => Promise<{ players: unknown[] }>;
  },
}));
vi.mock("@tackgnol/rpgtools-owlbear/react-query", () => ({
  useObrRosterCards: (input: {
    client: typeof core.client;
    onRefresh: () => Promise<void>;
  }) => {
    core.client = input.client;
    core.onRefresh = input.onRefresh;
    return {
      action: { pending: false, error: null },
      refresh: vi.fn(),
    };
  },
  toRosterRows: vi.fn(),
}));

const empty: RoomParticipation = {
  partyId: null,
  memberIds: [],
  players: [],
  tokens: [],
  cleanup: [],
  canManage: true,
};
beforeEach(() => {
  vi.mocked(fetchRoomParticipation).mockReset().mockResolvedValue(empty);
  vi.mocked(removeRoomCharacter).mockReset();
  vi.mocked(finishSceneCleanup).mockReset().mockResolvedValue(true);
});
function roster() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { ...renderHook(() => useObrRosterCards(), { wrapper }), client };
}

it("reuses the removal operation after a lost response and allocates a new one after success", async () => {
  vi.mocked(removeRoomCharacter)
    .mockRejectedValueOnce(new Error("response lost"))
    .mockResolvedValue(empty);
  const { result } = roster();
  await act(async () => result.current.removeFromRoster("scvm"));
  expect(result.current.removeRosterAction?.error).toBe("response lost");
  await act(async () => result.current.removeFromRoster("scvm"));
  const calls = vi.mocked(removeRoomCharacter).mock.calls;
  expect(calls[0][2]).toBe(calls[1][2]);
  expect(result.current.removeRosterAction?.error).toBeNull();
  await act(async () => result.current.removeFromRoster("scvm"));
  expect(calls[2][2]).not.toBe(calls[1][2]);
});

it("retries pending scene cleanup without issuing a second removal command", async () => {
  const pending: RoomParticipation = {
    ...empty,
    cleanup: [
      {
        id: "cleanup",
        roomId: "room",
        operationId: "operation",
        characterId: "scvm",
        tokenId: "token",
        generation: "old",
      },
    ],
  };
  vi.mocked(fetchRoomParticipation).mockResolvedValue(pending);
  vi.mocked(finishSceneCleanup).mockResolvedValue(false);
  const { result } = roster();
  await waitFor(() => expect(result.current.cleanupPending).toBe(true));
  await waitFor(() => expect(finishSceneCleanup).toHaveBeenCalled());
  vi.mocked(finishSceneCleanup).mockResolvedValue(true);
  await act(async () => result.current.retrySceneCleanup());
  expect(removeRoomCharacter).not.toHaveBeenCalled();
  expect(finishSceneCleanup).toHaveBeenLastCalledWith("room", pending);
});

it("keeps cleanup available when an external scene update fails after the server removal", async () => {
  const pending: RoomParticipation = {
    ...empty,
    cleanup: [
      {
        id: "cleanup",
        roomId: "room",
        operationId: "operation",
        characterId: "scvm",
        tokenId: "token",
        generation: "old",
      },
    ],
  };
  vi.mocked(fetchRoomParticipation).mockResolvedValue(pending);
  vi.mocked(removeRoomCharacter).mockResolvedValue(pending);
  vi.mocked(finishSceneCleanup).mockRejectedValue(
    new Error("scene unavailable"),
  );
  const { result } = roster();
  await act(async () => result.current.removeFromRoster("scvm"));
  expect(result.current.removeRosterAction?.error).toBe("scene unavailable");
  expect(result.current.cleanupPending).toBe(true);
  expect(removeRoomCharacter).toHaveBeenCalledTimes(1);
});

it("reads current bindings when the SDK refetches after a roster change", async () => {
  const { result } = roster();
  await waitFor(() => expect(result.current.cleanupPending).toBe(false));
  await waitFor(() => expect(fetchRoomParticipation).toHaveBeenCalled());
  const assigned: RoomParticipation = {
    ...empty,
    players: [
      {
        playerId: "player",
        connectionId: "connection",
        characterId: "scvm",
        assignedByPlayerId: "gm",
      },
    ],
  };
  vi.mocked(fetchRoomParticipation).mockResolvedValue(assigned);
  const bindings = await core.client?.fetchRoomBindings("room");
  expect(bindings?.players).toEqual(assigned.players);
});

it("tells players about a removal even when no scene cleanup is needed", async () => {
  vi.mocked(removeRoomCharacter).mockResolvedValue(empty);
  const { result } = roster();
  await act(async () => result.current.removeFromRoster("scvm"));
  expect(sendMessage).toHaveBeenCalledWith(
    "co.rpgtools.scvmrack/roster",
    { kind: "roster" },
    { destination: "ALL" },
  );
});

it("tells the GM to select a token when Bind selected token has no selection (RPG-388)", async () => {
  getSelection.mockResolvedValue([]);
  const { result } = roster();
  await act(async () =>
    result.current.bindSelectedToken?.({
      characterId: "scvm",
      characterName: "Karg",
      playerId: null,
    }),
  );
  expect(result.current.action.error).toBe("Select a token on the map first");
  expect(bindRoomSelectedTokens).not.toHaveBeenCalled();
});

it("fails the refresh when the cards request fails instead of reporting success (RPG-386)", async () => {
  const { client } = roster();
  const observer = new QueryObserver(client, {
    queryKey: ["obr", "cards", "room", ["scvm"], "en"],
    queryFn: () => Promise.reject(new Error("cards unavailable")),
    retry: false,
  });
  const unsubscribe = observer.subscribe(() => undefined);
  await expect(core.onRefresh?.()).rejects.toThrow("cards unavailable");
  unsubscribe();
});

it("invalidates OBR room participations when the party stream reports a roster change (RPG-403)", async () => {
  const { client } = roster();
  const invalidateSpy = vi.spyOn(client, "invalidateQueries");
  const streamCalls = vi.mocked(usePartyStream).mock.calls;
  const lastCall = streamCalls[streamCalls.length - 1];
  const options = lastCall?.[1];
  expect(options?.onRosterChanged).toBeTypeOf("function");

  options?.onRosterChanged?.();

  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: obrKeys.participations(),
  });
});

it("refetches room participation on reopen under the 5-minute staleTime default even when cached canManage is false (RPG-403)", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  vi.mocked(fetchRoomParticipation)
    .mockResolvedValueOnce({ ...empty, partyId: "party-1", canManage: false })
    .mockResolvedValueOnce({
      ...empty,
      partyId: "party-1",
      canManage: true,
      memberIds: ["scvm-2"],
    });

  const firstMount = renderHook(() => useObrRosterCards(), { wrapper });
  await waitFor(() => expect(fetchRoomParticipation).toHaveBeenCalledTimes(1));
  expect(firstMount.result.current.canManage).toBe(false);
  firstMount.unmount();

  const reopened = renderHook(() => useObrRosterCards(), { wrapper });
  await waitFor(() => expect(fetchRoomParticipation).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(reopened.result.current.canManage).toBe(true));
});
