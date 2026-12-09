import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { QueryClient, useQueryClient } from "@tanstack/react-query";
import { characterDetailKey, writeCharacter } from "@/api/characterCache";
import { obrKeys } from "@/api/obrKeys";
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

test("membership events invalidate roster and changed member detail", () => {
  const queryClient = createQueryClientMock();
  (useQueryClient as any).mockReturnValue(queryClient);

  renderHook(() => usePartyStream("party-1"));

  act(() => {
    emit("character.joined", {
      type: "character.joined",
      characterId: "char-1",
    });
  });

  expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
    queryKey: partyRosterQueryKey(),
  });
  expect(queryClient.invalidateQueries).toHaveBeenCalledWith({
    queryKey: partyDetailQueryKey("party-1"),
  });
  expect(staleMemberLocales(queryClient)).toEqual(["en", "pl"]);
});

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
