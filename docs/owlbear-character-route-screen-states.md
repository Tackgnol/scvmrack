# `ObrCharacterRoute` Screen-State Map (RPG-404)

Spike deliverable for **RPG-404** (W7). Documents every reachable UI state, side effect, transition, and test pin in `frontend/src/components/obr/ObrCharacterRoute.tsx` (461 lines on `dev`) so the follow-up render-tree cleanup can split the file (STD-002) and replace the 90-line nested JSX ternary (`L360–449`) without regressing Owlbear lifecycle behavior. No production code is changed by this spike.

---

## 1. Entry Point and Top-Level Route States (`ObrCharacterRoute`, `L48–76`)

Mounted by `frontend/src/obr-entry.tsx:57` inside the router-less Owlbear iframe entry (`obr.html`).

| State | Guard condition | Rendered output | Notes |
| --- | --- | --- | --- |
| `unavailable` | `owlbear.isAvailable === false \|\| !hasObrReference()` (`obrref` query param absent) | `<ObrUnavailableState />` | Explains the entry must be opened inside Owlbear Rodeo. |
| `checking-role` | `role === null` (`useObrRole` awaiting `owlbear.watchRole`) | `<Centered><Spinner aria-label="Checking Owlbear role" /></Centered>` | Prevents flashing the player flow before SDK role resolves. |
| `gm` | `role === "GM"` | `<ObrGmView />` | Renders `<ObrGmSession />` + `party` / `enemies` tablist (`ObrPartyRoster`, `ObrEnemiesGmSlot`). Never mounts `ObrPlayerCharacterRoute`. |
| `player` | `role === "PLAYER"` | `<ObrPlayerCharacterRoute />` | Enters the player state machine below. |

> `useObrRole` only switches UI presentation (`useObrRole.ts:5–6`); backend authorization always comes from session ownership and room bindings.

---

## 2. Player Screen States (`ObrPlayerCharacterRoute`, `L78–461`)

Derived from `{ character, isLoading, isRestoringCharacter, isAuthenticated }` plus modal/overlay flag `rollPickerOpen` and transient errors `{ signInError, forgeError, rollError }`.

| State | Guard condition | Rendered output | Overlays & banners |
| --- | --- | --- | --- |
| `player-loading` | `!character && (isLoading \|\| isRestoringCharacter)` (`L278–284`) | `<Centered><Spinner /></Centered>` | Early return: neither `<ObrSaveRecovery />` nor `<ObrRollPicker />` is mounted while waiting. Never masks an already-loaded `character` during background refreshes. |
| `player-sheet` | `Boolean(character)` (`L360–391`) | `<PlayerSheetShell>`: optional `<PlayerToolbar>` (`<ObrTokenBar>` + `<ObrOpenInScvmrackButton>` when `isAuthenticated`), `<ObrSaveRecovery />`, `<CharacterSheet stamping={false} ... />`, `{rollError && <ErrorText>}` | `<ObrRollPicker />` mounted alongside (`L450–458`). `onGenerateNew` and `onKillScvm` both open `ObrRollPicker`. `onClassLinkClick` prevents default router navigation and opens class details via `openClassDetails(classId)` (notifying via `owlbear.notify` on failure). |
| `player-authed-empty` | `!character && !isLoading && !isRestoringCharacter && isAuthenticated` (`L393–415`) | `<Centered><Panel>`: `<BrandTitle>`, `<ObrSaveRecovery />`, `<ObrAuthedPicker />` (its own list-loading spinner, character pick buttons, `Roll new`, `Forge scvm` disabled when `!roomActor`) | `<ObrRollPicker />` mounted alongside (`L450–458`). **Quirk (see Section 5):** `rollError` and `forgeError` are not rendered in this branch even though `onPick`, `handleForge`, and `handleRoomRoll` set them. |
| `player-guest-empty` | `!character && !isLoading && !isRestoringCharacter && !isAuthenticated` (`L393–398, L417–448`) | `<Centered><Panel>`: `<BrandTitle>`, `<ObrSaveRecovery />`, `<Hint>`, `Roll a scvm`, `Forge scvm` (disabled when `!roomActor`), `Login`, `<ObrSignInCode />`, `{signInError}`, `{forgeError}`, `{rollError}` | `<ObrRollPicker />` mounted alongside (`L450–458`). `<ObrSaveRecovery />` handles expired sessions even when no scvm is selected (RPG-391). |

### Overlay: `<ObrRollPicker />` (`L450–458`, `ObrRollPicker.tsx`)

Mounted for `player-sheet`, `player-authed-empty`, and `player-guest-empty` (not `player-loading`). Internal states while `open === true`:

1. **Loading classes:** `!classes && !failed` -> `<CircularProgress />`.
2. **Load failure:** `query.isError` -> error `<Alert>` with `Retry` (`query.refetch()`).
3. **Empty room pool:** `classes.classes.length === 0 && !classes.classlessEnabled` -> info `<Alert>` telling player to ask the GM to enable a class or Classless.
4. **Selectable pool:** optional `Random` (`onChoose(null)` when `classes.classes.length > 0`), optional `Classless Scvm` (`onChoose(null, true)` when `classlessEnabled`), and one button per available class (`onChoose(characterClass.id)`).

---

## 3. State Transitions & Side-Effect Inventory (`ObrPlayerCharacterRoute`)

`ObrPlayerCharacterRoute` currently holds **6 `useState`s**, **6 `useRef`s**, and **9 `useEffect`s**:

| # | Lines | Trigger / deps | Responsibility | Transitions / side effects |
| --- | --- | --- | --- | --- |
| E1 | `L110–122` | `[owlbear]` | Resolve room actor | `owlbear.whenReady` -> `currentRoomActor()` -> `setRoomActor(actor)` (enables `Forge scvm` button). |
| E2 | `L124–126` | `[setCharacterId]` | Latest callback ref | Keeps `setCharacterIdRef.current` current for async restore/roster callbacks. |
| E3 | `L128–130` | `[characterId]` | Latest selection ref | Keeps `characterIdRef.current` current for roster removal check. |
| E4 | `L132–190` | `[characterId, locale, queryClient]` | Build `restoreAssignedCharacterRef.current(force?)` | If `characterId` already set, marks checked and exits loading. Otherwise (guarded by `restoreInFlightRef` / `restoreCheckedRef`): calls `restorePlayerCharacterId()` -> if found, attempts `claimAssignedObrCharacter({ roomId, playerId, locale })` and seeds cache via `writeCharacter` (falling back silently to `storedCharacterId` on claim error) -> `setCharacterIdRef.current(selectedCharacterId)`. Sets `isRestoringCharacter = false` on completion. |
| E5 | `L192–204` | `[characterId, locale, queryClient]` | Initial / dep-change restore | Schedules `queueMicrotask(() => restoreAssignedCharacterRef.current())` with unmount `active` guard. |
| E6 | `L206–213` | `[]` | Window focus refresh | On `window` `focus`, clears `restoreCheckedRef` and calls `restoreAssignedCharacterRef.current(true)` (picks up scvm created in the `/obr-open` Forge tab). |
| E7 | `L214–248` | `[owlbear, queryClient]` | Roster broadcast listener | Subscribes to `onRosterChanged(owlbear, ...)`: if no `shownId`, calls `restoreAssignedCharacterRef.current(true)` (picks up GM assignment); if `shownId` is active, calls `isCharacterInCurrentRoom(queryClient, shownId)` and, when `!inRoom`, sets `restoreCheckedRef.current = true`, best-effort calls `forgetPlayerCharacterId().catch(() => undefined)`, and calls `await setCharacterIdRef.current(null, { ignoreBlocker: true })`. |
| E8 | `L250–255` | `[characterId]` | Clear restoring flag on selection | When `characterId` becomes non-null, immediately sets `restoreCheckedRef.current = true` and `isRestoringCharacter = false`. |
| E9 | `L257–276` | `[character?.id, character?.updatedAt]` | Card-change broadcast | Compares against `lastCardPulseRef`; when `updatedAt` advances for the **same** `characterId`, broadcasts `announceCharacterCardChanged(characterId)` so GM cards refresh. |

### User-Initiated Transitions

- **Roll from picker (`handleRoomRoll`, `L286–318`):** closes picker, clears `rollError`, reads `currentRoomActor()`, calls `generateNew(classId, { replace: !isAuthenticated, obrRoomId, obrPlayerId, classless })`. On `PARTY_FULL` sets `rollError`; on `CLASS_NOT_AVAILABLE` / `CLASSLESS_NOT_AVAILABLE` reopens `ObrRollPicker` (`setRollPickerOpen(true)`).
- **Forge (`handleForge`, `L319–339`):** requires `roomActor`; launches `/obr-open?to=forge&obrRoom=...&obrPlayer=...` via `openObrSessionTab`; sets `forgeError` on failure.
- **Sign in (`handleSignIn`, `L341–356`):** calls `useObrSession().signIn()` (popup + code handoff); maps `popup-blocked` vs generic failure into `signInError`.
- **Pick existing scvm (`L402–411`, `player-authed-empty` only):** `rememberPlayerCharacterId(id)` -> `setCharacterId(id)`; sets `rollError` on failure.

```mermaid
stateDiagram-v2
    [*] --> unavailable: !owlbear.isAvailable || !obrref
    [*] --> checking_role: owlbear available & obrref present
    checking_role --> gm: role === "GM"
    checking_role --> player_loading: role === "PLAYER" && !character

    player_loading --> player_sheet: restore/claim or selection yields character
    player_loading --> player_authed_empty: restore finished, !character, isAuthenticated
    player_loading --> player_guest_empty: restore finished, !character, !isAuthenticated

    player_guest_empty --> player_authed_empty: signIn() succeeds
    player_guest_empty --> player_sheet: roll / forge+focus / roster assignment
    player_authed_empty --> player_sheet: pick / roll / forge+focus / roster assignment

    player_sheet --> player_authed_empty: GM removes scvm (ignoreBlocker) & isAuthenticated
    player_sheet --> player_guest_empty: GM removes scvm (ignoreBlocker) & !isAuthenticated
```

---

## 4. Non-Negotiable Invariants & Existing Test Pins

Every behavior below is pinned by existing browser/unit suites and must survive the follow-up render-tree refactor unchanged:

1. **Role & availability gating:**
   - Opened outside Owlbear / missing `obrref` -> `<ObrUnavailableState />` (`ObrCharacterRoute.test.tsx:1052`).
   - Pending `role === null` -> role spinner, never flashes player UI (`ObrCharacterRoute.test.tsx:1042`).
   - GM role -> `<ObrGmView />` with `party`/`enemies` tabs, room promotion, invite copy, roster refresh (`ObrCharacterRoute.test.tsx:500–695`).
2. **Restore, claim, and focus/roster pickup:**
   - Restores bound scvm from metadata on mount/refresh (`ObrCharacterRoute.test.tsx:802`).
   - Claims GM-assigned scvm before selecting it (`ObrCharacterRoute.test.tsx:815`).
   - Retries assignment restore on roster broadcast when no scvm is shown (`ObrCharacterRoute.test.tsx:843`).
   - Does **not** recreate a removed room binding merely by reopening an owned sheet (`ObrCharacterRoute.test.tsx:947`).
3. **Forced removal bypasses the save navigation blocker:**
   - When `onRosterChanged` confirms `!inRoom`, `restoreCheckedRef.current = true` runs before clearing so stale metadata cannot immediately re-select the removed scvm (`ObrCharacterRoute.test.tsx:882`).
   - Still drops the removed scvm even if `forgetPlayerCharacterId()` rejects (`ObrCharacterRoute.test.tsx:907`).
   - Calls `setCharacterId(null, { ignoreBlocker: true })` (`L241`) so queued unsaved edits do not hold the removed id in the URL (pinned by `useCharacterNavigationGuard.test.ts` in open PR #103 / RPG-396, not yet merged to `dev`).
   - Keeps the scvm if `isCharacterInCurrentRoom` confirms it is still in the room (`ObrCharacterRoute.test.tsx:925`).
4. **Session expiry & save recovery in both sheet and empty states:**
   - `<ObrSaveRecovery />` renders in `player-sheet` (popup sign-in + resends same `saveId`, `ObrSaveRecovery.test.tsx:61`) **and** in `player-guest-empty` when session expires with no scvm selected (`ObrCharacterRoute.test.tsx:771`, RPG-391).
5. **Roll picker, guest fallback, and toolbar gating:**
   - Room-scoped roll picker preserves explicit `Classless` vs `Random`, handles `PARTY_FULL`, and reopens on `CLASS_NOT_AVAILABLE` / `CLASSLESS_NOT_AVAILABLE` (`ObrCharacterRoute.test.tsx:709, 732, 785`).
   - Guest rolling stays usable after cancelling sign-in popup (`ObrCharacterRoute.test.tsx:750`).
   - `<ObrOpenInScvmrackButton>` only renders when `isAuthenticated` (`ObrCharacterRoute.test.tsx:955`); `<ObrTokenBar>` tracks token selection/rebinding (`ObrCharacterRoute.test.tsx:971, 992, 1017`).
6. **Live card refresh broadcast:**
   - Same `characterId` with advancing `updatedAt` calls `announceCharacterCardChanged` (`ObrCharacterRoute.test.tsx:1069`); initial load or switching character IDs does not spuriously broadcast.

---

## 5. Gaps & Hazards Found During Mapping

Flagged explicitly for the follow-up cleanup ticket (do **not** silently change behavior without deciding each):

1. **Silent errors in `player-authed-empty` only (`L399–416`):** `onPick` sets `rollError` on failure (`L407`), `handleForge` sets `forgeError` (`L332`), and `handleRoomRoll` sets `rollError` (`L299, L314`). While `player-sheet` already renders `rollError` (`L390`), `<ErrorText>` for `rollError` and `forgeError` is omitted in the `player-authed-empty` branch (`L399–416`) and only rendered in `player-guest-empty` (`L442–444`). Track showing these errors in `player-authed-empty` as a **separate behavior fix**, not bundled into the render-only split.
2. **STD-002 violation:** `ObrCharacterRoute.tsx` defines two components (`ObrCharacterRoute` and `ObrPlayerCharacterRoute`) in one file and embeds a 90-line nested ternary (`L360–449`).
3. **9 `useEffect`s mixing binding lifecycle with UI state:** Effects E2–E8 coordinate one concern (Owlbear player-character binding sync & forced removal) through 4 mutable refs (`restoreCheckedRef`, `restoreInFlightRef`, `restoreAssignedCharacterRef`, `setCharacterIdRef`/`characterIdRef`). Extracting that lifecycle into a dedicated hook (`useObrPlayerCharacterSync`) isolates the ref dance from presentation.

---

## 6. Recommended Follow-Up Ticket Shape (Render-Tree Cleanup)

Once this spike is reviewed, open a focused refactor ticket pointing at this document:

1. **Extract binding sync hook:** move effects E1–E8 (`roomActor`, metadata restore + claim, focus refresh, and roster removal with `ignoreBlocker: true`) into `frontend/src/obr/useObrPlayerCharacterSync.ts` with direct unit tests for its ref/race guards. Leave E9 (`announceCharacterCardChanged` on `character?.updatedAt`) outside the binding-sync hook — it observes sheet updates rather than binding transitions (keep it on the sheet view or its own tiny sheet-pulse hook).
2. **One component per file (STD-002):**
   - `ObrCharacterRoute.tsx`: top-level availability + role gate (`unavailable` / `checking-role` / `gm` / `player`).
   - `ObrPlayerRoute.tsx`: derives a flat discriminated union `PlayerScreenState` (`loading` | `sheet` | `authed-empty` | `guest-empty`) and dispatches with a `switch` (no nested JSX ternary), keeping `<ObrRollPicker />` mounted outside the `loading` early return.
   - `ObrPlayerSheetView.tsx`: `<PlayerSheetShell>`, toolbar, `<ObrSaveRecovery />`, `<CharacterSheet>`, and `rollError` (plus E9's `updatedAt` card pulse).
   - `ObrPlayerEmptyView.tsx`: `<Centered><Panel>`, `<BrandTitle>`, `<ObrSaveRecovery />`, and either `<ObrAuthedPicker />` or guest actions + sign-in code + error display (keeping current error rendering intact in the render-only split; file a separate behavior-fix ticket for `player-authed-empty` errors).
3. **Verification:** `ObrCharacterRoute.test.tsx`, `ObrSaveRecovery.test.tsx`, `ObrSheet.test.tsx`, `useCharacterNavigationGuard.test.ts` (once PR #103 lands), `tsc`, `eslint`, and `npm run doctor`.
