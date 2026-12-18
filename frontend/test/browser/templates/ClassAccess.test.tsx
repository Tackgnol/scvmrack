import { SessionRouteProvider } from '@/router/SessionRouteProvider';
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import { fetchSession } from "@/auth";
import { ClassAccess } from "@/components/templates/ClassAccess/ClassAccess";
import BrowserTestProvider from "../BrowserTestProvider";

vi.mock("@/auth", () => ({ fetchSession: vi.fn(), signOut: vi.fn(), bootstrapAnonymousSession: vi.fn() }));

function renderGate() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <BrowserTestProvider>
        <SessionRouteProvider>
          <ClassAccess>Private editor</ClassAccess>
        </SessionRouteProvider>
      </BrowserTestProvider>
    </QueryClientProvider>,
  );
}

it("lets the GM retry a failed session check before showing a confirmed sign-out", async () => {
  vi.mocked(fetchSession).mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(null);
  await renderGate();
  await expect.element(page.getByRole("alert")).toHaveTextContent("Could not check your session");
  await expect.element(page.getByText("Private editor")).not.toBeInTheDocument();
  await userEvent.click(page.getByRole("button", { name: "Retry" }));
  await expect.element(page.getByRole("alert")).toHaveTextContent("You need to be logged in");
  expect(fetchSession).toHaveBeenCalledTimes(2);
});

it("keeps a paused first session check distinct from denial and recovers on reconnect", async () => {
  vi.mocked(fetchSession).mockResolvedValueOnce({ session: {}, user: { id: "alice" } });
  const online = onlineManager.isOnline();
  try {
    onlineManager.setOnline(false);
    await renderGate();
    await expect.element(page.getByRole("alert")).toHaveTextContent("Could not check your session");
    await expect.element(page.getByText("Private editor")).not.toBeInTheDocument();
    onlineManager.setOnline(true);
    await expect.element(page.getByText("Private editor")).toBeVisible();
  } finally {
    onlineManager.setOnline(online);
  }
});
