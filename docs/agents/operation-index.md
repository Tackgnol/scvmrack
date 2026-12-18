# HTTP operation index

Start with the [flow diagrams and recovery rules](operation-flows.md). Follow a method and path to its registration, then use the handler column to find the service operation. Caller links show where the frontend makes requests. Use telemetry to check actual traffic.

[app.ts](../../backend/src/app.ts) loads plugins first, mounts root health directly, then loads `routes` under `/api`. Folder names supply path prefixes. The party index registers enemies. The Owlbear index registers participation and bindings. `obr/config.ts` supplies options only. Collection URLs below omit the trailing slash. The index covers 80 declarations under `routes` and four additional first-party registrations. Framework-generated HEAD, OPTIONS and Swagger assets are outside that count.

When adding an operation, follow the [worked example for a read and mutation](architecture-check.md#add-a-read-and-a-mutation). Update the registration, caller links, owner and count here in the same change.

### How to check coverage

Compare method and path pairs in [the generated schema](../../frontend/src/api/schema.ts) with the links below. Normalize placeholder names and trailing slashes first. Of the 84 indexed registrations, 81 appear in the schema. The three outside the schema are the conditional monitoring tunnel and the two test fixtures. Search for direct fetch calls, SDK adapters, OpenAPI hooks and the event stream before classifying a route as unused. An absent SPA caller is insufficient evidence to delete a public endpoint.

## Find a flow

- [Characters and Getting Better](#characters-and-getting-better) · [Custom Classes](#custom-classes) · [Equipment](#equipment)
- [Party and Class Pool](#party-and-class-pool) · [Owlbear](#owlbear) · [Enemies](#enemies)
- [Reports and moderation](#reports-and-moderation) · [Feedback](#feedback)
- [Shared auth](#shared-auth) · [Infrastructure and fixtures](#infrastructure-and-fixtures)

## Shared auth

[The plugin](../../backend/src/plugins/rpgtools-auth.ts) registers `@tackgnol/rpgtools-shared-auth` before the route tree. Its `/api/auth/*` handler dispatches provider endpoints. The table covers the app-facing entry points and explicitly configured adapters, separate from the 84 declarations.

| Request under `/api` | Caller or external actor | Owner |
|---|---|---|
| GET `csrf-token` | [API middleware](../../frontend/src/api/index.ts#L70), feedback and monitoring transports | Shared-auth token endpoint |
| GET `auth/get-session`, POST `auth/sign-in/anonymous` and `auth/sign-out` | [Session read](../../frontend/src/auth/index.ts#L56), [anonymous sign-in](../../frontend/src/auth/index.ts#L86) and [sign-out](../../frontend/src/auth/index.ts#L257) | [Shared-auth persistence](../../backend/src/repositories/shared-auth-persistence.ts) |
| GET `auth/oauth2/login/logto` → GET `auth/oauth2/callback/logto` | [Browser redirect](../../frontend/src/auth/index.ts#L272) → external Logto callback | Shared auth, then [linkAnonymousAccount](../../backend/src/services/account-link-service.ts) via `onLinkAccount` |
| POST `auth/obr-handoff/{register,inspect,approve,take,reject,cancel,redeem,publish}` | [Owlbear client](../../frontend/src/auth/obrAuthClient.ts), [approval hook](../../frontend/src/hooks/useObrApproval.ts#L27) and shared SDK | Shared-auth handoff lifecycle. SDK support does not imply the UI calls every variant |
| POST `auth/obr-exchange/{issue,redeem}` | [Open sheet](../../frontend/src/obr/useOpenInScvmrack.ts) and [receiving tab](../../frontend/src/hooks/useObrOpen.ts#L51) via SDK | Shared-auth exchange |
| GET `me` | [useObrOpen](../../frontend/src/hooks/useObrOpen.ts#L56) via SDK `getSession` | Shared auth |
| POST `claim/issue` and `claim/redeem` | No direct SPA caller found | [claimDbRepository](../../backend/src/repositories/shared-auth-persistence.ts) supplies `db.character` and `db.claimCode`. Separate from Owlbear assignment claim |

## Characters and Getting Better

[`createCharacterService`](../../backend/src/services/character-service.ts) authorizes sheet reads and writes. [getCharacterFull](../../backend/src/services/get-character-full.ts) loads the localized sheet after access checks. [`createCharacterDraftService`](../../backend/src/services/character-draft-service.ts) handles catalog, draft and reroll. [`createCharacterImprovementService`](../../backend/src/services/character-improvement-service.ts) handles the three improvement operations.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`POST /api/characters/new`](../../backend/src/routes/characters/index.ts#L52) | `generate` | [draft.ts:129](../../frontend/src/api/draft.ts#L129), [useCharacterRepository.ts:58](../../frontend/src/hooks/useCharacterRepository.ts#L58) |
| [`POST /api/characters/draft`](../../backend/src/routes/characters/index.ts#L102) | `createDraft` | [draft.ts:90](../../frontend/src/api/draft.ts#L90) |
| [`POST /api/characters/draft/reroll/:section`](../../backend/src/routes/characters/index.ts#L143) | `rerollSection` | [draft.ts:110](../../frontend/src/api/draft.ts#L110) |
| [`GET /api/characters/classes`](../../backend/src/routes/characters/index.ts#L182) | `listClasses` | [draft.ts:146](../../frontend/src/api/draft.ts#L146) |
| [`GET /api/characters/count`](../../backend/src/routes/characters/index.ts#L212) | `count` | [useHeaderAccount.ts:12](../../frontend/src/hooks/useHeaderAccount.ts#L12) |
| [`GET /api/characters/:id`](../../backend/src/routes/characters/index.ts#L241) | `getById` | [useCharacterRepository.ts:27](../../frontend/src/hooks/useCharacterRepository.ts#L27), [useWarbandMember.ts:30](../../frontend/src/hooks/useWarbandMember.ts#L30) |
| [`POST /api/characters/:id/improvements/preview`](../../backend/src/routes/characters/index.ts#L278) | `getOrCreatePreview` | [characterImprovement.ts:18](../../frontend/src/api/characterImprovement.ts#L18) |
| [`POST /api/characters/:id/improvements/:improvementId/reroll/:section`](../../backend/src/routes/characters/index.ts#L311) | `rerollSection` | [characterImprovement.ts:35](../../frontend/src/api/characterImprovement.ts#L35) |
| [`POST /api/characters/:id/improvements/:improvementId/apply`](../../backend/src/routes/characters/index.ts#L350) | `apply` | [characterImprovement.ts:53](../../frontend/src/api/characterImprovement.ts#L53) |
| [`PATCH /api/characters/:id`](../../backend/src/routes/characters/index.ts#L386) | `update` | [useCharacterEditor.ts:109](../../frontend/src/hooks/useCharacterEditor.ts#L109) |
| [`GET /api/characters`](../../backend/src/routes/characters/index.ts#L432) | `list` | [useCharactersList.ts:37](../../frontend/src/hooks/useCharactersList.ts#L37), [charactersListQuery.ts:17](../../frontend/src/hooks/charactersListQuery.ts#L17), [useParty.ts:38](../../frontend/src/hooks/useParty.ts#L38), [useObrCharacterList.ts:7](../../frontend/src/obr/useObrCharacterList.ts#L7) |
| [`DELETE /api/characters/:id`](../../backend/src/routes/characters/index.ts#L467) | `remove` | [useCharactersList.ts:45](../../frontend/src/hooks/useCharactersList.ts#L45), [useCharacterRepository.ts:87](../../frontend/src/hooks/useCharacterRepository.ts#L87) |

## Custom Classes

[`createCustomClassService`](../../backend/src/services/custom-class-service.ts) handles authoring and reads. The frontend separates [queries](../../frontend/src/features/classes/useClassQueries.ts), [actions](../../frontend/src/features/classes/useClassActions.ts) and [draft discard](../../frontend/src/features/classes/useDiscardClassDraft.ts). `own` checks creation bans and `dispute` belongs to moderation.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/classes/creation-ban`](../../backend/src/routes/classes/index.ts#L50) | `own` | [classes.ts:38](../../frontend/src/api/classes.ts#L38) |
| [`GET /api/classes/mine`](../../backend/src/routes/classes/index.ts#L69) | `listMine` | [classes.ts:43](../../frontend/src/api/classes.ts#L43) |
| [`GET /api/classes/drafts`](../../backend/src/routes/classes/index.ts#L97) | `listDrafts` | [classes.ts:61](../../frontend/src/api/classes.ts#L61) |
| [`POST /api/classes/drafts`](../../backend/src/routes/classes/index.ts#L122) | `saveDraft` | [classes.ts:69](../../frontend/src/api/classes.ts#L69) |
| [`GET /api/classes/drafts/:draftId`](../../backend/src/routes/classes/index.ts#L155) | `getDraft` | [classes.ts:65](../../frontend/src/api/classes.ts#L65) |
| [`PUT /api/classes/drafts/:draftId`](../../backend/src/routes/classes/index.ts#L184) | `saveDraft` | [classes.ts:79](../../frontend/src/api/classes.ts#L79) |
| [`DELETE /api/classes/drafts/:draftId`](../../backend/src/routes/classes/index.ts#L221) | `deleteDraft` | [classes.ts:88](../../frontend/src/api/classes.ts#L88) |
| [`POST /api/classes`](../../backend/src/routes/classes/index.ts#L249) | `create` | [classes.ts:99](../../frontend/src/api/classes.ts#L99) |
| [`POST /api/classes/test-roll`](../../backend/src/routes/classes/index.ts#L281) | `testRoll` | [classes.ts:134](../../frontend/src/api/classes.ts#L134) |
| [`GET /api/classes/details/:id`](../../backend/src/routes/classes/index.ts#L320) | `getDetail` | [classes.ts:54](../../frontend/src/api/classes.ts#L54) |
| [`POST /api/classes/:id/disputes`](../../backend/src/routes/classes/index.ts#L339) | `dispute` | [classes.ts:146](../../frontend/src/api/classes.ts#L146) |
| [`POST /api/classes/:id/publish`](../../backend/src/routes/classes/index.ts#L362) | `setVisibility` | [classes.ts:118](../../frontend/src/api/classes.ts#L118) |
| [`POST /api/classes/:id/unpublish`](../../backend/src/routes/classes/index.ts#L397) | `setVisibility` | [classes.ts:125](../../frontend/src/api/classes.ts#L125) |
| [`GET /api/classes/:id`](../../backend/src/routes/classes/index.ts#L429) | `get` | [classes.ts:49](../../frontend/src/api/classes.ts#L49) |
| [`PUT /api/classes/:id`](../../backend/src/routes/classes/index.ts#L459) | `update` | [classes.ts:100](../../frontend/src/api/classes.ts#L100) |
| [`DELETE /api/classes/:id`](../../backend/src/routes/classes/index.ts#L493) | `remove` | [classes.ts:107](../../frontend/src/api/classes.ts#L107) |
| [`POST /api/classes/:id/restore`](../../backend/src/routes/classes/index.ts#L530) | `restore` | [classes.ts:112](../../frontend/src/api/classes.ts#L112) |

## Equipment

[`createEquipmentService`](../../backend/src/services/equipment-service.ts) handles item lookup. Search runs in [useEquipmentSearch](../../frontend/src/hooks/useEquipmentSearch.ts). Selecting a result uses [useOnHandSection](../../frontend/src/hooks/useOnHandSection.ts) and the typed equipment client.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/equipment/search`](../../backend/src/routes/equipment/index.ts#L13) | `search` | [useEquipmentSearch.ts:56](../../frontend/src/hooks/useEquipmentSearch.ts#L56) |
| [`GET /api/equipment/:itemType/:id`](../../backend/src/routes/equipment/index.ts#L74) | `getItem` | [equipment.ts:16](../../frontend/src/api/equipment.ts#L16) |

## Party and Class Pool

[`createPartyService`](../../backend/src/services/party-service.ts) handles membership and party state. [`createPartyClassPoolService`](../../backend/src/services/party-class-pool-service.ts) handles the three pool operations. `openStream` checks the party owner and member identities before the route opens the event stream. It skips class hydration. [useObrRoomParty](../../frontend/src/hooks/usePartyRepository.ts) also calls POST promote from a query. Detach and disband have no direct calls in `frontend/src` outside generated declarations.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/parties/limits`](../../backend/src/routes/parties/index.ts#L51) | `maxMembers` | [party.ts:91](../../frontend/src/api/party.ts#L91) |
| [`POST /api/parties`](../../backend/src/routes/parties/index.ts#L69) | `createParty` | [party.ts:105](../../frontend/src/api/party.ts#L105) |
| [`POST /api/parties/promote`](../../backend/src/routes/parties/index.ts#L97) | `promoteRoom` | [party.ts:116](../../frontend/src/api/party.ts#L116) |
| [`POST /api/parties/:id/attach-room`](../../backend/src/routes/parties/index.ts#L135) | `attachRoom` | [party.ts:128](../../frontend/src/api/party.ts#L128) |
| [`POST /api/parties/:id/detach-room`](../../backend/src/routes/parties/index.ts#L164) | `detachRoom` | No SPA caller found |
| [`GET /api/parties`](../../backend/src/routes/parties/index.ts#L190) | `listParties` | [party.ts:98](../../frontend/src/api/party.ts#L98) |
| [`POST /api/parties/join`](../../backend/src/routes/parties/index.ts#L219) | `joinParty` | [party.ts:220](../../frontend/src/api/party.ts#L220) |
| [`GET /api/parties/invite/:token`](../../backend/src/routes/parties/index.ts#L259) | `getInvite` | [party.ts:147](../../frontend/src/api/party.ts#L147) |
| [`GET /api/parties/:id`](../../backend/src/routes/parties/index.ts#L293) | `getParty` | [party.ts:138](../../frontend/src/api/party.ts#L138) |
| [`GET /api/parties/:id/stream`](../../backend/src/routes/parties/index.ts#L322) | `openStream` | [usePartyStream.ts:299](../../frontend/src/hooks/usePartyStream.ts#L299) |
| [`PATCH /api/parties/:id`](../../backend/src/routes/parties/index.ts#L415) | `renameParty` | [party.ts:159](../../frontend/src/api/party.ts#L159) |
| [`GET /api/parties/:id/class-pool`](../../backend/src/routes/parties/index.ts#L447) | `getClassPool` | [classPool.ts:14](../../frontend/src/api/classPool.ts#L14) |
| [`PUT /api/parties/:id/class-pool/lineages/:lineageId`](../../backend/src/routes/parties/index.ts#L478) | `setPoolClass` | [classPool.ts:26](../../frontend/src/api/classPool.ts#L26) |
| [`PUT /api/parties/:id/class-pool/classless`](../../backend/src/routes/parties/index.ts#L520) | `setPoolClassless` | [classPool.ts:40](../../frontend/src/api/classPool.ts#L40) |
| [`PUT /api/parties/:id/miseries`](../../backend/src/routes/parties/index.ts#L560) | `setMiseries` | [party.ts:172](../../frontend/src/api/party.ts#L172) |
| [`DELETE /api/parties/:id`](../../backend/src/routes/parties/index.ts#L599) | `disbandParty` | No SPA caller found |
| [`POST /api/parties/:id/regenerate-link`](../../backend/src/routes/parties/index.ts#L629) | `regenerateLink` | [party.ts:184](../../frontend/src/api/party.ts#L184) |
| [`POST /api/parties/:id/replace-member`](../../backend/src/routes/parties/index.ts#L659) | `replaceMember` | [party.ts:233](../../frontend/src/api/party.ts#L233) |
| [`POST /api/parties/:id/leave`](../../backend/src/routes/parties/index.ts#L694) | `leaveParty` | [party.ts:208](../../frontend/src/api/party.ts#L208) |
| [`POST /api/parties/:id/kick`](../../backend/src/routes/parties/index.ts#L726) | `kick` | [party.ts:196](../../frontend/src/api/party.ts#L196) |

## Owlbear

[`createRoomParticipationService`](../../backend/src/services/room-participation-service.ts) handles room reads and writes. Assignment claim belongs to [`createObrAssignmentService`](../../backend/src/services/obr-assignment-service.ts). The client calls the binding parameter `playerId` or `tokenId` according to the URL.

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

[`createEnemyService`](../../backend/src/services/enemy-service.ts) separates the owner list and writes from the player card view.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/parties/by-room/:roomId/enemies`](../../backend/src/routes/parties/enemies.ts#L30) | `listForOwner` | [enemies.ts:18](../../frontend/src/api/enemies.ts#L18) |
| [`GET /api/parties/by-room/:roomId/enemies/cards`](../../backend/src/routes/parties/enemies.ts#L58) | `listCardsForPlayer` | [enemies.ts:30](../../frontend/src/api/enemies.ts#L30) |
| [`POST /api/parties/by-room/:roomId/enemies`](../../backend/src/routes/parties/enemies.ts#L94) | `create` | [enemies.ts:42](../../frontend/src/api/enemies.ts#L42) |
| [`PATCH /api/parties/by-room/:roomId/enemies/:enemyId`](../../backend/src/routes/parties/enemies.ts#L124) | `update` | [enemies.ts:56](../../frontend/src/api/enemies.ts#L56) |
| [`PATCH /api/parties/by-room/:roomId/enemies/:enemyId/health`](../../backend/src/routes/parties/enemies.ts#L155) | `setHealth` | [enemies.ts:70](../../frontend/src/api/enemies.ts#L70) |
| [`DELETE /api/parties/by-room/:roomId/enemies/:enemyId`](../../backend/src/routes/parties/enemies.ts#L186) | `remove` | [enemies.ts:86](../../frontend/src/api/enemies.ts#L86) |

## Reports and moderation

[`createModerationService`](../../backend/src/services/moderation-service.ts) handles submissions and decisions. [`createCreationBanService`](../../backend/src/services/creation-ban-service.ts) handles the three ban routes.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`POST /api/reports`](../../backend/src/routes/reports/index.ts#L14) | `submit` | [reports.ts:13](../../frontend/src/api/reports.ts#L13) |
| [`GET /api/admin/creation-bans/:userId`](../../backend/src/routes/admin/index.ts#L28) | `inspect` | [moderation.ts:18](../../frontend/src/api/moderation.ts#L18) |
| [`POST /api/admin/creation-bans/:userId`](../../backend/src/routes/admin/index.ts#L39) | `ban` | [moderation.ts:25](../../frontend/src/api/moderation.ts#L25) |
| [`DELETE /api/admin/creation-bans/:userId`](../../backend/src/routes/admin/index.ts#L58) | `unban` | [moderation.ts:32](../../frontend/src/api/moderation.ts#L32) |
| [`GET /api/admin/log`](../../backend/src/routes/admin/index.ts#L78) | `listLog` | [moderation.ts:70](../../frontend/src/api/moderation.ts#L70) |
| [`GET /api/admin/reports`](../../backend/src/routes/admin/index.ts#L86) | `listOpen` | [moderation.ts:38](../../frontend/src/api/moderation.ts#L38) |
| [`POST /api/admin/reports/:id/dismiss`](../../backend/src/routes/admin/index.ts#L94) | `dismiss` | [moderation.ts:43](../../frontend/src/api/moderation.ts#L43) |
| [`POST /api/admin/reports/:id/take-down`](../../backend/src/routes/admin/index.ts#L113) | `takeDown` | [moderation.ts:50](../../frontend/src/api/moderation.ts#L50) |
| [`POST /api/admin/reports/:id/remove-content`](../../backend/src/routes/admin/index.ts#L133) | `removeContent` | [moderation.ts:57](../../frontend/src/api/moderation.ts#L57) |
| [`POST /api/admin/reports/:id/restore`](../../backend/src/routes/admin/index.ts#L153) | `restore` | [moderation.ts:64](../../frontend/src/api/moderation.ts#L64) |

## Feedback

[`createFeedbackService`](../../backend/src/services/feedback-service.ts) receives the capture payload. [useFeedbackForm](../../frontend/src/hooks/useFeedbackForm.ts) submits through the feedback transport.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`POST /api/feedback`](../../backend/src/routes/feedback/index.ts#L13) | `submit` | [feedback.ts:22](../../frontend/src/api/feedback.ts#L22) |

## Infrastructure and fixtures

Health probes are public infrastructure. The GlitchTip tunnel registers only with `GLITCHTIP_UPSTREAM` and at least one allowed project. Set `GLITCHTIP_PROJECT_IDS` to comma-separated numeric IDs. An unset value preserves the existing list. A configured list without usable IDs disables the route. The [monitoring service](../../backend/src/services/monitoring-service.ts) validates the envelope before the [adapter](../../backend/src/adapters/monitoring-adapter.ts) makes one upstream request. [Swagger](../../backend/src/plugins/swagger.ts) serves `/docs` and the JSON schema outside production. [Fixtures](../../backend/src/plugins/test-routes.ts) require `ENABLE_TEST_ROUTES=1`.

| Method and route | Handler calls | Frontend or consumer |
|---|---|---|
| [`GET /api/health`](../../backend/src/routes/health.ts#L10) | `handler` | Health probe |
| [`POST /api/tunnel`](../../backend/src/routes/tunnel.ts#L29) | `forwardMonitoringEnvelope` | [instrument.ts:14](../../frontend/src/instrument.ts#L14) |
| [`POST /test/users`](../../backend/src/plugins/test-routes.ts#L29) | `auth.handler` | Fixture only |
| [`POST /test/characters`](../../backend/src/plugins/test-routes.ts#L81) | `characterRepository.create` | Fixture only |
| [`GET /health`](../../backend/src/app.ts#L32) | `healthHandler` | Health probe |
| [`GET /openapi.json`](../../backend/src/plugins/swagger.ts#L37) | `swagger` | Tooling |
