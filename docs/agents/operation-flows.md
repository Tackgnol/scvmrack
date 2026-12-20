# From a screen to a committed write

[HTTP index](operation-index.md) · [Domain glossary](../../CONTEXT.md) · [Versioning decision](../adr/0001-custom-class-versioning.md) · [Owlbear screen map](../owlbear-character-route-screen-states.md)

This guide follows the RPG-416 review stack. Start at the operation below and use the index for the exact route declaration and client request. See [entry points and regression tests](#entry-points-and-regression-tests) for the corresponding checks.

| When investigating… | Start here | Source of truth after success |
|---|---|---|
| A session changed | [Bootstrap and transfer](#bootstrap-and-transfer) | Session user and character owner in the database |
| A class choice disappeared | [Creation](#creation) | Current scope's pool, then the created sheet |
| A save vanished or repeated | [Sheet edits](#sheet-edits) | PATCH response plus still-pending edits |
| An improvement went stale | [Getting Better](#getting-better) | Active preview until apply returns the sheet |
| A discarded draft reappeared | [Custom Classes](#custom-classes) | Stored draft revision and the list query |
| A player sees the wrong choices | [Party Class Pool](#party-class-pool) | Lineages selected by the GM and current availability |
| A roster missed a change | [Membership and live updates](#membership-and-live-updates) | Party membership, then refreshed read models |
| The panel and sheet disagree | [Owlbear](#owlbear) | Room participation and the selected sheet have separate lifetimes |

## Bootstrap and transfer

[useAuth](../../frontend/src/hooks/useAuth.ts) reads `authKeys.session()` through [fetchSession](../../frontend/src/auth/index.ts). A settled empty session on a screen that allows bootstrap enables `["auth","anonymous-bootstrap"]`. An expired session or a failed lookup does not count as an empty session. `bootstrapAnonymousSession` shares concurrent work. After a successful anonymous sign-in it polls the session read rather than minting another identity. The result populates `authKeys.session()`. The [API middleware](../../frontend/src/api/index.ts) obtains a CSRF token for app writes. Embedded and tab sessions can carry additional headers.

| Entry | Write and response | Reconciliation and failure |
|---|---|---|
| Browser sign-in through `loginUrl` | Logto returns to the shared-auth callback. [linkAnonymousAccount](../../backend/src/services/account-link-service.ts) skips equal IDs and delegates the ownership transfer to [accountLinkRepository](../../backend/src/repositories/account-link-repository.ts). A failed transfer rejects the callback. | [synchronizeOwnershipScope](../../frontend/src/auth/ownershipScope.ts) ignores an unresolved user, records the first resolved identity and on change clears the remembered selection and resets non-auth queries. The [callback reporter](../../backend/src/plugins/auth-error-reporting.ts) observes failed redirects. |
| Owlbear player signs in | [useObrSession](../../frontend/src/obr/useObrSession.ts) starts `signInViaObrPopup`. [useObrApproval](../../frontend/src/hooks/useObrApproval.ts) inspects `authKeys.obrHandoff(handoffId)` for approval. Shared auth redeems the handoff. | Confirm tab session, clear redirect state, invalidate session, `obrKeys.all` and `partyKeys.obrRooms()`. Abort on cancellation. Identity mismatch or a changed token on failure triggers session discard. |
| Player opens the full sheet | [useOpenInScvmrack](../../frontend/src/obr/useOpenInScvmrack.ts) starts a tab exchange. [useObrOpen](../../frontend/src/hooks/useObrOpen.ts) checks the receiving session against the transferred user. | Refresh the session after acceptance. A different account requires explicit reconciliation. A tab exchange does not by itself transfer a character. |
| Claim code versus Owlbear assignment | The [shared-auth persistence adapter](../../backend/src/repositories/shared-auth-persistence.ts) reads and updates characters and stores claim codes. The [room assignment service](../../backend/src/services/obr-assignment-service.ts) instead resolves a specific player binding in a room transaction. | Code issue and redemption have no direct SPA call. For panel restoration see [Owlbear](#owlbear). |

## Creation

[CharacterCreatePage](../../frontend/src/pages/CharacterCreatePage.tsx) supplies standalone or room scope. [JoinForgePage](../../frontend/src/pages/JoinForgePage.tsx) supplies an invite. Both mount [ForgeFlow](../../frontend/src/components/organisms/character-create/ForgeFlow.tsx). [ClassGate](../../frontend/src/components/organisms/character-create/ClassGate.tsx) loads GET `/api/characters/classes` under `["characters","classes",locale,scope.kind,scopeId]`. It hides cached choices pending a fresh result. A paused query shows the offline warning and resumes on reconnect. An active request has a ten-second timeout and manual Retry.

1. [useCharacterDraft](../../frontend/src/hooks/useCharacterDraft.ts) owns the draft, preview, roll state and scoped `scvmrack.character-draft` session storage. [draft.ts](../../frontend/src/api/draft.ts) posts to `/draft` or `/draft/reroll/:section` under `/api/characters`. The [draft service](../../backend/src/services/character-draft-service.ts) resolves the pool, derives the rolls and hydrates a preview. Persisted seeds can rebuild it. There is no saved character yet.
2. Confirmation calls `confirmDraft`. A direct random roll uses [useCharacterRepository](../../frontend/src/hooks/useCharacterRepository.ts). Both reach POST `/api/characters/new` → [generate](../../backend/src/services/character-service.ts) → `resolveForgeDestination`, access checks, [generation](../../backend/src/services/character-generation.ts) and `persistForgedCharacter`. [rollInputsRepository](../../backend/src/repositories/roll-inputs-repository.ts) supplies tables.
3. The server returns a hydrated sheet with HTTP 201. Confirmation clears storage and refreshes the party detail when present before calling the page callback. [useCurrentCharacter](../../frontend/src/hooks/useCurrentCharacter.ts) seeds the detail and marks lists stale on adoption. The room page shows completion so the panel can restore its binding. A class or classless choice removed during reroll or confirmation returns the player to the gate. Other failures surface on the draft.

| Destination | Pool | Persistence |
|---|---|---|
| Solo | Book | Insert via [characterRepository](../../backend/src/repositories/character-repository.ts), then best-effort guest pruning |
| Unattached room | Book | Insert with binding and guest replacement inside a room-scoped transaction |
| Invite | Attached party | Requires a draft. [takeSeat](../../backend/src/services/party-membership.ts) checks ownership and capacity and creates the seated character |
| Attached room | Attached party | Roll or draft. Seat and binding are written together |

## Sheet edits

[useCharacterEditor](../../frontend/src/hooks/useCharacterEditor.ts) owns the one-second debounce, batch, in-flight request and pending edits. [characterCache](../../frontend/src/api/characterCache.ts) names the detail with `characterDetailKey(id, locale)`. `characterRosterKey()` and `ownedCharactersKey` represent different lists. A list refresh cannot acknowledge a save.

```mermaid
sequenceDiagram
    actor Player
    participant E as useCharacterEditor
    participant C as Query cache
    participant S as Character service
    participant R as Character repository
    Player->>E: Edit A
    E->>C: Apply A optimistically
    E->>S: PATCH A with saveId X
    Player->>E: Edit B while A is in flight
    E->>C: Apply B and keep it queued
    S->>R: Commit A and receipt X together
    R-->>S: saved
    S--xE: Hydrated response lost
    E->>S: Retry identical A with X
    S->>R: Check receipt X
    R-->>S: replayed
    S-->>E: Current sheet without repeating the write
    E->>C: Drop A, overlay B on returned sheet
    E->>S: PATCH B with a new saveId
```

Previously the sheet loader read catalogs while calculating modifiers. Now [getCharacterFull](../../backend/src/services/get-character-full.ts) returns null for a missing saved row. Reads, PATCH replies and Getting Better use the same loader. Drafts supply their own row to `hydrateCharacterRow` without a character lookup. The service batches inventory, ability tables, pinned class and modifier reads in parallel, loads localized text and requests only missing modifier labels. [Sheet assembly](../../backend/src/lib/sheet-assembly.ts) normalizes stored and PATCH inputs, resolves inventory and abilities, calculates encumbrance and difficulty ratings and preserves authored labels. A failed batch rejects hydration and the caller maps the failure. See `get-character-full.test.ts` and `useCharacterEditor.test.ts`.

[PATCH](../../backend/src/routes/characters/index.ts#L386) → `createCharacterService.update` → [characterRepository.update](../../backend/src/repositories/character-repository.ts#L199). The transaction checks the expected version when supplied. A replay skips the second [party announcement](../../backend/src/services/character-events.ts). [getCharacterFull](../../backend/src/services/get-character-full.ts) returns the localized sheet. The editor marks other locales stale, protects a newer cached copy when the queue is empty and avoids a competing detail GET on ordinary success.

- Network or 5xx failures retain the exact request through bounded retries and manual Retry. A 401 holds it for explicit recovery. A 429 does not enter the automatic retry loop.
- A 409 clears and halts the queue before marking the detail stale. Replaying a positional edit against reordered inventory would change the wrong item. A 404 also halts and clears. [Navigation](../../frontend/src/router/useCharacterNavigationGuard.ts) uses `flushBeforeLeaving`. Unmount flushes the debounce.
- [Editor tests](../../frontend/test/unit/hooks/useCharacterEditor.test.ts) exercise lost-response replay, mid-flight edits, reordered inventory and a failed navigation flush. [RPG-311](https://linear.app/rpgtoolsco/issue/RPG-311) tracks queue ownership.

## Getting Better

[CharacterSheet](../../frontend/src/components/organisms/CharacterSheet.tsx) opens [useGettingBetterPreview](../../frontend/src/hooks/useGettingBetterPreview.ts). Three [mutations](../../frontend/src/api/characterImprovement.ts) under `/api/characters/:id/improvements` call [character-improvement-service](../../backend/src/services/character-improvement-service.ts). The working draft, dirty sections and conflict flag are local to the hook. There is no separate preview query key.

| Action | Server | Screen |
|---|---|---|
| Preview | `getOrCreatePreview` checks owner or matching room binding and loads or creates the active preview | Retain preview ID and editable copy |
| Reroll | `rerollSection` updates the active rolled draft through [characterImprovementRepository](../../backend/src/repositories/character-improvement-repository.ts) | Confirm replacing dirty data, merge the returned section or replace all |
| Apply | Validate the active draft and progress, compute changes, recheck access and commit via `applyInTransaction`. Hydrate and publish character updates | `writeCharacter` replaces the localized detail, list keys go stale and the panel closes |

A stale preview yields 409 and sets `staleConflict`. Lost binding access can yield 403. A missing preview yields 404. The panel surfaces failures without treating them as successful sheet writes.

## Custom Classes

[ClassesPage](../../frontend/src/pages/ClassesPage.tsx) renders [MyClasses](../../frontend/src/components/templates/MyClasses/MyClasses.tsx) inside the same [account boundary](../../frontend/src/components/templates/ClassAccess/ClassAccess.tsx) as the creator. A failed or paused first session check offers a retry. The [auth owner check](../../frontend/src/auth/sessionOwner.ts) also guards late writes against session expiry and account changes. Once authenticated, [useMyClasses](../../frontend/src/features/classes/useClassQueries.ts) starts the localized list and drafts in parallel. The public detail screen and report form share a localized lookup through `useClassDetail` and `useClassReference`. The report form skips invalid references and disables automatic retries. [classKeys.ts](../../frontend/src/features/classes/classKeys.ts) defines `one(id)` for editing, `detail(id,locale)` for reading and `draft(id)` for the stored draft. The [class controller](../../backend/src/routes/classes/index.ts) delegates to [custom-class-service](../../backend/src/services/custom-class-service.ts) and [customClassRepository](../../backend/src/repositories/custom-class-repository.ts). Drafts are server records. The seed bundle in character creation has a different lifetime.

### Autosave and three ways to discard

[useDraftAutosave](../../frontend/src/features/classes/useDraftAutosave.ts) waits one second after an edit. `persist` posts a new record or puts a revision to `/api/classes/drafts/:draftId`. `saveDraft` checks the author and draft constraints. Success advances the saved revision. Edits arriving during a write trigger another save. On conflict the user can load newer data or keep their version. If Keep mine fails offline, the same editor revision retries with force. A later edit uses normal revision checks. A refused write and an offline write both preserve a browser copy, but only the offline path schedules a retry.

```mermaid
sequenceDiagram
    actor GM
    participant H as useDraftAutosave
    participant S as Custom Class service
    participant Q as Query cache
    GM->>H: Edit a new class
    H->>S: POST draft
    GM->>H: Discard before POST resolves
    H->>H: Mark discarding and await pending write
    S-->>H: Stored draft with ID
    H->>S: DELETE returned ID
    alt Delete succeeded
        S-->>H: Deleted
        H->>Q: Evict detail and refresh the exact list
        alt Refresh succeeded
            H-->>GM: Exit discarded draft if still on this visit
        else Refresh failed
            H-->>GM: Offer list-only retry
        end
    else Delete failed
        H->>H: Restore revision and retain saved record
        H-->>GM: Surface failure
    end
```

[My classes](../../frontend/src/components/organisms/classes/RemovalDialog/RemovalDialog.tsx), the [saved class prompt](../../frontend/src/components/organisms/class-creator/SavedClassCreator/SavedClassCreator.tsx) and the [editor](../../frontend/src/components/organisms/class-creator/ClassCreator/ClassCreator.tsx) use [useDiscardClassDraft](../../frontend/src/features/classes/useDiscardClassDraft.ts). The page supplies navigation callbacks. Removing a class uses a separate mutation. Deleting an unused saved class can leave a standalone draft. Archiving retains the lineage. Only an explicit discard removes that private work.

- The DELETE route passes the session and draft ID to `deleteDraft`. The service rejects a missing or anonymous GM (401). One repository DELETE matches both owner and ID. A match returns 204, a miss returns 404 even for another owner, and an unexpected storage failure returns 500 (`CLASS_DRAFT_DELETE_FAILED`).
- The editor waits for its pending write and uses the returned ID. While discarding, the timer, queued edits and unmount flush cannot start another write. A stale revision must be resolved first. A 429 stops automatic retries of that revision.
- A failed DELETE leaves the server record and local recovery copy available for another attempt. Autosave resumes any queued edit against the latest returned revision. A 404 with `DRAFT_NOT_FOUND` means the draft is already gone. If the session expires during a write, the last edit of an existing draft is kept against the server revision. Reopening restores it only if the revision still matches. A first POST that never returned an ID has no server record to attach a recovery copy to.
- After DELETE commits, the operation clears the browser copy, removes the exact detail, cancels an outstanding list read and filters that draft from the cached list. The editor resets its content and undo history before the operation invalidates the exact list and awaits active readers. A failed refresh offers a list-only retry or Close. Class details, other draft details and creation permission stay untouched.
- The [creator visit](../../frontend/src/features/classes/useClassCreatorVisit.ts) keeps its initial editor input while the consumed query is removed. A failed background class read shows a warning while the editor keeps its current data and history. Only the still-mounted visit leaves the consumed URL after a successful refresh or explicit dismissal. A stale completion cannot navigate away from another draft.

[Autosave tests](../../frontend/test/unit/classCreator/useDraftAutosave.test.ts) cover write ordering and recovery. [Navigation tests](../../frontend/test/browser/pages/ClassManagementNavigation.test.tsx) check the prompt, cache and URL after deferred requests settle.

### Catalog reads

Previously the language rules fetched their own rows. Now the [translation service](../../backend/src/services/class-translations.ts) loads one batch for class lists and pools. [Selection](../../backend/src/lib/class-translations.ts) keeps the input order, prefers the requested locale, then the authored language if the class lacks that locale, then the stored name or a null description. Sheets and improvements request only missing keys on the second pass. Catalog errors propagate to the calling operation without a partial result.

### Save and publication

The PUT route passes the session, class ID, draft and optional draft ID to `update`. After validation and owner, latest, takedown and archive checks, `saveAsCurrent` locks the lineage then the version and rechecks takedown. A played or reported version forks. New rolls follow the latest version and existing sheets keep their IDs. An unused, unreported version changes in place. Pruning runs in the same transaction. A rollback skips cleanup.

Both POST and PUT call `finishSave` **after commit**. It reloads the version, clears linked drafts for both IDs on PUT, then discards the supplied draft if present. All deletes are owner-scoped. A missing draft is harmless. An unexpected reload or cleanup error stops the sequence and returns 500 (`CLASS_SAVE_FAILED`). The version and earlier deletes remain committed. The client skips success reconciliation, so check the saved class before retrying.

[Class actions](../../frontend/src/features/classes/useClassActions.ts) call the typed client. A confirmed write schedules active readers to refresh and marks inactive ones stale. A failed refresh never repeats the write. Failed mutations leave the UI open for correction or retry. Late saves check the current account before writing any data. Only a mounted editor with no newer edits navigates.

| Operation | Cache and UI effects |
|---|---|
| Save | Cancel an old read for the returned ID and seed its editor cache from the response before navigation. Refresh localized lists, public details for the input and returned IDs, and Party Class Pools. Autosave handles the consumed draft and any late first write. |
| Publish or republish | [PublishDialog](../../frontend/src/components/organisms/classes/PublishDialog/PublishDialog.tsx) asks for first-time consent. My classes can republish directly. Both use the same command and refresh localized lists, public details for that class and Party Class Pools. |
| Unpublish | Refresh the same readers as publication. The server removes the lineage from affected pools. |
| Archive or restore | Also refresh the saved class so the editor sees the new status. Permanent removal evicts the affected editor and localized details. The cache clears the class ID on surviving edits before refreshing the exact draft list. They count toward the three-draft limit even if the refresh fails. |
| Test roll, dispute or creation restriction | A test roll returns a preview for its input revision. A dispute refreshes the moderation queue. A restriction decision refreshes the selected GM’s moderation lookup. Offline submissions surface a failure and keep the form editable. Reconnecting does not replay the write. |

Under [ADR 0001](../adr/0001-custom-class-versioning.md), `saveAsCurrent` can update an unused version in place. Played or moderation-retained versions keep their IDs when an edit creates a new version. [QueryClient tests](../../frontend/test/unit/classCreator/useClassActions.test.ts) cover both outcomes and verify that unrelated classes, drafts and creation permission remain untouched.

## Party Class Pool

A GM changes [ClassPoolPanel](../../frontend/src/components/organisms/class-pool/ClassPoolPanel/ClassPoolPanel.tsx). [useClassPool](../../frontend/src/hooks/useClassPool.ts) reads `["party",partyId,"class-pool",locale]`. It serializes switches per party, cancels the outstanding read and applies `applyPoolSwitch` optimistically. The [client](../../frontend/src/api/classPool.ts) sends PUT for a lineage or the classless switch.

[Party routes](../../backend/src/routes/parties/index.ts#L449) → [party-class-pool-service](../../backend/src/services/party-class-pool-service.ts) checks management and availability → [classPoolRepository](../../backend/src/repositories/class-pool-repository.ts) writes `setLineage` or `setClassless`. The response is a localized `ClassPoolView`. Success overlays other pending switches on that view. Failure reverses the failed switch and invalidates the pool. The player gate uses its own key and `resolvePartyClassPool` for book, invite or room scope.

## Membership and live updates

[useJoinPartyFlow](../../frontend/src/features/party/useJoinPartyFlow.ts) reads the invite and eligible sheets. [usePartyManagement](../../frontend/src/features/party/usePartyManagement.ts) owns the GM detail and subscription. [usePartyCharacterMembership](../../frontend/src/features/party/usePartyCharacterMembership.ts) waits for settled auth and fresh evidence of loss. It clears only the matching party ID before the page leaves the party URL. An offline failure leaves membership intact and offers retry. [usePartyRepository](../../frontend/src/hooks/usePartyRepository.ts) and [party.ts](../../frontend/src/api/party.ts) handle mutations. [party-service](../../backend/src/services/party-service.ts) reads [partyRepository](../../backend/src/repositories/party-repository.ts) and coordinates seat changes with [party-membership](../../backend/src/services/party-membership.ts).

| Actor | Change | Response and recovery |
|---|---|---|
| GM | Create, promote a room, or attach a room | Store detail and invalidate the list. Promote and attach populate `partyKeys.obrRoom(roomId)`. Attach fetches detail after the write. `useObrRoomParty` can also promote via a query |
| Player | Join by invite or replace a member | `takeSeat` uses [inParty](../../backend/src/repositories/party-membership-repository.ts) and counts seats after accounting for a freed seat. Owner and capacity checks can refuse the write. Successful joins and replacements refresh detail, roster and class usage for this party in every locale |
| GM kicks or player leaves from the web app | Ordinary removal gives up the seat. A room-backed removal goes through the room participation service | On success, `useKickPartyMember` and `useLeaveParty` refresh detail, roster and class usage for this party in every locale. Leave also refreshes `["party","join","characters"]`. Rejected requests do not run the success callbacks |

### Stream reconnect

```mermaid
sequenceDiagram
    participant H as usePartyStream
    participant R as Party route
    participant S as Party service
    participant B as Party bus
    participant Q as Query cache
    H->>R: GET party stream with session
    R->>S: openStream(session, id)
    S-->>R: Authorized viewer and own member ID, if any
    R->>B: Subscribe and take presence snapshot
    R-->>H: SSE open and snapshot
    H->>Q: Invalidate roster and detail
    B-->>R: character.updated
    R-->>H: Character ID and fields
    H->>Q: Mark member stale
    R--xH: Connection drops
    R->>B: Unsubscribe and release presence
    H->>R: Reopen after transport failure
    R->>S: Recheck access and membership
    alt Accepted
        R->>B: Subscribe again
        R-->>H: New stream and presence snapshot
        H->>Q: Refresh roster and detail again
        H->>H: Notify onReconnected
    else Fatal open response
        H->>H: Stop reconnecting
    end
```

[The stream handler](../../backend/src/routes/parties/index.ts#L322) calls `openStream` before taking over the response. The repository reads the owner and ordered member identifiers once. The service denies strangers and selects the owned member for player presence. The route writes a heartbeat every 25 seconds and cleans up subscriptions and presence on disconnect. The [party bus](../../backend/src/plugins/party-bus.ts) is process-local. Recovery relies on fresh reads and a presence snapshot. There is no durable event replay here.

[usePartyStream](../../frontend/src/hooks/usePartyStream.ts) opens a credentialed fetch stream. A transport error or unexpected end of stream permits reconnect. An unsuccessful or wrong-content-type open stops it. `party.closed` aborts. Join, leave and kick events refresh the roster and affected detail. Link rotation refreshes roster data. Presence changes update local state. [Stream tests](../../frontend/test/unit/hooks/usePartyStream.test.ts) distinguish first open from reopen, assert fatal opens stop, and verify that the generic hook leaves Owlbear keys to consumers.

### Event-to-cache ownership matrix

| Event or trigger | Owner / source | Target query keys | Locale scope | Refresh policy | Cleanup and concurrency guards |
|---|---|---|---|---|---|
| Stream open (initial `onopen`) | `usePartyStream` | `partyKeys.roster()`, `partyKeys.detail(partyId)`; OBR consumer: `obrKeys.roomCards(roomId)`, `obrKeys.participation(roomId)` | Locale-neutral (party/participation); active locale (OBR cards) | Explicit invalidation + `onChanged`/`onRosterChanged` | Duplicate `onopen` while already open is ignored; aborted/prior-party/prior-account callbacks are discarded |
| Stream reconnect (`onopen` after disconnect) | `usePartyStream` | `partyKeys.roster()`, `partyKeys.detail(partyId)`, `classPoolKeys.forParty(partyId)`, member details via `markCharacterRemoteUpdate`; OBR consumer: `obrKeys.roomCards(roomId)`, `obrKeys.participation(roomId)` | All locales for member details and class pool | Explicit invalidation for roster/detail and idle member details; stale-on-next-read (`refetchType: 'none'`) for any character with active editor edits | Deduplicated member IDs from cached party detail + `memberIds`; single reconnect pass per drop |
| `character.updated` | `usePartyStream` | Character detail (`['get','/api/characters/{id}',...]`) via `markCharacterRemoteUpdate`; OBR consumer: `obrKeys.roomCards(roomId)` via `onChanged` | Every locale (`en`, `pl`) | Active refetch when idle; stale-on-next-read (`refetchType: 'none'`) while `useCharacterEditor` holds queued or in-flight patches | Never invalidates `partyKeys.detail`, `partyKeys.roster()`, or `obrKeys.participation(roomId)` |
| `character.joined` / `character.left` / `character.kicked` | `usePartyStream` | `partyKeys.roster()`, `partyKeys.detail(partyId)`, `classPoolKeys.forParty(partyId)`, affected character detail; OBR consumer: `obrKeys.roomCards(roomId)`, `obrKeys.participation(roomId)` | All locales for affected character and class pool | Explicit invalidation (respecting active editor guard for character detail) | Ignored if stream is aborted or switched; confirmed membership remains server-owned |
| `party.linkRotated` | `usePartyStream` | `partyKeys.roster()`, `partyKeys.detail(partyId)`; OBR consumer: `obrKeys.roomCards(roomId)`, `obrKeys.participation(roomId)` | Locale-neutral | Explicit invalidation | Does not invalidate character details |
| `party.closed` | `usePartyStream` | `partyKeys.roster()`, `partyKeys.detail(partyId)`; OBR consumer: `obrKeys.roomCards(roomId)`, `obrKeys.participation(roomId)` | Locale-neutral | Explicit invalidation + `onClosed`, then abort stream | Marks stream `closed` and aborts so no reconnect loop starts |
| Room switch / reassignment | `useObrRosterCards` + `usePartyStream` | `obrKeys.participation(roomId)`, `obrKeys.bindings(roomId)`, `obrKeys.roomCards(roomId)` | Active locale for card sets | Prior room's stream aborts on `roomId`/`partyId` change; stale in-flight mutations/cleanups and stream callbacks for the prior room are discarded | Each room visit has its own identity, even after switching back. Leaving a room clears transient action and cleanup state. |
| Confirmed membership loss | `usePartyCharacterMembership` → `clearStalePartyMembership` | Cached `characterDetailKey(characterId, locale)` across `en` and `pl` | All cached locales | Clears `partyId` to `null` only when `cached.partyId === expectedPartyId`; never refetches | Wait for settled auth and a fresh response for this visit. A 404 or an exact-party roster missing the character confirms loss. Ignore pending auth, transient errors and stale responses. |

Each mounted GM management view, player sheet pill or authorized Owlbear roster owns one stream. Tabs subscribe independently. A change of account, tab credentials, party, active player sheet or Owlbear room retires the previous stream. A duplicate open does nothing. Only a drop followed by an open triggers reconnect work.

The shared editor registers a read of its live queues with the character cache for its QueryClient. Enqueuing a patch cancels an older GET before writing optimistically. A remote notification while saving leaves the PATCH response and conflict handling in charge of reconciliation. A different QueryClient can still refresh the same character independently.

## Owlbear

Use the [screen map](../owlbear-character-route-screen-states.md) for role selection and rendering. Room participation answers who is bound. The selected character query answers which sheet is visible.

| Actor | Request, service and persistence | Response, side effects and recovery |
|---|---|---|
| GM manages the roster | [useObrRosterCards](../../frontend/src/obr/useObrRosterCards.ts) reads [participation](../../frontend/src/api/roomParticipationQueries.ts) and card sets. [bindings.ts](../../backend/src/routes/obr/bindings.ts) sends player and token PUT or DELETE to [updateBinding](../../backend/src/services/room-participation-service.ts) in a [room transaction](../../backend/src/repositories/room-participation-repository.ts). | The SDK adapter rebuilds the bindings view from fresh participation. `onChanged` refreshes cards. `onRosterChanged` invalidates participation. [obrKeys](../../frontend/src/api/obrKeys.ts) separates rooms, card sets and participation. |
| Player returns or focuses the panel | [ObrCharacterRoute](../../frontend/src/components/obr/ObrCharacterRoute.tsx) restores player metadata. For a stored ID it attempts `claimAssignedObrCharacter` through [obrApiClient](../../frontend/src/obr/obrApiClient.ts). The assignment service reads the current binding and transfers ownership if necessary. | A successful claim writes the hydrated sheet to the locale cache and selects the returned ID. A failed claim can fall back to a stored owned sheet. Focus refresh checks the binding again. Guest pruning is best effort. Binding-based access to Getting Better does not itself call claim. |
| GM removes a player | POST participation remove → `createRoomParticipationService.remove` → `createPartyMembership.inRoom`. The transaction records the operation, binding cleanup and seat release. | The roster hook writes the returned participation snapshot. Clients listening to the party stream refresh class usage on the post-commit roster event. Cleanup is acknowledged separately. Repeating an operation can return current participation. The panel clears the removed selection without allowing queued edits to hold the URL. Ownership can survive removal. |

[Owlbear integration tests](../../backend/tests/integration-be/src/owlbear-table.integration.test.ts) cover atomic seat and binding removal, replay, deliberate rejoin, room-scoped updates, a full-sheet save after removal, and single-use handoff and exchange.

## Entry points and regression tests

Both the web app and standalone Owlbear entry mount [CoreProviders](../../frontend/src/CoreProviders.tsx). The [session route provider](../../frontend/src/router/SessionRouteProvider.tsx) observes history. The character provider creates one editor for that root. The header reads save status and the sheet reads display data through [narrow hooks](../../frontend/src/hooks/useCharacterStatus.ts). Neither stores another copy of the server response.

| Journey | Success and recovery | Regression tests |
|---|---|---|
| Session and account link | Reassign the anonymous owner's characters once. Propagate a failed transfer and discard mismatched handoffs. | [Link](../../backend/tests/unit-be/account-link-service.test.ts), [transfer](../../frontend/test/unit/obr/useObrOpen.test.tsx), [browser](../../backend/tests/e2e/tests/authed/obr-auth-lifecycle.spec.ts) |
| Creation and hydration | Resolve the class pool for the current scope. Hydrate only the selected version. Recheck a removed choice and retain recoverable drafts. | [Creation](../../backend/tests/unit-be/character-draft-service.test.ts), [EN and PL assembly](../../backend/tests/unit-be/sheet-assembly.test.ts) |
| Sheet and improvement | Flush before leaving. Keep failed edits available for recovery. A stale improvement cannot overwrite a newer sheet. | [Navigation](../../frontend/test/unit/hooks/useCharacterNavigationGuard.test.ts), [improvement](../../backend/tests/unit-be/character-improvement-service.test.ts) |
| Class save and party pool | Keep referenced versions under lock. Surface a failed cleanup after commit. Reject unavailable pool entries. | [Saves](../../backend/tests/unit-be/custom-class-service.test.ts), [pool](../../backend/tests/unit-be/party-class-pool-service.test.ts) |
| Stream and room | Authorize before takeover. Refetch on reconnect and ignore previous rooms. | [Authorization](../../backend/tests/unit-be/party-stream-service.test.ts), [membership](../../frontend/test/browser/pages/PartyCharacterPage.test.tsx), [room](../../frontend/test/unit/obr/useObrRosterCards.test.tsx) |
| Monitoring | Validate the project against the configured list before sending once. A refused envelope never reaches the adapter. | [Service](../../backend/tests/unit-be/monitoring-service.test.ts), [route](../../backend/tests/unit-be/tunnel-route.test.ts) |

[ADR 0002](../adr/0002-operation-ownership.md) · [Local dependency checks](architecture-check.md) · [RPG-416](https://linear.app/rpgtoolsco/issue/RPG-416)
