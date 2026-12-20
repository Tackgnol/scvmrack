import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BrowserTestProvider from "./BrowserTestProvider";
import { ObrCharacterRoute } from "@/components/obr/ObrCharacterRoute";
import { CHARACTER_META_KEY, PLAYER_CHARACTER_META_KEY } from "@/obr/extension";
import i18n, { loadLanguage } from "@/i18n";
import { fetchRoomParticipation } from "@/api/roomParticipation";

type Role = "GM" | "PLAYER";
type TestCharacter = {
  id?: string;
  name?: string;
  updatedAt?: string;
};

const routeMocks = vi.hoisted(() => ({
  role: null as Role | null,
  generateNew: vi.fn(),
  promoteRoom: vi.fn(),
  setCharacterId: vi.fn(),
  signIn: vi.fn(),
  issueObrExchangeToken: vi.fn(),
  useCharacter: vi.fn(),
  useObrSession: vi.fn(),
  useObrRoomParty: vi.fn(),
  usePromoteObrRoom: vi.fn(),
  usePartyLimits: vi.fn(),
  usePartyList: vi.fn(),
  useAttachObrRoom: vi.fn(),
  useKickPartyMember: vi.fn(() => ({ mutateAsync: vi.fn() })),
}));

const clipboardWriteText = vi.fn<() => Promise<void>>(() => Promise.resolve());

// The roster/peek data layer is the app-backed OBR transport adapter (see
// @/obr/obrApiClient), driven by a real react-query client (QueryClientProvider
// below). fetchCards resolves the staged cards; the (roomId, id) gate is
// exercised on the backend, so here it's a pass-through that simply records
// its arguments.
const obrApiMock = vi.hoisted(() => {
  const state = {
    cards: undefined as unknown[] | undefined,
    bindings: { roomId: "room-test", players: [], tokens: [] } as {
      roomId: string;
      players: unknown[];
      tokens: unknown[];
    },
  };

  return {
    state,
    fetchCards: vi.fn((_ids: string[], _roomId: string, _locale: string) =>
      Promise.resolve(state.cards ?? []),
    ),
    fetchRoomBindings: vi.fn(() => Promise.resolve(state.bindings)),
    bindPlayerCharacter: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    bindTokenCharacter: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    clearPlayerCharacter: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    clearTokenCharacter: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    claimAssignedObrCharacter: vi.fn<() => Promise<unknown>>(() =>
      Promise.reject(new Error("no OBR player assignment")),
    ),
  };
});

vi.mock("@/api/roomParticipation", () => ({
  acknowledgeSceneCleanup: vi.fn(),
  removeRoomCharacter: vi.fn(),
  participationKey: (roomId: string) => ["obr", "participation", roomId],
  fetchRoomParticipation: vi.fn(async () => {
    const party = routeMocks.useObrRoomParty.getMockImplementation()?.()?.data;
    return {
      partyId: party?.id ?? null,
      canManage: false,
      cleanup: [],
      memberIds: (party?.members ?? []).map(
        (member: { characterId: string }) => member.characterId,
      ),
      ...obrApiMock.state.bindings,
    };
  }),
}));
vi.mock("@/hooks/usePartyStream", () => ({ usePartyStream: () => ({}) }));

const obrMock = vi.hoisted(() => {
  const state = {
    broadcastCallbacks: {} as Record<
      string,
      (event: { data: unknown; connectionId: string }) => void
    >,
    roomMetadata: {} as Record<string, unknown>,
    playerMetadata: {} as Record<string, unknown>,
    playerName: "Adam",
    playerCallback: null as null | ((player: { selection?: string[] }) => void),
    selection: [] as string[] | undefined,
    items: [] as Array<{ id: string; metadata: Record<string, unknown> }>,
    addedItems: [] as unknown[],
  };

  const createLabelBuilder = () => {
    const builder: Record<string, unknown> = {};
    const chain = () => builder;
    for (const method of [
      "name",
      "plainText",
      "width",
      "height",
      "padding",
      "fontFamily",
      "fontSize",
      "fontWeight",
      "textAlign",
      "textAlignVertical",
      "fillColor",
      "fillOpacity",
      "strokeColor",
      "strokeOpacity",
      "strokeWidth",
      "backgroundColor",
      "backgroundOpacity",
      "cornerRadius",
      "pointerWidth",
      "pointerHeight",
      "pointerDirection",
      "position",
      "attachedTo",
      "layer",
      "locked",
      "disableHit",
      "disableAutoZIndex",
      "disableAttachmentBehavior",
      "metadata",
    ]) {
      builder[method] = vi.fn(chain);
    }
    builder.build = vi.fn(() => ({ id: "marker", metadata: {} }));
    return builder;
  };

  return {
    state,
    isAvailable: true,
    roomId: "room-test",
    onReady: vi.fn((callback: () => void) => {
      callback();
    }),
    isSceneReady: vi.fn<() => Promise<boolean>>(() => Promise.resolve(false)),
    getSelection: vi.fn(() => Promise.resolve(state.selection)),
    onPlayerChange: vi.fn(
      (callback: (player: { selection?: string[] }) => void) => {
        state.playerCallback = callback;
        return vi.fn();
      },
    ),
    getItems: vi.fn((filter?: string[]) =>
      Promise.resolve(
        Array.isArray(filter)
          ? state.items.filter((item) => filter.includes(item.id))
          : state.items,
      ),
    ),
    updateItems: vi.fn(() => Promise.resolve()),
    getItemAttachments: vi.fn(() => Promise.resolve([])),
    deleteItems: vi.fn(() => Promise.resolve()),
    getItemBounds: vi.fn(() =>
      Promise.resolve({
        min: { x: 0, y: 0 },
        max: { x: 40, y: 40 },
        width: 40,
        height: 40,
        center: { x: 20, y: 20 },
      }),
    ),
    addItems: vi.fn((items: unknown[]) => {
      state.addedItems.push(...items);
      return Promise.resolve();
    }),
    onItemsChange: vi.fn(() => vi.fn()),
    onSceneReadyChange: vi.fn((_callback: (ready: boolean) => void) => vi.fn()),
    onBroadcastMessage: vi.fn(
      (
        channel: string,
        callback: (event: { data: unknown; connectionId: string }) => void,
      ) => {
        state.broadcastCallbacks[channel] = callback;
        return vi.fn();
      },
    ),
    sendMessage: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    showNotification: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    getPlayerId: vi.fn(() => Promise.resolve("player-1")),
    getConnectionId: vi.fn(() => Promise.resolve("conn-1")),
    getPlayerName: vi.fn(() => Promise.resolve(state.playerName)),
    getRole: vi.fn(() => Promise.resolve("PLAYER")),
    getRoomMetadata: vi.fn<() => Promise<Record<string, unknown>>>(() =>
      Promise.resolve(state.roomMetadata),
    ),
    getPlayerMetadata: vi.fn<() => Promise<Record<string, unknown>>>(() =>
      Promise.resolve(state.playerMetadata),
    ),
    setPlayerMetadata: vi.fn((update: Record<string, unknown>) => {
      state.playerMetadata = { ...state.playerMetadata, ...update };
      return Promise.resolve();
    }),
    onRoomMetadataChange: vi.fn(() => vi.fn()),
    getPlayers: vi.fn<() => Promise<unknown[]>>(() => Promise.resolve([])),
    onPartyChange: vi.fn(() => vi.fn()),
    buildLabel: vi.fn(createLabelBuilder),
  };
});

const rosterCard = {
  id: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
  name: "Karg",
  className: "Hermetyczny pustelnik",
  currentHp: 2,
  maxHp: 3,
  agility: 8,
  presence: 11,
  strength: 13,
  toughness: 16,
  drToDodge: 14,
  drToMelee: 10,
  drToRanged: 11,
  omens: 1,
  maxOmens: 2,
  silver: 10,
  equippedWeapons: [{ name: "Kostur", dice: [4] }],
  equippedArmor: { name: null },
  computedModifiers: [],
  bodyDescription: "gaunt",
  trait1: "grim",
  trait2: "patient",
};

vi.mock("@/obr/obrApiClient", () => {
  const client = {
    fetchCards: obrApiMock.fetchCards,
    fetchRoomBindings: obrApiMock.fetchRoomBindings,
    bindPlayerCharacter: obrApiMock.bindPlayerCharacter,
    clearPlayerCharacter: obrApiMock.clearPlayerCharacter,
    bindTokenCharacter: obrApiMock.bindTokenCharacter,
    clearTokenCharacter: obrApiMock.clearTokenCharacter,
  };
  return {
    obrApiClient: client,
    obrRoomBindingsClient: client,
    claimAssignedObrCharacter: obrApiMock.claimAssignedObrCharacter,
  };
});

vi.mock("@/hooks/useObrRole", () => ({
  useObrRole: () => routeMocks.role,
}));

vi.mock("@/CharacterContext/CharacterContext", () => ({
  useCharacter: routeMocks.useCharacter,
}));

vi.mock("@/obr/useObrSession", () => ({
  useObrSession: routeMocks.useObrSession,
}));

vi.mock("@/hooks/usePartyRepository", () => ({
  useObrRoomParty: routeMocks.useObrRoomParty,
  usePromoteObrRoom: routeMocks.usePromoteObrRoom,
  usePartyLimits: routeMocks.usePartyLimits,
  usePartyList: routeMocks.usePartyList,
  useAttachObrRoom: routeMocks.useAttachObrRoom,
  useKickPartyMember: routeMocks.useKickPartyMember,
}));

vi.mock("@/components/organisms/CharacterSheet", () => ({
  CharacterSheet: () => <div>Player sheet</div>,
}));

vi.mock("@/obr/useRoomClasses", () => ({
  useRoomClasses: () => ({
    data: { classes: [{ id: 7, name: "Class 7" }], classlessEnabled: true },
    isError: false,
  }),
}));
vi.mock("@owlbear-rodeo/sdk", () => ({
  default: {
    get isAvailable() {
      return obrMock.isAvailable;
    },
    onReady: obrMock.onReady,
    scene: {
      isReady: obrMock.isSceneReady,
      items: {
        getItems: obrMock.getItems,
        updateItems: obrMock.updateItems,
        getItemAttachments: obrMock.getItemAttachments,
        deleteItems: obrMock.deleteItems,
        getItemBounds: obrMock.getItemBounds,
        addItems: obrMock.addItems,
        onChange: obrMock.onItemsChange,
      },
      onReadyChange: obrMock.onSceneReadyChange,
    },
    player: {
      getId: obrMock.getPlayerId,
      getConnectionId: obrMock.getConnectionId,
      getName: obrMock.getPlayerName,
      getRole: obrMock.getRole,
      getSelection: obrMock.getSelection,
      getMetadata: obrMock.getPlayerMetadata,
      setMetadata: obrMock.setPlayerMetadata,
      onChange: obrMock.onPlayerChange,
    },
    party: {
      getPlayers: obrMock.getPlayers,
      onChange: obrMock.onPartyChange,
    },
    room: {
      get id() {
        return obrMock.roomId;
      },
      getMetadata: obrMock.getRoomMetadata,
      onMetadataChange: obrMock.onRoomMetadataChange,
    },
    notification: {
      show: obrMock.showNotification,
    },
    broadcast: {
      onMessage: obrMock.onBroadcastMessage,
      sendMessage: obrMock.sendMessage,
    },
  },
  buildLabel: obrMock.buildLabel,
}));

function mockCharacter(character: TestCharacter | null, isSessionExpired = false) {
  routeMocks.useCharacter.mockReturnValue({
    character,
    isSessionExpired,
    setCharacterId: routeMocks.setCharacterId,
    generateNew: routeMocks.generateNew,
  });
}

function renderRoute(queryClient = new QueryClient()) {
  return render(
    <BrowserTestProvider>
      <QueryClientProvider client={queryClient}>
        <ObrCharacterRoute />
      </QueryClientProvider>
    </BrowserTestProvider>,
  );
}

describe("ObrCharacterRoute", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/obr.html?obrref=test");
    routeMocks.role = null;
    obrMock.isAvailable = true;
    mockCharacter(null);
    obrMock.roomId = "room-test";
    obrMock.state.broadcastCallbacks = {};
    obrMock.state.roomMetadata = {};
    obrMock.state.playerMetadata = {};
    obrMock.state.playerName = "Adam";
    obrMock.state.playerCallback = null;
    obrMock.state.selection = [];
    obrMock.state.items = [];
    obrMock.state.addedItems = [];
    obrMock.isSceneReady.mockResolvedValue(false);
    obrMock.getItems.mockImplementation((filter?: string[]) =>
      Promise.resolve(
        Array.isArray(filter)
          ? obrMock.state.items.filter((item) => filter.includes(item.id))
          : obrMock.state.items,
      ),
    );
    obrApiMock.state.cards = undefined;
    obrApiMock.state.bindings = {
      roomId: "room-test",
      players: [],
      tokens: [],
    };
    obrApiMock.claimAssignedObrCharacter.mockRejectedValue(
      new Error("no OBR player assignment"),
    );
    routeMocks.issueObrExchangeToken.mockResolvedValue("obr-exchange-token");
    clipboardWriteText.mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: clipboardWriteText },
    });
    routeMocks.useObrSession.mockReturnValue({
      isLoading: false,
      isAuthenticated: false,
      signIn: routeMocks.signIn,
      issueObrExchangeToken: routeMocks.issueObrExchangeToken,
    });
    routeMocks.usePromoteObrRoom.mockReturnValue({
      data: null,
      error: null,
      isError: false,
      isPending: false,
      mutate: routeMocks.promoteRoom,
    });
    routeMocks.useObrRoomParty.mockReturnValue({ data: null });
    routeMocks.usePartyLimits.mockReturnValue({ data: { maxMembers: 10 } });
    routeMocks.usePartyList.mockReturnValue({ data: undefined });
    routeMocks.useAttachObrRoom.mockReturnValue({
      isPending: false,
      isError: false,
      error: null,
      mutate: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each(
    ["en", "pl"].flatMap((locale) =>
      ["light", "dark"].map((scheme) => ({ locale, scheme })),
    ),
  )(
    "keeps the populated GM roster and enemy action usable in compact $locale / $scheme",
    async ({ locale, scheme }) => {
      await page.viewport(420, 600);
      document.body.style.colorScheme = scheme;
      await loadLanguage(locale);
      await i18n.changeLanguage(locale);
      routeMocks.role = "GM";
      obrApiMock.state.cards = [rosterCard];
      obrApiMock.state.bindings = {
        roomId: "room-test",
        players: [],
        tokens: [
          {
            tokenId: "token-1",
            playerId: "player-1",
            characterId: rosterCard.id,
          },
        ],
      };
      routeMocks.useObrRoomParty.mockReturnValue({
        data: {
          id: "party-1",
          name: "Owlbear room party",
          inviteToken: "tok",
          invitePath: "/join/tok",
          memberCount: 1,
          maxMembers: 10,
          createdAt: "2026-06-27T00:00:00.000Z",
          updatedAt: "2026-06-27T00:00:00.000Z",
          role: "gm",
          members: [],
        },
      });
      await renderRoute();
      await expect
        .element(page.getByText("Karg", { exact: true }))
        .toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        window.innerWidth,
      );
      await userEvent.click(
        page.getByRole("tab", {
          name: i18n.t("obr.gm.enemiesTab"),
          exact: true,
        }),
      );
      await expect
        .element(
          page.getByRole("button", {
            name: i18n.t("obr.enemies.newEnemy"),
            exact: true,
          }),
        )
        .toBeVisible();
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        window.innerWidth,
      );
      document.body.style.colorScheme = "";
      await page.viewport(1280, 720);
    },
  );

  it("shows the scene-bound party setup for anonymous OBR GMs", async () => {
    routeMocks.role = "GM";

    await renderRoute();

    await expect
      .element(page.getByRole("tablist", { name: "GM view" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("tab", { name: "Party", selected: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("tab", { name: "Enemies", selected: false }))
      .toBeVisible();
    await expect
      .element(page.getByRole("main", { name: "GM party roster" }))
      .toBeVisible();
    await expect
      .element(page.getByText("Sign in to save this party"))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "Move party to scvmrack" }))
      .toBeVisible();
    expect(routeMocks.useCharacter).not.toHaveBeenCalled();
    expect(routeMocks.useObrSession).toHaveBeenCalled();
    await expect
      .element(page.getByRole("button", { name: "Sign in", exact: true }))
      .toBeVisible();
  });

  it("switches the GM view between party and enemies tabs", async () => {
    routeMocks.role = "GM";
    routeMocks.useObrSession.mockReturnValue({
      isLoading: false,
      isAuthenticated: true,
      signIn: routeMocks.signIn,
    });
    routeMocks.useObrRoomParty.mockReturnValue({
      data: {
        id: "party-1",
        name: "Owlbear room party",
        inviteToken: "tok",
        invitePath: "/join/tok",
        memberCount: 0,
        maxMembers: 10,
        createdAt: "2026-06-27T00:00:00.000Z",
        updatedAt: "2026-06-27T00:00:00.000Z",
        role: "gm",
        members: [],
      },
    });

    await renderRoute();

    await expect
      .element(page.getByRole("main", { name: "GM party roster" }))
      .toBeVisible();

    await userEvent.click(page.getByRole("tab", { name: "Enemies" }));

    await expect
      .element(page.getByRole("tab", { name: "Enemies", selected: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("tabpanel", { name: "Enemies" }))
      .toBeVisible();
    await expect
      .element(page.getByRole("main", { name: "GM party roster" }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: "New enemy" }))
      .toBeVisible();

    await userEvent.click(page.getByRole("tab", { name: "Party" }));

    await expect
      .element(page.getByRole("tab", { name: "Party", selected: true }))
      .toBeVisible();
    await expect
      .element(page.getByRole("main", { name: "GM party roster" }))
      .toBeVisible();
  });

  it("lets an authenticated GM promote the OBR room", async () => {
    routeMocks.role = "GM";
    obrMock.roomId = "room-1";
    routeMocks.useObrSession.mockReturnValue({
      isLoading: false,
      isAuthenticated: true,
      signIn: routeMocks.signIn,
    });

    await renderRoute();

    const button = page.getByRole("button", { name: "Move party to scvmrack" });
    await expect.element(button).toBeVisible();
    await userEvent.click(button);

    expect(routeMocks.promoteRoom).toHaveBeenCalledWith({
      obrRoomId: "room-1",
      name: "Owlbear room party",
    });
  });

  it("copies the invite link after an OBR room is promoted", async () => {
    routeMocks.role = "GM";
    routeMocks.useObrSession.mockReturnValue({
      isLoading: false,
      isAuthenticated: true,
      signIn: routeMocks.signIn,
    });
    routeMocks.usePromoteObrRoom.mockReturnValue({
      data: {
        id: "party-1",
        name: "Owlbear room party",
        inviteToken: "tok",
        invitePath: "/join/tok",
        memberCount: 0,
        maxMembers: 10,
        createdAt: "2026-06-27T00:00:00.000Z",
        updatedAt: "2026-06-27T00:00:00.000Z",
        role: "gm",
        members: [],
      },
      error: null,
      isError: false,
      isPending: false,
      mutate: routeMocks.promoteRoom,
    });

    await renderRoute();

    const inviteButton = page.getByRole("button", {
      name: "Copy invite link /join/tok",
    });
    await expect.element(inviteButton).toBeVisible();
    await expect
      .element(page.getByRole("link", { name: "Manage in scvmrack" }))
      .toBeVisible();

    await userEvent.click(inviteButton);

    await expect
      .poll(() => clipboardWriteText)
      .toHaveBeenCalledWith(`${window.location.origin}/join/tok`);
    await expect
      .poll(() => obrMock.showNotification)
      .toHaveBeenCalledWith("Invite link copied", "SUCCESS");
  });

  it("refreshes the GM roster from durable room bindings after a roster pulse", async () => {
    routeMocks.role = "GM";
    obrApiMock.state.cards = [rosterCard];

    await renderRoute();

    await expect
      .element(
        page.getByText(
          "No bound scvm yet. Players must bind a scvm to a token.",
        ),
      )
      .toBeVisible();
    expect(
      obrMock.state.broadcastCallbacks["co.rpgtools.scvmrack/roster"],
    ).toEqual(expect.any(Function));

    obrApiMock.state.bindings = {
      roomId: "room-test",
      players: [],
      tokens: [
        {
          tokenId: "token-1",
          playerId: "player-1",
          characterId: rosterCard.id,
        },
      ],
    };

    obrMock.state.broadcastCallbacks["co.rpgtools.scvmrack/roster"]?.({
      data: { kind: "roster" },
      connectionId: "remote",
    });

    await expect
      .poll(() =>
        obrApiMock.fetchCards.mock.calls.some(
          ([ids, roomId]) =>
            Array.isArray(ids) &&
            ids.includes(rosterCard.id) &&
            roomId === "room-test",
        ),
      )
      .toBe(true);
    await expect.element(page.getByText("Karg")).toBeVisible();
  });

  it("keeps the player sheet flow for OBR players", async () => {
    routeMocks.role = "PLAYER";

    await renderRoute();

    await expect.element(page.getByText("Roll a scvm")).toBeVisible();
    await expect.element(page.getByText("Forge scvm")).toBeVisible();
    await expect.element(page.getByText("Login")).toBeVisible();
    expect(routeMocks.useCharacter).toHaveBeenCalled();
    expect(routeMocks.useObrSession).toHaveBeenCalled();
  });

  it.each([
    { choice: "Random", classId: null },
    { choice: "Class 7", classId: 7 },
  ])("keeps the picker open on a double click and rolls once for $choice", async ({ choice, classId }) => {
    routeMocks.role = "PLAYER";
    await page.viewport(420, 600);
    try {
      await renderRoute();
      await userEvent.dblClick(page.getByRole("button", { name: "Roll a scvm" }));
      const option = page.getByRole("button", { name: choice });
      await expect.element(option).toBeVisible();
      expect(routeMocks.generateNew).not.toHaveBeenCalled();
      await userEvent.dblClick(option);
      await expect.element(option).not.toBeInTheDocument();
      expect(routeMocks.generateNew).toHaveBeenCalledTimes(1);
      expect(routeMocks.generateNew).toHaveBeenCalledWith(classId, expect.anything());
    } finally {
      await page.viewport(1280, 720);
    }
  });

  it("rolls through the room-scoped picker", async () => {
    routeMocks.role = "PLAYER";

    await renderRoute();

    await userEvent.click(page.getByRole("button", { name: "Roll a scvm" }));
    await expect
      .element(page.getByRole("button", { name: "Random" }))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Random" }));

    await expect
      .poll(() => routeMocks.generateNew)
      .toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          replace: true,
          obrRoomId: "room-test",
          obrPlayerId: "player-1",
        }),
      );
  });

  it("keeps explicit Classless distinct from Random when rolling into the room", async () => {
    routeMocks.role = "PLAYER";
    await renderRoute();
    await userEvent.click(page.getByRole("button", { name: "Roll a scvm" }));
    await userEvent.click(page.getByRole("button", { name: "Classless Scvm" }));
    await expect
      .poll(() => routeMocks.generateNew)
      .toHaveBeenCalledWith(
        null,
        expect.objectContaining({
          classless: true,
          replace: true,
          obrRoomId: "room-test",
          obrPlayerId: "player-1",
        }),
      );
  });

  it("keeps guest rolling usable after a sign-in popup is cancelled", async () => {
    routeMocks.role = "PLAYER";
    routeMocks.signIn.mockRejectedValueOnce(new Error("cancelled"));
    await renderRoute();
    await userEvent.click(
      page.getByRole("button", { name: "Login", exact: true }),
    );
    await expect
      .element(page.getByText("Sign-in did not complete."))
      .toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Roll a scvm" }));
    await userEvent.click(page.getByRole("button", { name: "Class 7" }));
    await expect
      .poll(() => routeMocks.generateNew)
      .toHaveBeenCalledWith(
        7,
        expect.objectContaining({ obrRoomId: "room-test" }),
      );
    routeMocks.signIn.mockResolvedValue(undefined);
  });

  it("tells a player without a scvm to sign in again when the session expired (RPG-391)", async () => {
    routeMocks.role = "PLAYER";
    mockCharacter(null, true);

    await renderRoute();

    await expect
      .element(page.getByText("Your session expired. Sign in again."))
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Sign in" }))
      .toBeVisible();
  });

  it("explains when the room party is full", async () => {
    routeMocks.role = "PLAYER";
    routeMocks.generateNew.mockImplementation((_classId, options) => {
      options.onError({ code: "PARTY_FULL" });
    });

    await renderRoute();

    await userEvent.click(page.getByRole("button", { name: "Roll a scvm" }));
    await userEvent.click(page.getByRole("button", { name: "Class 7" }));

    await expect
      .element(
        page.getByText("This room's party is full. Ask the GM to make room."),
      )
      .toBeVisible();
  });
  it("restores the active OBR scvm from player metadata after a refresh", async () => {
    routeMocks.role = "PLAYER";
    obrMock.state.playerMetadata = {
      [PLAYER_CHARACTER_META_KEY]: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
    };

    await renderRoute();

    await expect
      .poll(() => routeMocks.setCharacterId)
      .toHaveBeenCalledWith("f15c7ec3-dad2-4f65-8b69-0f1f642c7d29");
  });

  it("claims an assigned OBR scvm before selecting it for a player", async () => {
    routeMocks.role = "PLAYER";
    obrApiMock.state.bindings = {
      roomId: "room-test",
      players: [
        {
          playerId: "player-1",
          characterId: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
        },
      ],
      tokens: [],
    };
    obrApiMock.claimAssignedObrCharacter.mockResolvedValue(rosterCard);

    await renderRoute();

    await expect
      .poll(() => obrApiMock.claimAssignedObrCharacter)
      .toHaveBeenCalledWith({
        roomId: "room-test",
        playerId: "player-1",
        locale: "en",
      });
    await expect
      .poll(() => routeMocks.setCharacterId)
      .toHaveBeenCalledWith("f15c7ec3-dad2-4f65-8b69-0f1f642c7d29");
  });

  it("retries OBR assignment restore after a roster pulse", async () => {
    routeMocks.role = "PLAYER";

    await renderRoute();

    await expect.element(page.getByText("Roll a scvm")).toBeVisible();
    expect(
      obrMock.state.broadcastCallbacks["co.rpgtools.scvmrack/roster"],
    ).toEqual(expect.any(Function));

    obrApiMock.state.bindings = {
      roomId: "room-test",
      players: [
        {
          playerId: "player-1",
          characterId: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
        },
      ],
      tokens: [],
    };
    obrApiMock.claimAssignedObrCharacter.mockResolvedValue(rosterCard);

    obrMock.state.broadcastCallbacks["co.rpgtools.scvmrack/roster"]?.({
      data: { kind: "roster" },
      connectionId: "remote",
    });

    await expect
      .poll(() => obrApiMock.claimAssignedObrCharacter)
      .toHaveBeenCalledWith({
        roomId: "room-test",
        playerId: "player-1",
        locale: "en",
      });
    await expect
      .poll(() => routeMocks.setCharacterId)
      .toHaveBeenCalledWith("f15c7ec3-dad2-4f65-8b69-0f1f642c7d29");
  });

  it("drops a scvm the GM removed from the room after a roster pulse", async () => {
    routeMocks.role = "PLAYER";
    const id = "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29";
    obrMock.state.playerMetadata = { [PLAYER_CHARACTER_META_KEY]: id };
    obrApiMock.state.bindings = {
      roomId: "room-test",
      players: [{ playerId: "player-1", characterId: id }],
      tokens: [],
    };
    mockCharacter({ id, name: "Karg" });
    await renderRoute();
    await expect.element(page.getByText("Player sheet")).toBeVisible();

    obrApiMock.state.bindings = { roomId: "room-test", players: [], tokens: [] };
    obrMock.state.broadcastCallbacks["co.rpgtools.scvmrack/roster"]?.({
      data: { kind: "roster" },
      connectionId: "remote",
    });

    await expect
      .poll(() => routeMocks.setCharacterId)
      .toHaveBeenCalledWith(null, { ignoreBlocker: true });
    expect(obrMock.state.playerMetadata[PLAYER_CHARACTER_META_KEY]).toBeUndefined();
  });

  it("drops a removed scvm even when clearing its Owlbear metadata fails", async () => {
    routeMocks.role = "PLAYER";
    const id = "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29";
    mockCharacter({ id, name: "Karg" });
    obrMock.setPlayerMetadata.mockRejectedValueOnce(new Error("timed out"));
    await renderRoute();
    await expect.element(page.getByText("Player sheet")).toBeVisible();

    obrMock.state.broadcastCallbacks["co.rpgtools.scvmrack/roster"]?.({
      data: { kind: "roster" },
      connectionId: "remote",
    });

    await expect
      .poll(() => routeMocks.setCharacterId)
      .toHaveBeenCalledWith(null, { ignoreBlocker: true });
  });

  it("keeps a scvm that is still in the room after a roster pulse", async () => {
    routeMocks.role = "PLAYER";
    const id = "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29";
    obrApiMock.state.bindings = {
      roomId: "room-test",
      players: [{ playerId: "player-1", characterId: id }],
      tokens: [],
    };
    mockCharacter({ id, name: "Karg" });
    await renderRoute();
    await expect.element(page.getByText("Player sheet")).toBeVisible();

    obrMock.state.broadcastCallbacks["co.rpgtools.scvmrack/roster"]?.({
      data: { kind: "roster" },
      connectionId: "remote",
    });

    await expect.poll(() => fetchRoomParticipation).toHaveBeenCalledWith("room-test");
    await expect.poll(() => obrMock.setPlayerMetadata).not.toHaveBeenCalled();
    expect(routeMocks.setCharacterId).not.toHaveBeenCalledWith(null);
  });

  it("does not recreate a removed room binding just by reopening an owned sheet", async () => {
    routeMocks.role = "PLAYER";
    mockCharacter({ id: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29", name: "Karg" });
    await renderRoute();
    await expect.element(page.getByText("Player sheet")).toBeVisible();
    expect(obrApiMock.bindPlayerCharacter).not.toHaveBeenCalled();
  });

  it("does not offer to open in scvmrack for an unauthenticated player", async () => {
    routeMocks.role = "PLAYER";
    mockCharacter({
      id: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
      name: "Karg",
      updatedAt: "2026-06-27T12:00:00.000Z",
    });

    await renderRoute();

    await expect.element(page.getByText("Player sheet")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Open in scvmrack" }))
      .not.toBeInTheDocument();
  });

  it("disables OBR token binding until a token is selected", async () => {
    routeMocks.role = "PLAYER";
    mockCharacter({
      id: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
      name: "Karg",
      updatedAt: "2026-06-27T12:00:00.000Z",
    });

    await renderRoute();

    await expect.element(page.getByText("No token selected")).toBeVisible();
    expect(
      getComputedStyle(
        page.getByText("No token selected").element()!.parentElement!,
      ).position,
    ).toBe("static");
    await expect
      .element(page.getByRole("button", { name: "Select token to bind" }))
      .toBeDisabled();
  });

  it("changes the OBR token action to re-bind when the selected token is bound", async () => {
    routeMocks.role = "PLAYER";
    obrMock.state.selection = ["token-1"];
    obrMock.state.items = [
      {
        id: "token-1",
        metadata: {
          [CHARACTER_META_KEY]: "already-bound-character",
        },
      },
    ];
    mockCharacter({
      id: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
      name: "Karg",
      updatedAt: "2026-06-27T12:00:00.000Z",
    });

    await renderRoute();

    await expect.element(page.getByText("Bound token selected")).toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Re-bind selected token" }))
      .not.toBeDisabled();
  });

  it("keeps the scvm when a scene opens and a token becomes selectable", async () => {
    routeMocks.role = "PLAYER";
    mockCharacter({ id: "scene-survivor", name: "Karg" });
    await renderRoute();
    await expect
      .element(
        page.getByText(
          "Open a scene and select a character token to bind this scvm.",
        ),
      )
      .toBeVisible();
    await expect
      .element(page.getByRole("button", { name: "Select token to bind" }))
      .toBeDisabled();
    obrMock.state.selection = ["new-token"];
    obrMock.state.items = [{ id: "new-token", metadata: {} }];
    const calls = obrMock.onSceneReadyChange.mock.calls;
    calls[calls.length - 1]?.[0](true);
    await expect
      .element(page.getByRole("button", { name: "Bind to selected token" }))
      .toBeEnabled();
    await expect.element(page.getByText("Player sheet")).toBeVisible();
    expect(routeMocks.setCharacterId).not.toHaveBeenCalledWith(null);
  });

  it("waits instead of showing the player flow while the OBR role is pending", async () => {
    await renderRoute();

    await expect
      .element(page.getByLabelText("Checking Owlbear role"))
      .toBeVisible();
    expect(routeMocks.useCharacter).not.toHaveBeenCalled();
    expect(routeMocks.useObrSession).not.toHaveBeenCalled();
  });

  it("explains when the OBR entry is opened outside Owlbear", async () => {
    window.history.replaceState(null, "", "/obr.html");
    obrMock.isAvailable = false;

    await renderRoute();

    await expect
      .element(
        page.getByText(
          "Open Scvmrack from Owlbear Rodeo to read the room role.",
        ),
      )
      .toBeVisible();
    expect(routeMocks.useCharacter).not.toHaveBeenCalled();
    expect(routeMocks.useObrSession).not.toHaveBeenCalled();
  });

  it("broadcasts a card refresh after an active OBR character changes", async () => {
    routeMocks.role = "PLAYER";
    const queryClient = new QueryClient();
    mockCharacter({
      id: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
      name: "Karg",
      updatedAt: "2026-06-27T12:00:00.000Z",
    });

    const view = await renderRoute(queryClient);

    await expect.element(page.getByText("Player sheet")).toBeVisible();
    expect(obrMock.sendMessage).not.toHaveBeenCalled();

    mockCharacter({
      id: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
      name: "Karg",
      updatedAt: "2026-06-27T12:00:01.000Z",
    });
    await view.rerender(
      <BrowserTestProvider>
        <QueryClientProvider client={queryClient}>
          <ObrCharacterRoute />
        </QueryClientProvider>
      </BrowserTestProvider>,
    );

    await expect
      .poll(() => obrMock.sendMessage)
      .toHaveBeenCalledWith(
        "co.rpgtools.scvmrack/roster",
        {
          kind: "card",
          characterId: "f15c7ec3-dad2-4f65-8b69-0f1f642c7d29",
        },
        { destination: "ALL" },
      );
  });
});
