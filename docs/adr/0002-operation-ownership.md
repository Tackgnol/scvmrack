# ADR 0002 — Give each operation one owner on each side of HTTP

**Proposed for review** · [RPG-418](https://linear.app/rpgtoolsco/issue/RPG-418) · [Source revision 12a7414c](https://github.com/Tackgnol/scvmrack/tree/12a7414c97147ae51e1542062f54ce3dbfbbd1a4)

The [operation map](../agents/operation-flows.md) records current behavior. This decision describes the target. [ADR 0001](0001-custom-class-versioning.md) remains in force. A character keeps the Class Version it was rolled with. New rolls follow the latest eligible version.

## Decision

Start by naming what the user wants to do, such as **discard a draft**. Give the frontend feature one public operation that manages outstanding work, the request and all cache effects. Give the backend service one operation that checks the actor, coordinates the write and defines its outcome. A screen can then await success and navigate without knowing which query to invalidate.

```mermaid
flowchart TD
    Page[Page] --> UI[Component]
    Page --> F[Feature operation]
    UI --> F
    F --> Q[Feature cache policy]
    F --> C[Typed HTTP client]
    F --> A[Storage or Owlbear adapter]
    C -. HTTP .-> R[Fastify route]
    R --> S[Service]
    R --> H[Schema and HTTP helpers]
    S --> D[Pure domain rules]
    S --> P[Repository]
    S --> E[External adapter]
    P --> DB[(Database)]
    D --> V[Shared values]
    H --> V
```

Solid arrows show typical dependency directions. The dotted arrow crosses the process boundary. The apps share a wire contract via OpenAPI. Neither imports source from the other. Keep TanStack Router, React, the current MUI integration, TanStack Query, Fastify JSON schemas and shared-auth behavior. These rules require no new framework or directory layout.

## Import and review rules

Each row gives a permitted example and a violation. Names for proposed operations are illustrative. Classify a file by the work it does and what importing it loads. Track a mixed module by its specific uses until split.

**Verification key.** G means check the resolved dependency graph. C means check calls in the source, including globals without imports. R means trace the behavior using the [review checklist](#review-checklist). G and C describe planned checks in [RPG-419](https://linear.app/rpgtoolsco/issue/RPG-419). Reviewers apply the rules manually until those checks ship.

### Frontend

| Caller | Allowed example | Forbidden example | Check |
|---|---|---|---|
| Router and providers | Register a lazy page, provide the query client and install shared session middleware | A provider decides when a draft should be discarded | G, R |
| Page | Read route parameters, pass an ID to a public feature hook and navigate after success | `ClassesPage` imports the raw DELETE client or calls `invalidateQueries` | G, C |
| Component | An organism consumes a public hook or invokes `onDiscard(id)`. UI imports follow the existing atomic direction | A dialog calls `fetch`, writes query data, reads room storage or imports a page | G, C |
| Feature hook or operation | Coordinate draft writes, invoke the typed client and delegate cache work to the feature's own policy | A hook controls browser history or reaches into another feature's mutation state | G, C, R |
| Query ownership | The classes feature defines keys, cancellation, optimistic updates, rollback, invalidation and reconciliation for class data | A party hook constructs `["classes","drafts"]` or writes a character detail directly | G, C, R |
| Typed HTTP client | [draft.ts](../../frontend/src/api/draft.ts) uses `client.POST` and `unwrapApiResult`, passes cancellation and requires data where the contract requires a body | An endpoint wrapper imports a page, starts a save retry loop or displays a toast | G, C |
| Storage and Owlbear adapters | A feature passes a scoped draft to a session storage adapter or asks the room adapter for the current player | A component calls `sessionStorage` or the Owlbear SDK directly. An adapter chooses who owns a character | G, C, R |
| Cross-feature call | Joining a party requests the character feature's public `refreshRoster()` after success | The party feature imports a private character key builder or an editor ref | G, R |

The public operation documents inputs, return value, failures, cancellation and when its promise resolves relative to cache updates. Export it by name from the owning module. If two features would need each other, move coordination to their nearest common workflow and call both public interfaces. Keep each feature's writes behind its own interface. For example, a routing adapter can report navigation attempts to the editor and await `flushBeforeLeaving`. The editor decides whether a save succeeded. The page or router decides where to go.

### Backend

| Caller | Allowed example | Forbidden example | Check |
|---|---|---|---|
| Fastify route | Validate the wire shape, read `request.appSession`, parse headers, call a service with plain inputs and `request.log`, translate the result | Query Prisma, import a repository, check party ownership, perform outbound `fetch` or compute game outcomes | G, C, R |
| HTTP helper | Read a room header or configure a per-client rate limit | Load a binding or decide if the player may edit | G, C |
| JSON schema | Define request and response shapes, reuse neutral enumerations and serialize the declared fields | Import a service, fetch a class or decide whether a pool may offer it | G, C |
| Service | Authorize, coordinate repository and adapter calls, supply inputs to domain functions and map outcomes to `ServiceResult<T>` | Import a route, accept `FastifyReply`, call Prisma or open a raw HTTP connection | G, C, R |
| Domain calculation | Calculate modifiers from supplied stats and rules, or use explicit rolls and catalog values | Read the database, environment, clock, SDK, random source or Fastify schema at runtime | G, C, R |
| Repository | Execute a batched catalog read or a transaction with a version guard and receipt | Choose a language fallback, grant access, send an HTTP response or publish a party event | G, C, R |
| External adapter | Forward a validated envelope or deliver a service-approved notification through the configured client | Decide which moderation action is permitted or persist changes via a service callback | G, C, R |
| Plugin or startup wiring | Register shared auth, build the bus and supply an account-link callback that delegates to an operation | Implement ownership transfer with inline Prisma writes or expose a request object to a domain rule | G, C, R |

**Result contract.** Expected failures return `fail(ApiHttpError)`. Successful operations return `ok(value)`. Use [unexpected](../../backend/src/services/result.ts) with a `ServiceLogger` for unexpected exceptions. The controller calls [sendServiceError](../../backend/src/errors.ts#L124) so 4xx responses carry the request ID and 5xx errors reach the central handler. Calculations have no HTTP status or reply handling.

**Transaction contract.** The service specifies which writes must commit together and which checks must run under a lock. The repository owns the transaction client, lock acquisition and rollback. Expose a single atomic method or transaction-scoped operations. Never return a failure value after a partial write if that would commit it. The service publishes committed changes through the event interface after success. A replay, denial or rollback emits no second change. Delivery failure must not cause the client to repeat a committed mutation with a new identity.

### Rules that apply to both apps

| Edge | Allowed example | Forbidden example | Check |
|---|---|---|---|
| Runtime values | A schema and calculation import `ABILITY_STATS` from a side-effect-free value module | A calculation imports the schema to get the enum, or the schema imports a seed generator for a constant | G, C |
| Type-only contracts | `import type { CharacterSheet }` from a declared schema DTO in a service, or a component importing a feature's public view type | `import type { FastifyRequest }` in a domain function, Prisma models in a controller or a private feature type in another feature | G |
| Re-exports | A public entry point explicitly re-exports its own operation and `export type` contracts | A barrel re-exports a repository to a route or makes a UI module load a transport implementation | G |
| Dynamic imports | Router lazily imports a named page with a literal path | A route dynamically loads Prisma. A computed path hides an unreviewed target | G, R |
| Generated code | The HTTP adapter imports `paths` as a type from [schema.ts](../../frontend/src/api/schema.ts) | A page uses the generated client directly or imports backend source | G |
| Composition roots | `CoreProviders` wires global defaults and `app.ts` registers plugins | A feature imports the root to get its singleton query client, or a route uses startup wiring to reach Prisma | G, C |
| Tests | Exercise a public operation through a fake repository, use real HTTP in integration tests or test an internal pure function locally | Production imports a project fixture, or a browser test replaces the operation under test with a direct cache write | G, R |

Resolve aliases, NodeNext `.js` specifiers, indexes, named and star re-exports and literal dynamic imports to their ultimate targets. Count value imports, side-effect imports and runtime re-exports in the cycle graph. Reject new runtime cycles, including a new edge within an existing cycle. Track erased type dependencies separately. Only explicit type-only syntax to a permitted data contract qualifies. A mixed import still creates a runtime edge for its values. Review nonliteral imports against a finite list of targets. Keep generated output outside hand-edited implementation checks, but check every hand-written importer.

Shared values live in a neutral, dependency-free module. Export a readonly tuple and derive its union with `typeof VALUES[number]`. Read it directly from the JSON schema and the calculation. For example, [draft.ts](../../backend/src/schemas/draft.ts) currently obtains `DRAFT_SECTIONS` and `ABILITY_STATS` via [draft-seeds.ts](../../backend/src/lib/draft-seeds.ts), which loads the roller and crypto. The target lets the seed engine depend on those values in the same direction as the schema. Keep the existing enum members, ordering and serialized field names.

## Walkthroughs

The [HTTP index](../agents/operation-index.md) links the current registrations and clients. The following traces show how to review existing code and where to put the next change.

### Read an equipment item

**Current check.** [handleAddItem](../../frontend/src/hooks/useOnHandSection.ts#L63) builds a URL and fetches the item. [GET equipment](../../backend/src/routes/equipment/index.ts#L74) passes the item type, ID and optional key to [getItem](../../backend/src/services/equipment-service.ts#L36). The repository looks up the ID. If it is stale and a key exists, the service requests a key lookup. A second miss yields `ITEM_NOT_FOUND`. That fallback is a different query, so a connection failure must never trigger it.

**Target.** Keep the controller and service split. Move the direct fetch to the typed equipment client. The feature owns loading state and hands a successful result to the editor's add operation. The read itself neither mutates a sheet nor publishes an event. Review a hit, a stale ID with a key, a miss and an I/O failure.

### Save while another edit is pending

**Current check.** [The editor](../../frontend/src/hooks/useCharacterEditor.ts) can send A, queue B and lose A's response. [Character update](../../backend/src/services/character-service.ts#L565) delegates to [the transaction](../../backend/src/repositories/character-repository.ts#L199). The save receipt and version-guarded update commit together. The server announces only a newly saved change and returns a hydrated sheet on replay.

**Target.** Preserve this ordering. The editor serializes writes, retries a transient failure with the identical body and `saveId`, overlays B on the returned sheet and gives B a new ID when sent. Keep the active locale's detail query out of ordinary per-save refetches. On 409 halt and clear the queue before refreshing. Never automatically retry a 429. Review the [lost-response test](../../frontend/test/unit/hooks/useCharacterEditor.test.ts#L429) and [conflict test](../../frontend/test/unit/hooks/useCharacterEditor.test.ts#L346) together. A generic HTTP retry cannot decide which edits belong to a save.

### Target ownership for the next three refactors

| Operation and entry | Service, I/O and ordering | Completion, failure and verification |
|---|---|---|
| **Discard a Custom Class draft.** Editor, saved-class prompt and My classes call one classes operation. | Coordinate with [autosave](../../frontend/src/components/organisms/class-creator/ClassCreator/useDraftAutosave.ts#L189). Wait for a pending first write, select its returned ID, then issue one typed DELETE if a record exists. The class service checks the author and delegates deletion to the repository. | After success clear the local mirror through storage, remove the discarded detail and await the list refresh before navigation. Keep recoverable state on delete failure. No automatic replay of DELETE or event. Test all [three entry points](../agents/operation-flows.md#autosave-and-three-ways-to-discard) and a failed refresh after successful deletion. |
| **Hydrate a sheet.** Saved read, preview, PATCH and Getting Better share one service entry point. | Split [getCharacterFull and hydrateCharacterRow](../../backend/src/lib/get-character-full.ts#L790) into input collection, parallel batched repository reads, any dependent reads and deterministic assembly. Preserve the pinned Class Version. Previews supply their own row. | The feature reconciles the localized result. Assembly performs no I/O, retry, cache update or publication. Compare English and Polish outputs for classless, Built-in and used Custom Classes. Check query counts and verify preview never reads a persisted character. |
| **Open party presence.** The party feature opens the stream and owns reconnect. | Replace [the full party read](../../backend/src/routes/parties/index.ts#L337) with a service that authorizes before headers and returns member IDs and the eligible owned character ID, if any. No class lookup. The transport subscribes, sends the snapshot, then registers eligible presence via the bus. | The bus tracks connection counts and emits presence transitions. A GM observing registers no player. The route encodes SSE, maintains heartbeat and releases resources exactly once on close, abort or write failure. Reconnect repeats authorization and refreshes party data. Owlbear reacts through its own callbacks. Test denial, two tabs, last disconnect and [reopen](../../frontend/test/unit/hooks/usePartyStream.test.ts). |

A feature chooses a bounded retry for a safe read or a replay-safe write. The typed client carries the signal and normalizes errors. Existing session and CSRF recovery stays in the transport. Keep one retry budget per operation. The stream can reconnect after a transport failure and stops on a fatal open response. Domain functions and repositories never decide user-facing retries.

## Existing imports and migration owners

### HTTP configuration audit

At `12a7414c`, `git grep -n 'lib/rate-limits' -- backend/src/routes` returns **ten files**. Paths in the table are relative to [routes](../../backend/src/routes). Count import sites, even when one statement imports two symbols.

| Imports from [rate-limits.ts](../../backend/src/lib/rate-limits.ts) | Files | Count |
|---|---|---|
| `limitMax` only | `characters/index.ts`, `equipment/index.ts`, `feedback/index.ts`, `obr/config.ts`, `obr/index.ts`, `parties/enemies.ts`, `parties/index.ts`, `tunnel.ts` | 8 |
| `limitMax` and `reportLimit` | `classes/index.ts` | 1 |
| `reportLimit` only | `reports/index.ts` | 1 |

All ten configure transport. The shared-auth plugin is an additional caller outside this count. Treat these exact edges as HTTP configuration while [RPG-431](https://linear.app/rpgtoolsco/issue/RPG-431) relocates them. Preserve scale validation, per-route maxima, windows and the shared `clientIp` key. A membership cap or first-publication quota remains a service decision.

[readObrCharacterAccessHeaders](../../backend/src/lib/obr-character-access.ts) parses HTTP input but its module imports a binding repository. Split the parser into a transport-only module returning plain context. Keep the binding lookup in [obrBindingsRepository](../../backend/src/repositories/obr-bindings-repository.ts) and access decisions in services. Importing the parser must not initialize a database client. The type-only `ClassDraft` and `ImprovementDraft` imports in the routes are separate contract edges. Review their exported shapes without counting them as runtime imports.

### Migration order and open exceptions

The linked ticket owns removal. Its implementer rechecks the exception when the affected operation changes. No entry permits additional callers. Preserve [#110](https://github.com/Tackgnol/scvmrack/pull/110)'s repository and service moves and [#112](https://github.com/Tackgnol/scvmrack/pull/112)'s typed draft client.

| Owner and order | Current exception or risk | Exit evidence |
|---|---|---|
| Architecture tooling · [RPG-419](https://linear.app/rpgtoolsco/issue/RPG-419), [RPG-420](https://linear.app/rpgtoolsco/issue/RPG-420) | Mixed modules and existing cycles need a baseline | Capture exact edges and call sites after approval. Verify aliases, barrels, dynamic imports, cycles and type-only cases locally and in CI |
| Custom Classes · [RPG-421](https://linear.app/rpgtoolsco/issue/RPG-421), [RPG-422](https://linear.app/rpgtoolsco/issue/RPG-422), [RPG-423](https://linear.app/rpgtoolsco/issue/RPG-423) | Three invalidation policies and UI-owned writes. [Class version save](../../backend/src/services/custom-class-service.ts#L495) currently precedes draft cleanup | One feature policy and equivalent save behavior. Test in-flight discard and cleanup failure. Changing transaction scope requires a separate decision |
| Character data · [RPG-424](https://linear.app/rpgtoolsco/issue/RPG-424), [RPG-425](https://linear.app/rpgtoolsco/issue/RPG-425) | Language selection and hydration mix reads with calculations | Fixture parity and bounded batch reads for saved and preview paths |
| Party and Owlbear · [RPG-426](https://linear.app/rpgtoolsco/issue/RPG-426), [RPG-427](https://linear.app/rpgtoolsco/issue/RPG-427) | Full-view stream open and overlapping refresh callbacks | Minimal authorized subscription data and explicit refresh owners on reconnect |
| Auth and monitoring · [RPG-428](https://linear.app/rpgtoolsco/issue/RPG-428), [RPG-429](https://linear.app/rpgtoolsco/issue/RPG-429) | [Auth wiring](../../backend/src/plugins/rpgtools-auth.ts) touches Prisma. [Tunnel](../../backend/src/routes/tunnel.ts#L74) forwards directly | Adapter tests preserve account linking, claims, forwarding and failure behavior |
| UI and HTTP maintainers · [RPG-430](https://linear.app/rpgtoolsco/issue/RPG-430), [RPG-431](https://linear.app/rpgtoolsco/issue/RPG-431) | Component barrel cycle, mixed header parser and the ten configuration imports | Cycle removed, isolated parser tests and unchanged limits |
| Remaining callers · [RPG-432](https://linear.app/rpgtoolsco/issue/RPG-432) | Direct equipment fetch, storage access in hooks and schema imports from mixed value modules | Assign each remaining site to a focused change or record a narrow exception, owner and review trigger |

## Alternatives and costs

- **Move code by folder first.** Quick to describe, but moving three draft deletes leaves three different completion contracts. Migrate one operation at a time so reviewers can compare behavior.
- **Let every screen use the generated client.** This saves a wrapper on a simple read. It also makes every caller responsible for ordered writes and cache recovery. Keep the client reusable and expose a feature operation where policy is shared.
- **Add an interface for every dependency.** This makes substitution uniform and adds forwarding code for stable functions. Prefer direct calls to pure functions. Introduce an adapter where an external system, lifecycle or test substitute actually varies.

The chosen approach requires maintaining a small public interface and testing it across callers. During migration, old and new paths coexist. Remove obsolete exports when the last caller moves.

## Review checklist

1. **G** — Resolve the source and final target of every changed import, re-export and lazy load. Check both runtime direction and type visibility. Inspect computed imports manually.
2. **C** — Search the changed bodies for direct HTTP, Prisma, SDK, storage, cache and event calls. Check their owner even if the dependency entered through an argument or global.
3. **R** — Trace one success and one refusal from the caller to storage and back. Identify the authority for access, retries, locks, event timing and cache effects. For a mutation, interleave a second edit or disconnect and verify recovery with the relevant test.
4. **R** — Record each temporary exception by rule, importer, target or call site, rationale, accountable ticket and review trigger. Remove stale entries. A new violation cannot replace a fixed one. Complexity and CRAP remain advisory.

## Review record

**Decision pending.** The walkthroughs above are the author's review against the Phase 1 inventory. No maintainer approval or enforcement is implied. Before enabling the gate, record the reviewer, date, accepted Git revision and any amendments here or in a linked approval on the ADR PR. Re-review changed rules after approval. The reviewed revision anchors the baseline for Phase 3. This proposal changes documentation only.
