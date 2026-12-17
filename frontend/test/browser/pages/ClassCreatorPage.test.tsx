import { render } from "vitest-browser-react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import BrowserTestProvider from "../BrowserTestProvider";
import { ClassCreatorPage } from "@/pages/ClassCreatorPage";
import { getClass, getClassDraft, getMyCreationBan } from "@/api/classes";
import { ClassCreator } from "@/components/organisms/class-creator/ClassCreator/ClassCreator";
import { blankDraft } from "@/components/organisms/class-creator/creatorShared.utils";
import { useAuth } from "@/hooks/useAuth";
import { useParams } from "@tanstack/react-router";

vi.mock("@/seo/Seo", () => ({ Seo: () => null }));
vi.mock("@/api/classes", () => ({
  getClass: vi.fn(),
  getClassDraft: vi.fn(),
  listClassDrafts: vi.fn(),
  getMyCreationBan: vi.fn(),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ useParams: vi.fn(), useNavigate: () => vi.fn() }));
vi.mock("@/components/organisms/class-creator/ClassCreator/ClassCreator", () => ({ ClassCreator: vi.fn(() => <div>New class editor</div>) }));
vi.mock("@/components/organisms/class-creator/SavedClassCreator/SavedClassCreator", () => ({ SavedClassCreator: () => <div>Existing class editor</div> }));

function renderPage(queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })) {
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserTestProvider><ClassCreatorPage /></BrowserTestProvider>
    </QueryClientProvider>,
  );
}

describe("ClassCreatorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAuth).mockReturnValue({ isAuthenticated: true, isLoading: false } as never);
  });

  it.each([
    { classId: "0" },
    { classId: "1.5" },
    { draftId: "abc" },
    { draftId: "9007199254740992" },
  ])("rejects invalid route IDs before opening the editor (%o)", async params => {
    vi.mocked(useParams).mockReturnValue(params as never);
    await renderPage();
    await expect.element(page.getByText("Class not found.")).toBeVisible();
    expect(useAuth).not.toHaveBeenCalled();
    expect(getClassDraft).not.toHaveBeenCalled();
    expect(getMyCreationBan).not.toHaveBeenCalled();
  });

  it("waits for authentication before starting a resumed draft", async () => {
    vi.mocked(useAuth).mockReturnValue({ isAuthenticated: true, isLoading: true } as never);
    vi.mocked(useParams).mockReturnValue({ draftId: "5" } as never);
    await renderPage();
    await expect.element(page.getByRole("progressbar")).toBeVisible();
    expect(getClassDraft).not.toHaveBeenCalled();
    expect(getMyCreationBan).not.toHaveBeenCalled();
  });

  it("explains a ban and does not open a new-class editor", async () => {
    vi.mocked(useParams).mockReturnValue({} as never);
    vi.mocked(getMyCreationBan).mockResolvedValue({ banned: true });

    await renderPage();

    await expect.element(page.getByText("You cannot create new Custom Classes while a moderation restriction is active. Your existing classes remain available.")).toBeVisible();
    await expect.element(page.getByText("New class editor")).not.toBeInTheDocument();
  });

  it("loads the saved class beneath a resumed edit draft so Discard can restore it", async () => {
    const saved = { ...blankDraft(), name: { en: "Saved class", pl: "" } };
    const unfinished = { ...saved, name: { en: "Unfinished edit", pl: "" } };
    vi.mocked(useParams).mockReturnValue({ draftId: "5" } as never);
    vi.mocked(getClassDraft).mockResolvedValue({ id: 5, classId: 7, draft: unfinished, revision: 1, updatedAt: "2026-10-12T00:00:00.000Z" } as never);
    vi.mocked(getClass).mockResolvedValue({ id: 7, draft: saved } as never);

    await renderPage();

    await expect.element(page.getByText("New class editor")).toBeVisible();
    expect(vi.mocked(ClassCreator).mock.lastCall?.[0].initialDraft).toEqual(saved);
    expect(getMyCreationBan).not.toHaveBeenCalled();
  });

  it("reads a resumed draft once, so a save that deletes it never reloads it (RPG-317)", async () => {
    vi.mocked(useParams).mockReturnValue({ draftId: "5" } as never);
    vi.mocked(getClassDraft).mockResolvedValue({ id: 5, classId: null, draft: blankDraft(), revision: 1, updatedAt: "2026-10-12T00:00:00.000Z" } as never);
    vi.mocked(getMyCreationBan).mockResolvedValue({ banned: false });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    await renderPage(queryClient);
    await expect.element(page.getByText("New class editor")).toBeVisible();
    await queryClient.invalidateQueries();
    await queryClient.refetchQueries({ type: "active", stale: true });

    expect(vi.mocked(getClassDraft)).toHaveBeenCalledTimes(1);
    await expect.element(page.getByText("New class editor")).toBeVisible();
  });

  it("keeps an existing class editable even when the GM is banned", async () => {
    vi.mocked(useParams).mockReturnValue({ classId: "7" } as never);
    vi.mocked(getMyCreationBan).mockResolvedValue({ banned: true });

    await renderPage();

    await expect.element(page.getByText("Existing class editor")).toBeVisible();
    expect(vi.mocked(getMyCreationBan)).not.toHaveBeenCalled();
  });
});
