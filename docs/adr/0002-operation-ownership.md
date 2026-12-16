# ADR 0002 — Give each operation one owner on each side of HTTP

**Merged into dev on 15 December 2026** · [RPG-418](https://linear.app/rpgtoolsco/issue/RPG-418) · [Source revision 12a7414c](https://github.com/Tackgnol/scvmrack/tree/12a7414c97147ae51e1542062f54ce3dbfbbd1a4)

The [operation map](../agents/operation-flows.md) records current behavior. This decision describes the target. [ADR 0001](0001-custom-class-versioning.md) remains in force. A character keeps the Class Version it was rolled with. New rolls follow the latest eligible version.

## Decision

**Page → Component → Feature hook** is the only path for routed UI to use a feature. It applies to reads, writes, subscriptions and access to shared feature state. A page passes route inputs and navigation callbacks to a component. The component calls a public hook and renders its result. A static page needs no invented feature call.

Name the operation in user terms, such as **discard a draft**. The frontend feature owns outstanding work, the request and all cache effects. The backend service checks the actor, coordinates the write and defines its outcome.

```mermaid
flowchart TD
    Page[Page] --> UI[Component]
    UI --> F[Public feature hook]
    F --> Q[Feature cache policy]
    F --> C[Typed HTTP client]
    F --> A[Storage or Owlbear adapter]
    subgraph Fastify [Fastify HTTP boundary]
        R[Route] --> H[Schemas and HTTP helpers]
    end
    C -. HTTP .-> Fastify
    R --> S[Application service]
    S --> D[Pure domain rules]
    S --> P[Repository]
    S --> E[External adapter]
    P --> DB[(Database)]
```

**Every business operation goes through a service.** Fastify validates request shapes, parses headers, applies rate limits and formats responses. For example, an HTTP helper can read the Owlbear room header. The service decides whether the player may edit and asks a repository for the binding. A simple liveness probe can return a status directly.

Solid arrows show dependencies. The dotted arrow crosses the process boundary. Schemas and domain rules may import the same dependency-free constants, omitted for clarity. The apps share a wire contract via OpenAPI. Neither imports source from the other. Keep TanStack Router, React, the current MUI integration, TanStack Query, Fastify JSON schemas and shared-auth behavior. These rules require no new framework or directory layout.

## Import and review rules

Each row gives a permitted example and a violation. Names for proposed operations are illustrative. Classify a file by the work it does and what importing it loads. Track a mixed module by its specific uses until split.

**Verification key.** G means check the resolved dependency graph. C means check calls in the source, including globals without imports. R means trace the behavior using the [review checklist](#review-checklist). The [local checker](../agents/architecture-check.md) implements the static checks in [RPG-419](https://linear.app/rpgtoolsco/issue/RPG-419). Reviewers verify the documented blind spots and behavior. Woodpecker runs the same checker and fixtures during PR, dev and master validation.

### Frontend

| Caller | Allowed example | Forbidden example | Check |
|---|---|---|---|
| Router and composition roots | Register lazy pages, supply a query client, install shared middleware and mount stable providers | A route loader prefetches feature data, or a root decides whether to discard a draft | G, C, R |
| Page, route wrapper or guard | Validate URL inputs, set metadata, compose layout and pass `draftId` and `onDiscarded` to a screen. Router, translation, theme and local presentation hooks are fine | Call `useAuth`, `useCharacter`, a feature command or `useQuery`, read feature context directly, or pass an imported operation to a child | G, C, R |
| Component | A template or organism calls a public feature hook at the top level, renders loading and errors, confirms intent and calls a returned command. A leaf can use props alone | Import a page or its styles, call a feature's standalone operation, build query keys, use raw Query hooks, access transport or read storage | G, C, R |
| Shared provider and consumers | A provider keeps one editor alive. A header component calls a public status hook. A sheet component asks for edit commands | Each consumer creates a queue, a page reads a provider to decide a redirect, or a component gets a raw client through context | G, C, R |
| Feature hook and internal operations | Coordinate draft writes, invoke the typed client and delegate cache work to the feature's own policy | A hook controls browser history or reaches into another feature's mutation state | G, C, R |
| Query ownership | The classes feature defines keys, cancellation, optimistic updates, rollback, invalidation and reconciliation for class data | A party hook constructs `["classes","drafts"]` or writes a character detail directly | G, C, R |
| Typed HTTP client | [draft.ts](../../frontend/src/api/draft.ts) uses `client.POST` and `unwrapApiResult`, passes cancellation and requires data where the contract requires a body | An endpoint wrapper imports a page, starts a save retry loop or displays a toast | G, C |
| Storage and Owlbear adapters | A feature passes a scoped draft to a session storage adapter or asks the room adapter for the current player | A component calls `sessionStorage` or the Owlbear SDK directly. An adapter chooses who owns a character | G, C, R |
| Cross-feature call | Joining a party requests the character feature's public `refreshRoster()` after success | The party feature imports a private character key builder or an editor ref | G, R |

**Class Creator example.** `ClassCreatorPage` passes validated IDs and navigation callbacks to `ClassCreatorScreen`. The screen calls `useClassCreatorSession`, presents the draft and asks for confirmation. Its handler awaits `discard()` and calls `onDiscarded()` only on the documented success outcome for the still-active visit. The page chooses the destination. On failure the screen shows the localized recovery action. An existing component can play the screen role. Avoid adding a wrapper that only forwards props.

A hook returns the view state and commands that its consumer needs. Keep imperative operations behind hooks at the UI boundary. Inside the feature, document inputs, outcomes, failures, cancellation and when each promise resolves relative to cache updates. Features may call another feature's named public operation. If that creates a cycle, coordinate both public interfaces in their nearest common workflow.

Apply the rule to behavior wherever the caller lives. A page-local child, helper, higher-order wrapper, `beforeLoad`, lazy import or barrel must not hide a feature call. Move the caller into a real component. A component that reaches directly for `useQueryClient` or an API wrapper still bypasses the feature. Explicit type-only public contracts and pure presentation helpers are safe.

### Shared state and lifetime

The arrows describe who asks for work. They do not dictate the React tree. Providers can wrap the entire app. TanStack Query keeps server data. Context can provide scoped dependencies, shared application state and long-lived workflows. Keep a single source for each value. Avoid mirroring query results in context or exposing an entire mutable store when a consumer needs one status. A public hook may select from context without starting another request, editor or subscription.

Both [web](../../frontend/src/main.tsx) and [Owlbear](../../frontend/src/obr-entry.tsx) mount [CoreProviders](../../frontend/src/CoreProviders.tsx) above their content. [CharacterProvider](../../frontend/src/CharacterContext/CharacterContext.tsx) calls [useCurrentCharacter](../../frontend/src/hooks/useCurrentCharacter.ts#L119), which creates the editor. Keep one live editor per mounted root and active character. The header and sheet should consume that same workflow through narrow hooks. Standalone Owlbear entry points compose components that call hooks directly. They need no artificial routing layer.

**Migration risk.** The current hook [pushes browser history](../../frontend/src/hooks/useCurrentCharacter.ts#L201) and installs a [navigation guard](../../frontend/src/hooks/useCharacterNavigationGuard.ts). Move history observation, blocking and redirects to routing code. A component can connect the guard to the editor's public flush command and report outcomes to navigation callbacks. Keep the provider stable across route changes. Test blocked navigation, failed saves, resumed navigation and independent Owlbear startup. Track the editor in [RPG-311](https://linear.app/rpgtoolsco/issue/RPG-311) and remaining route consumers in [RPG-432](https://linear.app/rpgtoolsco/issue/RPG-432).

### Failure cases to test when moving a caller

| Risk | Evidence to require |
|---|---|
| A new component delays a read or remounts on each ID change | Compare request counts and timing for new, resumed and saved drafts. Preserve parallel reads where possible. First autosave must not reset the form or start a second writer. |
| A late result changes the wrong screen | Switch character, room or account during a pending operation. Reconcile only the original scope. Never redirect a new visit or restore signed-out data. Distinguish auth still loading and offline failure from confirmed denial. |
| A second consumer starts another workflow | Mount the header and sheet together, exercise Strict Mode setup and cleanup, then switch routes. Check one live queue per editor, one subscription per intended owner and cleanup after unmount. Independent tabs may each subscribe. |
| A retry repeats a successful write | Simulate a lost response and a successful delete followed by failed refresh. Recover the failed step without replaying a completed delete. Preserve save identity and the conflict and retry rules below. |

### Backend

| Caller | Allowed example | Forbidden example | Check |
|---|---|---|---|
| Fastify route | Validate the wire shape, read `request.appSession`, parse headers, call a service with plain inputs and `request.log`, translate the result | Query Prisma, import a repository, check party ownership, perform outbound `fetch` or compute game outcomes | G, C, R |
| HTTP helper | Read a room header or configure a per-client rate limit | Call a repository or external API, load a binding or decide if the player may edit | G, C |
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

**Target.** Keep the controller and service split. Move the direct fetch to the typed equipment client. The inventory component calls the public equipment hook. The feature owns loading state and hands a successful result to the editor's add operation. The read itself neither mutates a sheet nor publishes an event. Review a hit, a stale ID with a key, a miss and an I/O failure.

### Save while another edit is pending

**Current check.** [The editor](../../frontend/src/hooks/useCharacterEditor.ts) can send A, queue B and lose A's response. [Character update](../../backend/src/services/character-service.ts#L565) delegates to [the transaction](../../backend/src/repositories/character-repository.ts#L199). The save receipt and version-guarded update commit together. The server announces only a newly saved change and returns a hydrated sheet on replay.

**Target.** Preserve this ordering. The editor serializes writes, retries a transient failure with the identical body and `saveId`, overlays B on the returned sheet and gives B a new ID when sent. Keep the active locale's detail query out of ordinary per-save refetches. On 409 halt and clear the queue before refreshing. Never automatically retry a 429. Review the [lost-response test](../../frontend/test/unit/hooks/useCharacterEditor.test.ts#L429) and [conflict test](../../frontend/test/unit/hooks/useCharacterEditor.test.ts#L346) together. A generic HTTP retry cannot decide which edits belong to a save.

### Target ownership for the next three refactors

| Operation and entry | Service, I/O and ordering | Completion, failure and verification |
|---|---|---|
| **Discard a Custom Class draft.** Editor, saved-class prompt and My classes components use the same public discard hook. | Coordinate with [autosave](../../frontend/src/components/organisms/class-creator/ClassCreator/useDraftAutosave.ts#L189). Wait for a pending first write, select its returned ID, then issue one typed DELETE if a record exists. The class service checks the author and delegates deletion to the repository. | After success clear the local mirror through storage, remove the discarded detail and await the list refresh before navigation. Keep recoverable state on delete failure. No automatic replay of DELETE or event. Test all [three entry points](../agents/operation-flows.md#autosave-and-three-ways-to-discard) and a failed refresh after successful deletion. |
| **Hydrate a sheet.** Saved read, preview, PATCH and Getting Better share one service entry point. | Split [getCharacterFull and hydrateCharacterRow](../../backend/src/lib/get-character-full.ts#L790) into input collection, parallel batched repository reads, any dependent reads and deterministic assembly. Preserve the pinned Class Version. Previews supply their own row. | The feature reconciles the localized result. Assembly performs no I/O, retry, cache update or publication. Compare English and Polish outputs for classless, Built-in and used Custom Classes. Check query counts and verify preview never reads a persisted character. |
| **Open party presence.** A party component calls a public hook. The party feature opens the stream and owns reconnect. | Replace [the full party read](../../backend/src/routes/parties/index.ts#L337) with a service that authorizes before headers and returns member IDs and the eligible owned character ID, if any. No class lookup. The transport subscribes, sends the snapshot, then registers eligible presence via the bus. | The bus tracks connection counts and emits presence transitions. A GM observing registers no player. The route encodes SSE, maintains heartbeat and releases resources exactly once on close, abort or write failure. Reconnect repeats authorization and refreshes party data. Owlbear reacts through its own callbacks. Test denial, two tabs, last disconnect and [reopen](../../frontend/test/unit/hooks/usePartyStream.test.ts). |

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

### Migration order and existing debt

These are migration tasks. The Phase 3 baseline identifies existing violations by rule, importer and resolved symbol or call site. Each needs a removal ticket. Delete resolved entries in the same change. The baseline cannot authorize a new caller, even when the count falls. Preserve [#110](https://github.com/Tackgnol/scvmrack/pull/110)'s repository and service moves and [#112](https://github.com/Tackgnol/scvmrack/pull/112)'s typed draft client.

| Owner and order | Existing debt or risk | Exit evidence |
|---|---|---|
| Architecture tooling · [RPG-419](https://linear.app/rpgtoolsco/issue/RPG-419), [RPG-420](https://linear.app/rpgtoolsco/issue/RPG-420) | Mixed modules and existing cycles need a baseline | Track the exact edges and call sites from the merged baseline. Verify aliases, barrels, dynamic imports, cycles and type-only cases locally and in CI |
| Custom Classes · [RPG-421](https://linear.app/rpgtoolsco/issue/RPG-421), [RPG-422](https://linear.app/rpgtoolsco/issue/RPG-422), [RPG-423](https://linear.app/rpgtoolsco/issue/RPG-423) | Three invalidation policies and UI-owned writes. [Class version save](../../backend/src/services/custom-class-service.ts#L495) currently precedes draft cleanup | One feature policy and equivalent save behavior. Test in-flight discard and cleanup failure. Changing transaction scope requires a separate decision |
| Character data · [RPG-424](https://linear.app/rpgtoolsco/issue/RPG-424), [RPG-425](https://linear.app/rpgtoolsco/issue/RPG-425) | Language selection and hydration mix reads with calculations | Fixture parity and bounded batch reads for saved and preview paths |
| Party and Owlbear · [RPG-426](https://linear.app/rpgtoolsco/issue/RPG-426), [RPG-427](https://linear.app/rpgtoolsco/issue/RPG-427) | Full-view stream open and overlapping refresh callbacks | Minimal authorized subscription data and explicit refresh owners on reconnect |
| Auth and monitoring · [RPG-428](https://linear.app/rpgtoolsco/issue/RPG-428), [RPG-429](https://linear.app/rpgtoolsco/issue/RPG-429) | [Auth wiring](../../backend/src/plugins/rpgtools-auth.ts) touches Prisma. [Tunnel](../../backend/src/routes/tunnel.ts#L74) forwards directly | Adapter tests preserve account linking, claims, forwarding and failure behavior |
| UI and HTTP maintainers · [RPG-430](https://linear.app/rpgtoolsco/issue/RPG-430), [RPG-431](https://linear.app/rpgtoolsco/issue/RPG-431) | Component barrel cycle, mixed header parser and the ten configuration imports | Cycle removed, isolated parser tests and unchanged limits |
| Remaining callers · [RPG-432](https://linear.app/rpgtoolsco/issue/RPG-432) | Page-level feature access, editor navigation, direct equipment fetch, storage access in hooks and schema imports from mixed value modules | Assign each remaining site to a focused change or obtain approval in the [exception register](#exception-register) |

## Exception register

**Approved deviations: none.** This section is the only authority for deliberate departures from the boundary rules. Shared providers following the lifetime rules above need no exception.

If an external contract makes the normal path impossible, isolate the minimum behavior in one adapter. Before merging, add one entry here with the rule, exact importer, target symbol and call site, evidence of the constraint, attempted compliant approach, owner, tracking issue, regression test, reviewer, approved revision, expiry or review trigger and removal plan. Link to it from the checker and ticket. Reject broader use, expired entries and stale references. No inline suppressions, directory exemptions or separate approval lists.

## Alternatives and costs

- **Call public hooks from pages.** This saves a component in small flows but gives developers two places to look for data access. Keep the call in the component that presents the result. Shared providers can still outlive that component.

- **Move code by folder first.** Quick to describe, but moving three draft deletes leaves three different completion contracts. Migrate one operation at a time so reviewers can compare behavior.
- **Let every screen use the generated client.** This saves a wrapper on a simple read. It also makes every caller responsible for ordered writes and cache recovery. Keep the client reusable and expose a feature operation where policy is shared.
- **Add an interface for every dependency.** This makes substitution uniform and adds forwarding code for stable functions. Prefer direct calls to pure functions. Introduce an adapter where an external system, lifecycle or test substitute actually varies.

The chosen approach requires maintaining a small public interface and testing it across callers. During migration, old and new paths coexist. Remove obsolete exports when the last caller moves.

## Review checklist

1. **G** — Resolve the source and final target of every changed import, re-export and lazy load. Check both runtime direction and type visibility. Inspect computed imports manually.
2. **C** — Search the changed bodies for direct HTTP, Prisma, SDK, storage, cache and event calls. Check their owner even if the dependency entered through an argument or global.
3. **R** — Trace one success and one refusal from the caller to storage and back. Identify the authority for access, retries, locks, event timing and cache effects. For a mutation, interleave a second edit or disconnect and verify recovery with the relevant test.
4. **R** — For a UI change, trace the page inputs, consuming component, public hook and return callback. Identify which state survives a remount. Test stale responses and count active writers or subscriptions.
5. **G, C, R** — Remove resolved baseline sites and check the [exception register](#exception-register) for exact scope and continued need. A new violation cannot replace a fixed one. Complexity and CRAP remain advisory.

## Review record

On 15 December 2026, Tackgnol merged [#116](https://github.com/Tackgnol/scvmrack/pull/116) at [1594cd0c](https://github.com/Tackgnol/scvmrack/commit/1594cd0cd0b3eebbbd4aa6797dda5731769bfb4a) into dev after reviewing the required frontend component and the Fastify HTTP boundary. The merge records the decision. [#117](https://github.com/Tackgnol/scvmrack/pull/117) added the checker and migration baseline. [Merged dev at 9f6db673](https://github.com/Tackgnol/scvmrack/tree/9f6db673a16e3889b4cd8b35ccefa0426d3bb0a9) is the comparison point for CI. Review rule changes and deliberate deviations separately.
