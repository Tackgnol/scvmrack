import { StrictMode, createElement, type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { QueryClient, useQueryClient } from "@tanstack/react-query";
import {
  registerCharacterEditor,
  characterDetailKey,
  writeCharacter,
} from "@/api/characterCache";
import { authKeys } from "@/api";
import { obrKeys } from "@/api/obrKeys";
import { classPoolKeys } from "@/features/classPool/classPoolKeys";
import {
  quarantineTabSession,
  confirmTabSession,
  setTabSession,
} from "@/utils/tabSession";
import {
  partyDetailQueryKey,
  partyRosterQueryKey,
  usePartyStream,
} from "../../../src/hooks/usePartyStream.ts";

vi.mock("@tanstack/react-query", async () => {
  const actual = await vi.importActual("@tanstack/react-query");
  return {
    ...actual,
    useQueryClient: vi.fn(),
  };
});

type StreamCall = {
  url: string;
  options: any;
};

const calls: StreamCall[] = [];

// Mock fetch-event-source: capture the options so tests can drive the
// onopen/onmessage/onerror callbacks directly, the way the server would.
vi.mock("@microsoft/fetch-event-source", () => ({
  EventStreamContentType: "text/event-stream",
  fetchEventSource: vi.fn((url: string, options: any) => {
    calls.push({ url, options });
    return new Promise<void>(() => {
      /* never resolves — mirrors a live stream */
    });
  }),
}));

const okResponse = {
  ok: true,
  status: 200,
  headers: { get: () => "text/event-stream" },
} as unknown as Response;

const emit = (event: string, data: unknown) =>
  calls[0].options.onmessage({
    event,
    data: typeof data === "string" ? data : JSON.stringify(data),
  });

/** A real cache holding both locale copies of char-1, with invalidations recorded. */
const createQueryClientMock = () => {
  const queryClient = new QueryClient();
  writeCharacter(queryClient, "char-1", "en", { id: "char-1" });
  writeCharacter(queryClient, "char-1", "pl", { id: "char-1" });
  vi.spyOn(queryClient, "invalidateQueries");
  return queryClient;
};

const staleMemberLocales = (queryClient: QueryClient) =>
  ["en", "pl"].filter(
    (locale) =>
      queryClient.getQueryState(characterDetailKey("char-1", locale))
        ?.isInvalidated,
  );

beforeEach(() => {
  confirmTabSession();
  setTabSession(null);
  calls.length = 0;
  (useQueryClient as any).mockReturnValue(createQueryClientMock());
});

test("notifies a consumer once for stream opening, saved edits and membership changes", async () => {
  const onChanged = vi.fn();
  renderHook(() => usePartyStream("party-1", { onChanged }));
  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });
  expect(onChanged).toHaveBeenCalledTimes(1);
  act(() =>
    emit("character.updated", {
      type: "character.updated",
      characterId: "scvm",
      fields: ["currentHp"],
    }),
  );
  expect(onChanged).toHaveBeenCalledTimes(2);
  act(() =>
    emit("character.joined", { type: "character.joined", characterId: "scvm" }),
  );
  expect(onChanged).toHaveBeenCalledTimes(3);
  act(() =>
    emit("character.presence", {
      type: "character.presence",
      characterId: "scvm",
      connected: true,
    }),
  );
  act(() =>
    emit("character.updated", {
      type: "character.updated",
      characterId: "scvm",
      fields: null,
    }),
  );
  expect(onChanged).toHaveBeenCalledTimes(3);
});

test("calls onRosterChanged on open, reconnect, membership, link rotation, and close without invalidating OBR keys", async () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);
  const onRosterChanged = vi.fn();

  renderHook(() => usePartyStream("party-1", { onRosterChanged }));

  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });
  expect(onRosterChanged).toHaveBeenCalledTimes(1);

  act(() => calls[0].options.onerror(new Error("network")));
  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });
  expect(onRosterChanged).toHaveBeenCalledTimes(2);

  act(() =>
    emit("character.updated", {
      type: "character.updated",
      characterId: "char-1",
      fields: ["currentHp"],
    }),
  );
  act(() =>
    emit("character.presence", {
      type: "character.presence",
      characterId: "char-1",
      connected: true,
    }),
  );
  expect(onRosterChanged).toHaveBeenCalledTimes(2);

  act(() =>
    emit("character.joined", { type: "character.joined", characterId: "char-1" }),
  );
  act(() =>
    emit("character.left", { type: "character.left", characterId: "char-1" }),
  );
  act(() =>
    emit("character.kicked", { type: "character.kicked", characterId: "char-1" }),
  );
  act(() =>
    emit("party.linkRotated", { type: "party.linkRotated" }),
  );
  act(() => emit("party.closed", { type: "party.closed" }));
  expect(onRosterChanged).toHaveBeenCalledTimes(7);

  expect(queryClient.invalidateQueries).not.toHaveBeenCalledWith({
    queryKey: obrKeys.participations(),
  });
});

test("quarantining a cookie-only session aborts its stream even when the bearer stays null", async () => {
  const { result } = renderHook(() => usePartyStream("party-1"));
  expect(calls).toHaveLength(1);
  await act(async () => quarantineTabSession());
  expect(calls[0].options.signal.aborted).toBe(true);
  expect(result.current.status).toBe("idle");
  expect(calls).toHaveLength(1);
  await act(async () => confirmTabSession());
});

test("does not connect when disabled", () => {
  const { result } = renderHook(() =>
    usePartyStream("party-1", { enabled: false }),
  );

  expect(result.current.status).toBe("idle");
  expect(calls).toHaveLength(0);
});

test("connects with credentials and aborts on unmount", async () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  const { unmount } = renderHook(() => usePartyStream("party-1"));

  expect(calls).toHaveLength(1);
  expect(calls[0].url).toBe("http://localhost:3000/api/parties/party-1/stream");
  expect(calls[0].options.credentials).toBe("include");
  expect(calls[0].options.signal.aborted).toBe(false);

  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });

  expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
    queryKey: partyRosterQueryKey(),
  });
  expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
    queryKey: partyDetailQueryKey("party-1"),
  });

  unmount();
  expect(calls[0].options.signal.aborted).toBe(true);
});

test("does not reconnect when option callbacks are recreated by rerenders", async () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  const { rerender } = renderHook(() =>
    usePartyStream("party-1", { onClosed: () => {} }),
  );

  expect(calls).toHaveLength(1);

  rerender();
  expect(calls).toHaveLength(1);

  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });

  expect(calls).toHaveLength(1);
});

test("calls onReconnected when the stream reopens after a drop, not on the first open", async () => {
  const onReconnected = vi.fn();
  renderHook(() => usePartyStream("party-1", { onReconnected }));

  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });
  expect(onReconnected).not.toHaveBeenCalled();

  act(() => calls[0].options.onerror(new Error("network")));
  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });
  expect(onReconnected).toHaveBeenCalledTimes(1);
});

test("character.updated invalidates that member and stores changed fields", () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  const { result } = renderHook(() => usePartyStream("party-1"));

  act(() => {
    emit("character.updated", {
      type: "character.updated",
      characterId: "char-1",
      fields: ["currentHp", "name"],
    });
  });

  expect(result.current.changedFieldsByCharacter["char-1"]).toEqual([
    "currentHp",
    "name",
  ]);
  expect(staleMemberLocales(queryClient)).toEqual(["en", "pl"]);
});

test.each(["character.joined", "character.left", "character.kicked"])(
  "%s refreshes the roster, member and only this party's localized pools",
  (type) => {
    const queryClient = createQueryClientMock();
    vi.mocked(useQueryClient).mockReturnValue(queryClient);
    const pools = [classPoolKeys.pool("party-1", "en"), classPoolKeys.pool("party-1", "pl")];
    const otherPool = classPoolKeys.pool("party-2", "en");
    for (const key of [...pools, otherPool]) {
      queryClient.setQueryData(key, "cached");
    }

    renderHook(() => usePartyStream("party-1"));

    act(() => {
      emit(type, { type, characterId: "char-1" });
    });

    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
      queryKey: partyRosterQueryKey(),
    });
    expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
      queryKey: partyDetailQueryKey("party-1"),
    });
    expect(staleMemberLocales(queryClient)).toEqual(["en", "pl"]);
    for (const key of pools) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
    expect(queryClient.getQueryState(otherPool)?.isInvalidated).toBe(false);
  },
);

test("presence snapshot and presence events update connection state", () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  const { result } = renderHook(() => usePartyStream("party-1"));

  act(() => {
    emit("party.presenceSnapshot", {
      type: "party.presenceSnapshot",
      presence: { "char-1": true, "char-2": false },
    });
  });

  expect(result.current.presenceByCharacter).toEqual({
    "char-1": true,
    "char-2": false,
  });

  act(() => {
    emit("character.presence", {
      type: "character.presence",
      characterId: "char-1",
      connected: false,
    });
  });

  expect(result.current.presenceByCharacter).toEqual({
    "char-1": false,
    "char-2": false,
  });
  expect(staleMemberLocales(queryClient)).toEqual([]);
});

test("presence state clears when the stream is disabled", () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  const { result, rerender } = renderHook(
    ({ enabled }) => usePartyStream("party-1", { enabled }),
    { initialProps: { enabled: true } },
  );

  act(() => {
    emit("party.presenceSnapshot", {
      type: "party.presenceSnapshot",
      presence: { "char-1": true },
    });
  });
  expect(result.current.presenceByCharacter).toEqual({ "char-1": true });

  rerender({ enabled: false });

  expect(result.current.status).toBe("idle");
  expect(result.current.presenceByCharacter).toEqual({});
});

test("party.closed closes the stream and calls onClosed", () => {
  const onClosed = vi.fn();
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  const { result } = renderHook(() => usePartyStream("party-1", { onClosed }));

  act(() => {
    emit("party.closed", { type: "party.closed" });
  });

  expect(result.current.status).toBe("closed");
  expect(calls[0].options.signal.aborted).toBe(true);
  expect(onClosed).toHaveBeenCalledTimes(1);
});

test("malformed events are ignored without throwing", () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  const { result } = renderHook(() => usePartyStream("party-1"));

  expect(() => {
    act(() => {
      emit("character.updated", "{not-json");
    });
  }).not.toThrow();

  expect(result.current.changedFieldsByCharacter).toEqual({});
  expect(staleMemberLocales(queryClient)).toEqual([]);
});

test("fatal open response stops without retrying", async () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  const { result } = renderHook(() => usePartyStream("party-1"));

  const forbidden = {
    ok: false,
    status: 403,
    headers: { get: () => "application/json" },
  } as unknown as Response;

  let thrown: unknown;
  await act(async () => {
    await calls[0].options.onopen(forbidden).catch((err: unknown) => {
      thrown = err;
    });
  });
  expect(thrown).toBeInstanceOf(Error);

  // onerror re-throws the fatal error (so the library stops reconnecting).
  act(() => {
    expect(() => calls[0].options.onerror(thrown)).toThrow();
  });
  expect(result.current.status).toBe("closed");
});

test("counts targeted refreshes for one character event and one reconnect without duplicates", async () => {
  const queryClient = createQueryClientMock();
  queryClient.setQueryData(partyDetailQueryKey("party-1"), {
    id: "party-1",
    members: [{ characterId: "char-1" }],
  });
  (useQueryClient as any).mockReturnValue(queryClient);
  const invalidateSpy = vi.mocked(queryClient.invalidateQueries);
  const onChanged = vi.fn();
  const onRosterChanged = vi.fn();
  const onReconnected = vi.fn();

  renderHook(() =>
    usePartyStream("party-1", {
      memberIds: ["char-1", "char-2"],
      onChanged,
      onRosterChanged,
      onReconnected,
    }),
  );

  // Initial open: 1 roster + 1 detail, 0 member detail invalidations.
  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });
  expect(invalidateSpy).toHaveBeenCalledTimes(2);
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(onRosterChanged).toHaveBeenCalledTimes(1);
  expect(onReconnected).not.toHaveBeenCalled();

  // Duplicate connection notification while already open: ignored.
  invalidateSpy.mockClear();
  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });
  expect(invalidateSpy).not.toHaveBeenCalled();
  expect(onChanged).toHaveBeenCalledTimes(1);
  expect(onRosterChanged).toHaveBeenCalledTimes(1);
  expect(onReconnected).not.toHaveBeenCalled();

  // One character-only event: 1 targeted character invalidation, 0 roster/detail/onRosterChanged.
  invalidateSpy.mockClear();
  act(() => {
    emit("character.updated", {
      type: "character.updated",
      characterId: "char-1",
      fields: ["currentHp"],
    });
  });
  expect(invalidateSpy).toHaveBeenCalledTimes(1);
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: ["get", "/api/characters/{id}", { params: { path: { id: "char-1" } } }],
  });
  expect(onChanged).toHaveBeenCalledTimes(2);
  expect(onRosterChanged).toHaveBeenCalledTimes(1);

  // Reconnect also catches up on missed membership changes in the class pool.
  invalidateSpy.mockClear();
  act(() => calls[0].options.onerror(new Error("network drop")));
  await act(async () => {
    await calls[0].options.onopen(okResponse);
  });
  expect(invalidateSpy).toHaveBeenCalledTimes(5);
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["party", "party-1", "class-pool"] });
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: partyRosterQueryKey() });
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: partyDetailQueryKey("party-1") });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: ["get", "/api/characters/{id}", { params: { path: { id: "char-1" } } }],
  });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: ["get", "/api/characters/{id}", { params: { path: { id: "char-2" } } }],
  });
  expect(onReconnected).toHaveBeenCalledTimes(1);
});

test("ignores late events from a prior party, prior account, or after unmount", async () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);
  const invalidateSpy = vi.mocked(queryClient.invalidateQueries);
  const onChanged = vi.fn();
  const onRosterChanged = vi.fn();

  const { result, rerender, unmount } = renderHook(
    ({ partyId, accountKey }) =>
      usePartyStream(partyId, { accountKey, onChanged, onRosterChanged }),
    { initialProps: { partyId: "party-1", accountKey: "user-1" } },
  );

  const firstStream = calls[0];
  act(() => {
    firstStream.options.onmessage({
      event: "party.presenceSnapshot",
      data: JSON.stringify({ type: "party.presenceSnapshot", presence: { "char-1": true } }),
    });
  });
  expect(result.current.presenceByCharacter).toEqual({ "char-1": true });

  // Switch party: old stream aborts and its late events are discarded.
  rerender({ partyId: "party-2", accountKey: "user-1" });
  expect(firstStream.options.signal.aborted).toBe(true);
  expect(result.current.presenceByCharacter).toEqual({});
  invalidateSpy.mockClear();
  onChanged.mockClear();
  onRosterChanged.mockClear();

  act(() => {
    firstStream.options.onmessage({
      event: "character.updated",
      data: JSON.stringify({ type: "character.updated", characterId: "char-1", fields: ["currentHp"] }),
    });
    firstStream.options.onmessage({
      event: "character.joined",
      data: JSON.stringify({ type: "character.joined", characterId: "char-1" }),
    });
  });
  await act(async () => {
    await firstStream.options.onopen(okResponse);
  });
  expect(invalidateSpy).not.toHaveBeenCalled();
  expect(onChanged).not.toHaveBeenCalled();
  expect(onRosterChanged).not.toHaveBeenCalled();

  // Switch account: prior account's stream aborts and its late events are discarded.
  const secondStream = calls[1];
  rerender({ partyId: "party-2", accountKey: "user-2" });
  expect(secondStream.options.signal.aborted).toBe(true);
  act(() => {
    secondStream.options.onmessage({
      event: "character.updated",
      data: JSON.stringify({ type: "character.updated", characterId: "char-1", fields: ["silver"] }),
    });
  });
  expect(invalidateSpy).not.toHaveBeenCalled();

  // Unmount: active stream aborts and late events do nothing.
  const thirdStream = calls[2];
  unmount();
  expect(thirdStream.options.signal.aborted).toBe(true);
  act(() => {
    thirdStream.options.onmessage({
      event: "character.updated",
      data: JSON.stringify({ type: "character.updated", characterId: "char-1", fields: ["omens"] }),
    });
  });
  expect(invalidateSpy).not.toHaveBeenCalled();
});

test("keeps a single live subscription across React StrictMode mount/cleanup", () => {
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(StrictMode, null, children);

  const { unmount } = renderHook(() => usePartyStream("party-1"), { wrapper });

  const liveStreams = calls.filter((call) => !call.options.signal.aborted);
  expect(liveStreams).toHaveLength(1);

  unmount();
  expect(calls.every((call) => call.options.signal.aborted)).toBe(true);
});

test("marks active-editor character stale-on-next-read instead of refetching on remote update", () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);
  const invalidateSpy = vi.mocked(queryClient.invalidateQueries);

  renderHook(() => usePartyStream("party-1"));

  const release = registerCharacterEditor(queryClient, (id) => id === "char-1");
  act(() => {
    emit("character.updated", {
      type: "character.updated",
      characterId: "char-1",
      fields: ["miseryCount"],
    });
  });
  expect(invalidateSpy).toHaveBeenCalledWith({
    queryKey: ["get", "/api/characters/{id}", { params: { path: { id: "char-1" } } }],
    refetchType: "none",
  });

  release();
});

test("reconnects after unexpected EOF, but ignores a close after cleanup", async () => {
  const reconnected = vi.fn();
  const { unmount } = renderHook(() => usePartyStream("p", { onReconnected: reconnected }));
  const stream = calls[0].options;
  await act(async () => stream.onopen(okResponse));
  // fetch-event-source forwards an exception in onclose to onerror for retry.
  expect(() => stream.onclose()).toThrow("ended unexpectedly");
  act(() => stream.onerror(new Error("EOF")));
  await act(async () => stream.onopen(okResponse));
  expect(reconnected).toHaveBeenCalledTimes(1);
  unmount();
  expect(() => stream.onclose()).not.toThrow();
});

test("retires the prior sheet or room even if its party stays the same", () => {
  const changed = vi.fn();
  const { rerender } = renderHook(
    (ownerKey: string) => usePartyStream("p", { ownerKey, onChanged: changed }),
    { initialProps: "old" },
  );
  rerender("current");
  expect(calls[0].options.signal.aborted).toBe(true);
  expect(calls[1].options.signal.aborted).toBe(false);
  act(() => emit("character.updated", { type: "character.updated", characterId: "old", fields: [] }));
  expect(changed).not.toHaveBeenCalled();
});

test("rejects prior-account data as soon as the session changes, even before effect cleanup", () => {
  const client = createQueryClientMock();
  client.setQueryData(authKeys.session(), { user: { id: "first" } });
  vi.mocked(useQueryClient).mockReturnValue(client);
  const changed = vi.fn();
  renderHook(() => usePartyStream("p", { onChanged: changed }));
  act(() => {
    client.setQueryData(authKeys.session(), { user: { id: "second" } });
    emit("character.updated", { type: "character.updated", characterId: "old", fields: [] });
  });
  expect(changed).not.toHaveBeenCalled();
  expect(calls[0].options.signal.aborted).toBe(true);
  expect(calls.filter(({ options }) => !options.signal.aborted)).toHaveLength(1);
});
