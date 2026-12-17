import { render } from "vitest-browser-react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import type {
  AnchorHTMLAttributes,
  ButtonHTMLAttributes,
  ReactNode,
} from "react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import BrowserTestProvider from "../BrowserTestProvider";
import { mockLinkHref } from "../mockLinkHref";
import i18n, { loadLanguage } from "@/i18n";
import { ClassesPage } from "@/pages/ClassesPage";
import { disputeClassDecision, deleteClassDraft, listClassDrafts, listMyClasses, publishClass, removeClass } from "@/api/classes";
import { blankDraft } from "@/components/organisms/class-creator/creatorShared.utils";
import { useAuth } from "@/hooks/useAuth";

type MockLinkProps = {
  children: ReactNode;
  to: string;
  params?: Record<string, string>;
} & AnchorHTMLAttributes<HTMLAnchorElement>;

vi.mock("@/seo/Seo", () => ({ Seo: () => null }));
vi.mock("@/components", () => ({
  MorkBorgModal: ({
    open,
    title,
    children,
    actions,
  }: {
    open: boolean;
    title: string;
    children: ReactNode;
    actions: ReactNode;
  }) =>
    open ? (
      <section aria-label={title}>
        <h2>{title}</h2>
        {children}
        {actions}
      </section>
    ) : null,
  ModalButton: ({
    children,
    ...props
  }: ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button {...props}>{children}</button>
  ),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, ...props }: MockLinkProps) => (
    <a href={mockLinkHref(to, params)} {...props}>
      {children}
    </a>
  ),
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: vi.fn() }));
vi.mock("@/api/classes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/classes")>()),
  listMyClasses: vi.fn(),
  listClassDrafts: vi.fn(),
  deleteClassDraft: vi.fn(),
  disputeClassDecision: vi.fn(),
  publishClass: vi.fn(),
  removeClass: vi.fn(),
}));

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <BrowserTestProvider>
        <ClassesPage />
      </BrowserTestProvider>
    </QueryClientProvider>,
  );
}

describe("ClassesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listClassDrafts).mockResolvedValue([]);
    vi.mocked(useAuth).mockReturnValue({
      isAuthenticated: true,
      isGuest: false,
      isLoading: false,
    } as ReturnType<typeof useAuth>);
  });

  it("lists the GM classes as the server orders them, each private one with Edit", async () => {
    vi.mocked(listMyClasses).mockResolvedValue([
      {
        id: 9,
        lineageId: "b",
        name: "Bog Witch",
        description: "The mire keeps.",
        languages: ["en"],
        visibility: "private",
        status: "active",
        originCount: 1,
        takenDownAt: null,
        takedownReason: null,
        everPublished: false,
      },
      {
        id: 4,
        lineageId: "a",
        name: "Chain Monk",
        description: null,
        languages: ["en", "pl"],
        visibility: "private",
        status: "active",
        originCount: 3,
        takenDownAt: null,
        takedownReason: null,
        everPublished: false,
      },
    ]);
    renderPage();

    await expect
      .element(page.getByTestId("own-class").first())
      .toHaveTextContent("Bog Witch");
    await expect
      .element(page.getByText("English · Private · 1 origin"))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Edit Bog Witch" }))
      .toHaveAttribute("href", "/gm/classes/9");
    await expect
      .element(page.getByRole("link", { name: "Forge a class" }))
      .toHaveAttribute("href", "/gm/classes/new");
  });

  it("requires sharing acknowledgement before publishing a private class", async () => {
    vi.mocked(listMyClasses).mockResolvedValue([
      {
        id: 9,
        lineageId: "b",
        name: "Bog Witch",
        description: null,
        languages: ["en"],
        visibility: "private",
        status: "active",
        originCount: 1,
        takenDownAt: null,
        takedownReason: null,
        everPublished: false,
      },
    ]);
    vi.mocked(publishClass).mockResolvedValue({ visibility: "public" });
    renderPage();

    await userEvent.click(page.getByRole("button", { name: "Publish" }));
    await expect.element(page.getByText("Publish this class?")).toBeVisible();
    const termsLink = page.getByRole('link', { name: 'Terms' });
    await expect.element(termsLink).toBeVisible();
    await expect.element(termsLink).toHaveAttribute('hash', 'publishing');
    await expect
      .element(page.getByRole("button", { name: "Publish" }).last())
      .toBeDisabled();
    await userEvent.click(page.getByRole("checkbox"));
    await userEvent.click(page.getByRole("button", { name: "Publish" }).last());

    await expect.poll(() => vi.mocked(publishClass).mock.calls[0]?.[0]).toBe(9);
  });
  it("keeps the confirmation on failed publish and refreshes only the class list on retry", async () => {
    vi.mocked(listMyClasses).mockResolvedValue([{ id: 9, lineageId: "b", name: "Bog Witch", description: null, languages: ["en"], visibility: "private", status: "active", originCount: 1, takenDownAt: null, takedownReason: null, everPublished: false }]);
    vi.mocked(publishClass).mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ visibility: "public" });
    await renderPage();
    await userEvent.click(page.getByRole("button", { name: "Publish" }));
    const checkbox = page.getByRole("checkbox");
    const submit = page.getByRole("button", { name: "Publish" }).last();
    await userEvent.click(checkbox);
    await userEvent.click(submit);
    await expect.element(page.getByText(i18n.t("errors.network"))).toBeVisible();
    await expect.element(checkbox).toBeChecked();
    expect(publishClass).toHaveBeenCalledTimes(1);
    expect(listMyClasses).toHaveBeenCalledTimes(1);
    expect(listClassDrafts).toHaveBeenCalledTimes(1);
    await userEvent.click(submit);
    await expect.element(checkbox).not.toBeInTheDocument();
    await expect.poll(() => listMyClasses).toHaveBeenCalledTimes(2);
    expect(publishClass).toHaveBeenCalledTimes(2);
    expect(listClassDrafts).toHaveBeenCalledTimes(1);
  });

  it("keeps a pending removal open on Escape and reports the failure", async () => {
    vi.mocked(listMyClasses).mockResolvedValue([{ id: 9, lineageId: "b", name: "Bog Witch", description: null, languages: ["en"], visibility: "private", status: "active", originCount: 1, takenDownAt: null, takedownReason: null, everPublished: false }]);
    let fail!: (error: Error) => void;
    vi.mocked(removeClass).mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    await renderPage();
    await userEvent.click(page.getByTestId("own-class").getByRole("button", { name: "Remove" }));
    const dialog = page.getByRole("alertdialog");
    const confirm = dialog.getByRole("button", { name: "Remove" });
    await userEvent.click(confirm);
    await expect.element(confirm).toBeDisabled();
    await userEvent.click(dialog.getByRole("button", { name: i18n.t("common.closeDialog") }));
    await userEvent.keyboard("{Escape}");
    await expect.element(confirm).toBeDisabled();
    fail(new Error("offline"));
    await expect.element(confirm).toBeEnabled();
    await expect.element(page.getByText(i18n.t("errors.network"))).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await expect.element(dialog).not.toBeInTheDocument();
    expect(removeClass).toHaveBeenCalledTimes(1);
  });

  it("retries only the draft list in Polish after a committed deletion", async () => {
    await loadLanguage("pl");
    await i18n.changeLanguage("pl");
    try {
      vi.mocked(listMyClasses).mockResolvedValue([]);
      vi.mocked(listClassDrafts)
        .mockResolvedValueOnce([{ id: 3, classId: null, draft: blankDraft(), revision: 1, updatedAt: "2026-10-12T00:00:00.000Z", expiresAt: "2027-01-10T00:00:00.000Z" }])
        .mockRejectedValueOnce(new Error("offline"))
        .mockResolvedValue([]);
      vi.mocked(deleteClassDraft).mockResolvedValue();
      await renderPage();
      await userEvent.click(page.getByTestId("class-draft").getByRole("button", { name: "Odrzuć" }));
      const dialog = page.getByRole("alertdialog");
      await userEvent.click(dialog.getByRole("button", { name: "Odrzuć" }));
      await expect.element(dialog.getByText("Szkic odrzucony. Nie udało się odświeżyć listy.")).toBeVisible();
      await userEvent.click(dialog.getByRole("button", { name: "Odśwież szkice" }));
      await expect.element(dialog).not.toBeInTheDocument();
      await expect.element(page.getByTestId("class-draft")).not.toBeInTheDocument();
      expect(deleteClassDraft).toHaveBeenCalledExactlyOnceWith(3);
      expect(listClassDrafts).toHaveBeenCalledTimes(3);
      expect(listMyClasses).toHaveBeenCalledTimes(1);
      expect(removeClass).not.toHaveBeenCalled();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("counts a detached edit draft toward the new-class limit even if the refresh fails", async () => {
    vi.mocked(listMyClasses).mockResolvedValueOnce([{ id: 9, lineageId: "b", name: "Bog Witch", description: null, languages: ["en"], visibility: "private", status: "active", originCount: 1, takenDownAt: null, takedownReason: null, everPublished: false }]).mockResolvedValue([]);
    const drafts = [1, 2, 3].map(id => ({
      id, classId: id === 3 ? 9 : null, draft: blankDraft(), revision: 1,
      updatedAt: "2026-10-12T00:00:00.000Z", expiresAt: "2027-01-10T00:00:00.000Z",
    }));
    vi.mocked(listClassDrafts).mockResolvedValueOnce(drafts).mockRejectedValueOnce(new TypeError("offline"));
    vi.mocked(removeClass).mockResolvedValueOnce({ archived: false });
    await renderPage();

    const forge = page.getByRole("link", { name: "Forge a class" });
    await expect.element(page.getByText(/Unsaved edits to a saved class/)).toBeVisible();
    await expect.element(forge).toBeVisible();
    await userEvent.click(page.getByTestId("own-class").getByRole("button", { name: "Remove" }));
    await userEvent.click(page.getByRole("alertdialog").getByRole("button", { name: "Remove" }));
    await expect.element(page.getByText(i18n.t("classes.draftLimit"))).toBeVisible();
    await expect.element(forge).not.toBeInTheDocument();
    expect(listClassDrafts).toHaveBeenCalledTimes(2);
    expect(removeClass).toHaveBeenCalledOnce();
    expect(deleteClassDraft).not.toHaveBeenCalled();
  });

  it("confirms draft discard and class removal with their different consequences", async () => {
    vi.mocked(listClassDrafts).mockResolvedValue([{ id: 3, classId: null, draft: { ...blankDraft(), name: { en: "Unfinished", pl: "" } }, revision: 1, updatedAt: "2026-10-12T00:00:00.000Z", expiresAt: "2027-01-10T00:00:00.000Z" }]);
    vi.mocked(listMyClasses).mockResolvedValue([{ id: 9, lineageId: "b", name: "Bog Witch", description: null, languages: ["en"], visibility: "private", status: "active", originCount: 1, takenDownAt: null, takedownReason: null, everPublished: false }]);
    vi.mocked(deleteClassDraft).mockResolvedValue();
    vi.mocked(removeClass).mockResolvedValue({ archived: false });
    renderPage();

    await expect.element(page.getByTestId("class-draft")).toBeVisible();
    await expect.element(page.getByText(/No classes yet/)).not.toBeInTheDocument();
    await userEvent.click(page.getByTestId("class-draft").getByRole("button", { name: "Discard" }));
    await expect.element(page.getByText("“Unfinished” will be permanently deleted.")).toBeVisible();
    expect(deleteClassDraft).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    expect(deleteClassDraft).not.toHaveBeenCalled();
    await userEvent.click(page.getByTestId("class-draft").getByRole("button", { name: "Discard" }));
    await userEvent.click(page.getByRole("alertdialog").getByRole("button", { name: "Discard" }));
    await expect.poll(() => vi.mocked(deleteClassDraft).mock.calls[0]?.[0]).toBe(3);

    await userEvent.click(page.getByTestId("own-class").getByRole("button", { name: "Remove" }));
    await expect.element(page.getByText(/will be deleted if unused/)).toBeVisible();
    expect(removeClass).not.toHaveBeenCalled();
    await userEvent.click(page.getByRole("alertdialog").getByRole("button", { name: "Remove" }));
    await expect.poll(() => vi.mocked(removeClass).mock.calls[0]?.[0]).toBe(9);
  });

  it("republishes a once-public class without asking for the sharing confirmation again", async () => {
    vi.mocked(listMyClasses).mockResolvedValue([
      { id: 9, lineageId: "b", name: "Bog Witch", description: null, languages: ["en"], visibility: "private", status: "active", originCount: 1, takenDownAt: null, takedownReason: null, everPublished: true },
    ]);
    vi.mocked(publishClass).mockResolvedValue({ visibility: "public" });
    renderPage();

    await userEvent.click(page.getByRole("button", { name: "Publish" }));
    await expect.poll(() => vi.mocked(publishClass).mock.calls[0]?.[0]).toBe(9);
    await expect.element(page.getByText("Publish this class?")).not.toBeInTheDocument();
  });

  it("tells guests to log in instead of offering the creator", async () => {
    vi.mocked(useAuth).mockReturnValue({
      isAuthenticated: false,
      isGuest: true,
      isLoading: false,
    } as ReturnType<typeof useAuth>);
    renderPage();

    await expect
      .element(page.getByText("You need to be logged in to forge classes."))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Forge a class" }))
      .not.toBeInTheDocument();
    expect(listMyClasses).not.toHaveBeenCalled();
  });
  it("keeps the appeal link and dispute text available after an offline submission", async () => {
    vi.mocked(useAuth).mockReturnValue({
      isAuthenticated: true,
      isGuest: false,
      isLoading: false,
    } as ReturnType<typeof useAuth>);
    vi.mocked(listMyClasses).mockResolvedValue([
      {
        id: 9,
        lineageId: "b",
        name: "Bog Witch",
        description: null,
        languages: ["en"],
        visibility: "private",
        status: "active",
        originCount: 1,
        takenDownAt: "2026-10-07T12:00:00.000Z",
        takedownReason: "Credible threat",
        everPublished: false,
      },
    ]);
    renderPage();

    await expect
      .element(page.getByText("This class was taken down by moderation."))
      .toBeVisible();
    await expect.element(page.getByText("Credible threat")).toBeVisible();
    await expect.element(page.getByRole("link", { name: "Edit Bog Witch" })).not.toBeInTheDocument();
    await expect.element(page.getByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    await userEvent.click(page.getByRole("button", { name: "Appeal this decision" }));
    await expect.element(page.getByRole("heading", { name: "Dispute this decision" })).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Appeal by email" }))
      .toHaveAttribute(
        "href",
        "mailto:scvmrack-appeal@rpgtools.co?subject=Appeal%20class%209",
      );
    const message = page.getByRole("textbox", { name: "Why should we review this decision?" });
    const send = page.getByRole("button", { name: "Send dispute" });
    await userEvent.fill(message, "Please review");
    vi.mocked(disputeClassDecision).mockRejectedValueOnce(new TypeError("offline"));
    const online = onlineManager.isOnline();
    try {
      onlineManager.setOnline(false);
      await userEvent.click(send);
      await expect.poll(() => vi.mocked(disputeClassDecision).mock.calls.length).toBe(1);
      await expect.element(page.getByText(/Connection failed/)).toBeVisible();
      await expect.element(send).toBeEnabled();
      await expect.element(message).toHaveValue("Please review");
      await userEvent.click(page.getByRole("button", { name: "Cancel" }));
    } finally {
      onlineManager.setOnline(online);
    }
    await expect.element(send).not.toBeInTheDocument();
    expect(disputeClassDecision).toHaveBeenCalledOnce();
  });
});
