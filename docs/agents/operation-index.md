# HTTP operation index

Snapshot of [dev at a5cded1](https://github.com/Tackgnol/scvmrack/tree/a5cded13372a3b099d3909a1c2fad9b20fc83922), 15 December 2026. Start with the [flow diagrams and recovery rules](operation-flows.md). Each HTTP link opens the registration and each caller link opens a request site. The service column names the operation called inside that handler. Caller means a call site, not proof of traffic.

[app.ts](../../backend/src/app.ts) loads plugins first, mounts root health directly, then loads `routes` under `/api`. Folder names supply path prefixes. The party index registers enemies. The Owlbear index registers participation and bindings. `obr/config.ts` supplies options only. Collection URLs below omit the trailing slash. The index covers 80 declarations under `routes` and four additional first-party registrations. Framework-generated HEAD, OPTIONS and Swagger assets are outside that count.

At inventory time [no PRs were open](https://github.com/Tackgnol/scvmrack/pulls?q=is%3Apr+is%3Aopen+created%3A%3C%3D2026-12-15). The [24 merged PRs](https://github.com/Tackgnol/scvmrack/compare/fe052593...a5cded13) are already reflected here, including [binding-based improvements](https://github.com/Tackgnol/scvmrack/pull/107), [library moves](https://github.com/Tackgnol/scvmrack/pull/110) and [ClassGate](https://github.com/Tackgnol/scvmrack/pull/113).

### How to check coverage

Compare method and path pairs in [the generated schema](../../frontend/src/api/schema.ts) with the links below. Normalize placeholder names and trailing slashes first. At this revision all 81 schema pairs match. The remaining three registrations are the conditional monitoring tunnel and two test fixtures. Search for direct fetch calls, SDK adapters, OpenAPI hooks and the event stream before classifying a route as unused. An absent SPA caller is insufficient evidence to delete a public endpoint.

## Find a flow

- [Characters and Getting Better](#characters-and-getting-better) · [Custom Classes](#custom-classes) · [Equipment](#equipment)
- [Party and Class Pool](#party-and-class-pool) · [Owlbear](#owlbear) · [Enemies](#enemies)
- [Reports and moderation](#reports-and-moderation) · [Feedback](#feedback)
- [Shared auth](#shared-auth) · [Infrastructure and fixtures](#infrastructure-and-fixtures)

## Shared auth

[The plugin](../../backend/src/plugins/rpgtools-auth.ts) registers `@tackgnol/rpgtools-shared-auth` before the route tree. Its `/api/auth/*` handler dispatches provider endpoints. The table covers the app-facing entry points and explicitly configured adapters, separate from the 84 declarations.

| Request under `/api` | Caller or external actor | Owner |
|---|---|---|
| GET `csrf-token` | [API middleware](../../frontend/src/api/index.ts), feedback and monitoring transports | Shared-auth token endpoint |
| GET `auth/get-session`, POST `auth/sign-in/anonymous` and `auth/sign-out` | [Session client](../../frontend/src/auth/index.ts) | Shared-auth session store |
| GET `auth/oauth2/login/logto` → GET `auth/oauth2/callback/logto` | Browser redirect → external Logto callback | Shared auth, then `onLinkAccount` for account linking |
| POST `auth/obr-handoff/{register,inspect,approve,take,reject,cancel,redeem,publish}` | [Owlbear client](../../frontend/src/auth/obrAuthClient.ts), [approval page](../../frontend/src/pages/ObrAuthDonePage.tsx) and shared SDK | Shared-auth handoff lifecycle. SDK support does not imply the UI calls every variant |
| POST `auth/obr-exchange/{issue,redeem}` | [Open sheet](../../frontend/src/obr/useOpenInScvmrack.ts) and [receiving tab](../../frontend/src/pages/ObrOpenPage.tsx) via SDK | Shared-auth exchange |
| GET `me` | [ObrOpenPage](../../frontend/src/pages/ObrOpenPage.tsx#L56) via SDK `getSession` | Shared auth |
| POST `claim/issue` and `claim/redeem` | No direct SPA caller found | Plugin `db.character` and `db.claimCode` adapters. Separate from Owlbear assignment claim |

## Characters and Getting Better

`createCharacterService` handles sheet reads and writes. `createCharacterDraftService` handles catalog, draft and reroll. `createCharacterImprovementService` handles the three improvement operations.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`POST /api/characters/new`](../../backend/src/routes/characters/index.ts#L52) | `generate` | [draft.ts:129](../../frontend/src/api/draft.ts#L129), [useCharacterRepository.ts:58](../../frontend/src/hooks/useCharacterRepository.ts#L58) |
| [`POST /api/characters/draft`](../../backend/src/routes/characters/index.ts#L102) | `createDraft` | [draft.ts:90](../../frontend/src/api/draft.ts#L90) |
| [`POST /api/characters/draft/reroll/:section`](../../backend/src/routes/characters/index.ts#L143) | `rerollSection` | [draft.ts:110](../../frontend/src/api/draft.ts#L110) |
| [`GET /api/characters/classes`](../../backend/src/routes/characters/index.ts#L182) | `listClasses` | [draft.ts:146](../../frontend/src/api/draft.ts#L146) |
| [`GET /api/characters/count`](../../backend/src/routes/characters/index.ts#L212) | `count` | [Header.tsx:53](../../frontend/src/components/organisms/Header.tsx#L53) |
| [`GET /api/characters/:id`](../../backend/src/routes/characters/index.ts#L241) | `getById` | [useCharacterRepository.ts:27](../../frontend/src/hooks/useCharacterRepository.ts#L27) |
| [`POST /api/characters/:id/improvements/preview`](../../backend/src/routes/characters/index.ts#L278) | `getOrCreatePreview` | [characterImprovement.ts:18](../../frontend/src/api/characterImprovement.ts#L18) |
| [`POST /api/characters/:id/improvements/:improvementId/reroll/:section`](../../backend/src/routes/characters/index.ts#L311) | `rerollSection` | [characterImprovement.ts:35](../../frontend/src/api/characterImprovement.ts#L35) |
| [`POST /api/characters/:id/improvements/:improvementId/apply`](../../backend/src/routes/characters/index.ts#L350) | `apply` | [characterImprovement.ts:53](../../frontend/src/api/characterImprovement.ts#L53) |
| [`PATCH /api/characters/:id`](../../backend/src/routes/characters/index.ts#L386) | `update` | [useCharacterEditor.ts:100](../../frontend/src/hooks/useCharacterEditor.ts#L100) |
| [`GET /api/characters`](../../backend/src/routes/characters/index.ts#L432) | `list` | [useCharactersList.ts:37](../../frontend/src/hooks/useCharactersList.ts#L37) |
| [`DELETE /api/characters/:id`](../../backend/src/routes/characters/index.ts#L467) | `remove` | [useCharactersList.ts:45](../../frontend/src/hooks/useCharactersList.ts#L45) |

## Custom Classes

`createCustomClassService` handles authoring and reads. `own` checks creation bans and `dispute` belongs to moderation.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/classes/creation-ban`](../../backend/src/routes/classes/index.ts#L50) | `own` | [classes.ts:49](../../frontend/src/api/classes.ts#L49) |
| [`GET /api/classes/mine`](../../backend/src/routes/classes/index.ts#L69) | `listMine` | [classes.ts:54](../../frontend/src/api/classes.ts#L54) |
| [`GET /api/classes/drafts`](../../backend/src/routes/classes/index.ts#L97) | `listDrafts` | [classes.ts:72](../../frontend/src/api/classes.ts#L72) |
| [`POST /api/classes/drafts`](../../backend/src/routes/classes/index.ts#L122) | `saveDraft` | [classes.ts:80](../../frontend/src/api/classes.ts#L80) |
| [`GET /api/classes/drafts/:draftId`](../../backend/src/routes/classes/index.ts#L155) | `getDraft` | [classes.ts:76](../../frontend/src/api/classes.ts#L76) |
| [`PUT /api/classes/drafts/:draftId`](../../backend/src/routes/classes/index.ts#L184) | `saveDraft` | [classes.ts:90](../../frontend/src/api/classes.ts#L90) |
| [`DELETE /api/classes/drafts/:draftId`](../../backend/src/routes/classes/index.ts#L221) | `deleteDraft` | [classes.ts:99](../../frontend/src/api/classes.ts#L99) |
| [`POST /api/classes`](../../backend/src/routes/classes/index.ts#L249) | `create` | [classes.ts:110](../../frontend/src/api/classes.ts#L110) |
| [`POST /api/classes/test-roll`](../../backend/src/routes/classes/index.ts#L281) | `testRoll` | [classes.ts:145](../../frontend/src/api/classes.ts#L145) |
| [`GET /api/classes/details/:id`](../../backend/src/routes/classes/index.ts#L320) | `getDetail` | [classes.ts:65](../../frontend/src/api/classes.ts#L65) |
| [`POST /api/classes/:id/disputes`](../../backend/src/routes/classes/index.ts#L339) | `dispute` | [classes.ts:157](../../frontend/src/api/classes.ts#L157) |
| [`POST /api/classes/:id/publish`](../../backend/src/routes/classes/index.ts#L362) | `setVisibility` | [classes.ts:129](../../frontend/src/api/classes.ts#L129) |
| [`POST /api/classes/:id/unpublish`](../../backend/src/routes/classes/index.ts#L397) | `setVisibility` | [classes.ts:136](../../frontend/src/api/classes.ts#L136) |
| [`GET /api/classes/:id`](../../backend/src/routes/classes/index.ts#L429) | `get` | [classes.ts:60](../../frontend/src/api/classes.ts#L60) |
| [`PUT /api/classes/:id`](../../backend/src/routes/classes/index.ts#L459) | `update` | [classes.ts:111](../../frontend/src/api/classes.ts#L111) |
| [`DELETE /api/classes/:id`](../../backend/src/routes/classes/index.ts#L493) | `remove` | [classes.ts:118](../../frontend/src/api/classes.ts#L118) |
| [`POST /api/classes/:id/restore`](../../backend/src/routes/classes/index.ts#L530) | `restore` | [classes.ts:123](../../frontend/src/api/classes.ts#L123) |

## Equipment

`createEquipmentService` handles item lookup. Search and item selection have separate callers.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/equipment/search`](../../backend/src/routes/equipment/index.ts#L13) | `search` | [useEquipmentSearch.ts:56](../../frontend/src/hooks/useEquipmentSearch.ts#L56) |
| [`GET /api/equipment/:itemType/:id`](../../backend/src/routes/equipment/index.ts#L74) | `getItem` | [useOnHandSection.ts:69](../../frontend/src/hooks/useOnHandSection.ts#L69) |

## Party and Class Pool

`createPartyService` handles membership and party state. `createPartyClassPoolService` handles the three pool operations. The stream is SSE. `useObrRoomParty` calls POST promote from a query. Detach and disband have no direct calls in `frontend/src` outside generated declarations.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/parties/limits`](../../backend/src/routes/parties/index.ts#L51) | `maxMembers` | [party.ts:90](../../frontend/src/api/party.ts#L90) |
| [`POST /api/parties`](../../backend/src/routes/parties/index.ts#L69) | `createParty` | [party.ts:104](../../frontend/src/api/party.ts#L104) |
| [`POST /api/parties/promote`](../../backend/src/routes/parties/index.ts#L97) | `promoteRoom` | [party.ts:115](../../frontend/src/api/party.ts#L115) |
| [`POST /api/parties/:id/attach-room`](../../backend/src/routes/parties/index.ts#L135) | `attachRoom` | [party.ts:127](../../frontend/src/api/party.ts#L127) |
| [`POST /api/parties/:id/detach-room`](../../backend/src/routes/parties/index.ts#L164) | `detachRoom` | No SPA caller found |
| [`GET /api/parties`](../../backend/src/routes/parties/index.ts#L190) | `listParties` | [party.ts:97](../../frontend/src/api/party.ts#L97) |
| [`POST /api/parties/join`](../../backend/src/routes/parties/index.ts#L219) | `joinParty` | [party.ts:219](../../frontend/src/api/party.ts#L219) |
| [`GET /api/parties/invite/:token`](../../backend/src/routes/parties/index.ts#L259) | `getInvite` | [party.ts:146](../../frontend/src/api/party.ts#L146) |
| [`GET /api/parties/:id`](../../backend/src/routes/parties/index.ts#L293) | `getParty` | [party.ts:137](../../frontend/src/api/party.ts#L137) |
| [`GET /api/parties/:id/stream`](../../backend/src/routes/parties/index.ts#L322) | `getParty` | [usePartyStream.ts:59](../../frontend/src/hooks/usePartyStream.ts#L59) |
| [`PATCH /api/parties/:id`](../../backend/src/routes/parties/index.ts#L417) | `renameParty` | [party.ts:158](../../frontend/src/api/party.ts#L158) |
| [`GET /api/parties/:id/class-pool`](../../backend/src/routes/parties/index.ts#L449) | `getClassPool` | [classPool.ts:19](../../frontend/src/api/classPool.ts#L19) |
| [`PUT /api/parties/:id/class-pool/lineages/:lineageId`](../../backend/src/routes/parties/index.ts#L480) | `setPoolClass` | [classPool.ts:31](../../frontend/src/api/classPool.ts#L31) |
| [`PUT /api/parties/:id/class-pool/classless`](../../backend/src/routes/parties/index.ts#L522) | `setPoolClassless` | [classPool.ts:45](../../frontend/src/api/classPool.ts#L45) |
| [`PUT /api/parties/:id/miseries`](../../backend/src/routes/parties/index.ts#L562) | `setMiseries` | [party.ts:171](../../frontend/src/api/party.ts#L171) |
| [`DELETE /api/parties/:id`](../../backend/src/routes/parties/index.ts#L601) | `disbandParty` | No SPA caller found |
| [`POST /api/parties/:id/regenerate-link`](../../backend/src/routes/parties/index.ts#L631) | `regenerateLink` | [party.ts:183](../../frontend/src/api/party.ts#L183) |
| [`POST /api/parties/:id/replace-member`](../../backend/src/routes/parties/index.ts#L661) | `replaceMember` | [party.ts:232](../../frontend/src/api/party.ts#L232) |
| [`POST /api/parties/:id/leave`](../../backend/src/routes/parties/index.ts#L696) | `leaveParty` | [party.ts:207](../../frontend/src/api/party.ts#L207) |
| [`POST /api/parties/:id/kick`](../../backend/src/routes/parties/index.ts#L728) | `kick` | [party.ts:195](../../frontend/src/api/party.ts#L195) |

## Owlbear

`createRoomParticipationService` handles room reads and writes. Assignment claim belongs to `createObrAssignmentService`. The client calls the binding parameter `playerId` or `tokenId` according to the URL.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/obr/rooms/:roomId/cards`](../../backend/src/routes/obr/bindings.ts#L69) | `cards` | [obr.ts:71](../../frontend/src/api/obr.ts#L71) |
| [`GET /api/obr/rooms/:roomId/bindings`](../../backend/src/routes/obr/bindings.ts#L94) | `read` | [obr.ts:82](../../frontend/src/api/obr.ts#L82) |
| [`PUT /api/obr/rooms/:roomId/players/:bindingId/character`](../../backend/src/routes/obr/bindings.ts#L119) | `updateBinding` | [obr.ts:96](../../frontend/src/api/obr.ts#L96) |
| [`DELETE /api/obr/rooms/:roomId/players/:bindingId/character`](../../backend/src/routes/obr/bindings.ts#L124) | `updateBinding` | [obr.ts:117](../../frontend/src/api/obr.ts#L117) |
| [`PUT /api/obr/rooms/:roomId/tokens/:bindingId/character`](../../backend/src/routes/obr/bindings.ts#L129) | `updateBinding` | [obr.ts:136](../../frontend/src/api/obr.ts#L136) |
| [`DELETE /api/obr/rooms/:roomId/tokens/:bindingId/character`](../../backend/src/routes/obr/bindings.ts#L134) | `updateBinding` | [obr.ts:154](../../frontend/src/api/obr.ts#L154) |
| [`POST /api/obr/rooms/:roomId/players/:playerId/character/claim`](../../backend/src/routes/obr/index.ts#L20) | `claimAssignedPlayerCharacter` | [obr.ts:172](../../frontend/src/api/obr.ts#L172) |
| [`GET /api/obr/rooms/:roomId/participation`](../../backend/src/routes/obr/participation.ts#L14) | `read` | [roomParticipation.ts:14](../../frontend/src/api/roomParticipation.ts#L14) |
| [`POST /api/obr/rooms/:roomId/participation/remove`](../../backend/src/routes/obr/participation.ts#L34) | `remove` | [roomParticipation.ts:28](../../frontend/src/api/roomParticipation.ts#L28) |
| [`POST /api/obr/rooms/:roomId/participation/cleanup/:id/ack`](../../backend/src/routes/obr/participation.ts#L59) | `acknowledge` | [roomParticipation.ts:40](../../frontend/src/api/roomParticipation.ts#L40) |

## Enemies

`createEnemyService` separates the owner list and writes from the player card view.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/parties/by-room/:roomId/enemies`](../../backend/src/routes/parties/enemies.ts#L30) | `listForOwner` | [enemies.ts:18](../../frontend/src/api/enemies.ts#L18) |
| [`GET /api/parties/by-room/:roomId/enemies/cards`](../../backend/src/routes/parties/enemies.ts#L58) | `listCardsForPlayer` | [enemies.ts:30](../../frontend/src/api/enemies.ts#L30) |
| [`POST /api/parties/by-room/:roomId/enemies`](../../backend/src/routes/parties/enemies.ts#L94) | `create` | [enemies.ts:42](../../frontend/src/api/enemies.ts#L42) |
| [`PATCH /api/parties/by-room/:roomId/enemies/:enemyId`](../../backend/src/routes/parties/enemies.ts#L124) | `update` | [enemies.ts:56](../../frontend/src/api/enemies.ts#L56) |
| [`PATCH /api/parties/by-room/:roomId/enemies/:enemyId/health`](../../backend/src/routes/parties/enemies.ts#L155) | `setHealth` | [enemies.ts:70](../../frontend/src/api/enemies.ts#L70) |
| [`DELETE /api/parties/by-room/:roomId/enemies/:enemyId`](../../backend/src/routes/parties/enemies.ts#L186) | `remove` | [enemies.ts:86](../../frontend/src/api/enemies.ts#L86) |

## Reports and moderation

`createModerationService` handles submissions and decisions. `createCreationBanService` handles the three ban routes.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`POST /api/reports`](../../backend/src/routes/reports/index.ts#L14) | `submit` | [reports.ts:24](../../frontend/src/api/reports.ts#L24) |
| [`GET /api/admin/creation-bans/:userId`](../../backend/src/routes/admin/index.ts#L28) | `inspect` | [moderation.ts:24](../../frontend/src/api/moderation.ts#L24) |
| [`POST /api/admin/creation-bans/:userId`](../../backend/src/routes/admin/index.ts#L39) | `ban` | [moderation.ts:31](../../frontend/src/api/moderation.ts#L31) |
| [`DELETE /api/admin/creation-bans/:userId`](../../backend/src/routes/admin/index.ts#L58) | `unban` | [moderation.ts:38](../../frontend/src/api/moderation.ts#L38) |
| [`GET /api/admin/log`](../../backend/src/routes/admin/index.ts#L78) | `listLog` | [moderation.ts:76](../../frontend/src/api/moderation.ts#L76) |
| [`GET /api/admin/reports`](../../backend/src/routes/admin/index.ts#L86) | `listOpen` | [moderation.ts:44](../../frontend/src/api/moderation.ts#L44) |
| [`POST /api/admin/reports/:id/dismiss`](../../backend/src/routes/admin/index.ts#L94) | `dismiss` | [moderation.ts:49](../../frontend/src/api/moderation.ts#L49) |
| [`POST /api/admin/reports/:id/take-down`](../../backend/src/routes/admin/index.ts#L113) | `takeDown` | [moderation.ts:56](../../frontend/src/api/moderation.ts#L56) |
| [`POST /api/admin/reports/:id/remove-content`](../../backend/src/routes/admin/index.ts#L133) | `removeContent` | [moderation.ts:63](../../frontend/src/api/moderation.ts#L63) |
| [`POST /api/admin/reports/:id/restore`](../../backend/src/routes/admin/index.ts#L153) | `restore` | [moderation.ts:70](../../frontend/src/api/moderation.ts#L70) |

## Feedback

`createFeedbackService` receives the capture payload.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`POST /api/feedback`](../../backend/src/routes/feedback/index.ts#L13) | `submit` | [feedbackCapture.ts:4](../../frontend/src/components/molecules/feedback/feedbackCapture.ts#L4) |

## Infrastructure and fixtures

Health probes are public infrastructure. The GlitchTip tunnel registers only with `GLITCHTIP_UPSTREAM`, and only for the projects `GLITCHTIP_PROJECT_IDS` names (numeric ids, comma separated; the deployment default when unset, and no route at all when it names nothing usable). [Swagger](../../backend/src/plugins/swagger.ts) serves `/docs` and the JSON schema outside production. [Fixtures](../../backend/src/plugins/test-routes.ts) require `ENABLE_TEST_ROUTES=1`.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/health`](../../backend/src/routes/health.ts#L10) | `handler` | Health probe |
| [`POST /api/tunnel`](../../backend/src/routes/tunnel.ts#L23) | `fetch` | [instrument.ts:14](../../frontend/src/instrument.ts#L14) |
| [`POST /test/users`](../../backend/src/plugins/test-routes.ts#L29) | `auth.handler` | Fixture only |
| [`POST /test/characters`](../../backend/src/plugins/test-routes.ts#L81) | `characterRepository.create` | Fixture only |
| [`GET /health`](../../backend/src/app.ts#L32) | `healthHandler` | Health probe |
| [`GET /openapi.json`](../../backend/src/plugins/swagger.ts#L37) | `swagger` | Tooling |
