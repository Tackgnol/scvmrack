import { useObrOpen } from "@/hooks/useObrOpen";
import { obrAuthClient } from "@/auth/obrAuthClient";
import { receiveObrSessionTab } from "@tackgnol/rpgtools-shared-auth/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ isAnonymous: true, isLoading: false, user: null }),
}));
vi.mock("@/auth/obrAuthClient", () => ({
  obrAuthClient: { redeemObrExchangeToken: vi.fn(), getSession: vi.fn() },
}));
vi.mock("@tackgnol/rpgtools-shared-auth/client", async (original) => ({
  ...(await original<typeof import("@tackgnol/rpgtools-shared-auth/client")>()),
  receiveObrSessionTab: vi.fn(),
}));

const transfer = {
  token: "test-exchange",
  recipientSecret: "test-recipient",
  user: { id: "player", name: "Player" },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(receiveObrSessionTab).mockResolvedValue(transfer);
});

function startTransfer(enabled: boolean) {
  const client = new QueryClient();
  const onOpened = vi.fn(async () => {});
  const hook = renderHook(() => useObrOpen(enabled, onOpened), {
    wrapper: ({ children }) => (
      <StrictMode>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </StrictMode>
    ),
  });
  return { ...hook, onOpened };
}

it("does not consume an exchange for an invalid destination", () => {
  const { result } = startTransfer(false);
  expect(result.current.failure).toBe(true);
  expect(receiveObrSessionTab).not.toHaveBeenCalled();
});

it("ignores a pending transfer after the receiving page closes", async () => {
  const { unmount, onOpened } = startTransfer(true);
  expect(receiveObrSessionTab).toHaveBeenCalledOnce();
  unmount();
  // Flush the already-resolved opener response after effect cleanup.
  await act(async () => {
    await Promise.resolve();
  });
  expect(obrAuthClient.redeemObrExchangeToken).not.toHaveBeenCalled();
  expect(onOpened).not.toHaveBeenCalled();
});
