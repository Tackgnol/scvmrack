# Check application boundaries

Run from the repository root with the backend development dependencies installed. Both source trees must be present. The checker reads the two TypeScript configs and source files without starting either application or connecting to a database.

```sh
npm --prefix backend run check:architecture
npm --prefix backend run check:architecture -- --list
npm --prefix backend run test:architecture
```

The first command prints counts and cycle members. It exits zero when every current match corresponds to one existing debt entry or one active approval. A new match, stale entry, invalid register or unresolved project module fails the run. Use `--list` to locate an existing match by path, symbol, call ID and current line. The final command runs isolated fixtures, including same-count substitutions and new paths inside a cycle.

## Add a read and a mutation

Suppose a player wants a private note on a saved character. Consider two new operations on `/api/characters/:id/note`, a GET to read the note and a PUT to replace it. These hypothetical routes illustrate how to extend the [HTTP index](operation-index.md). The note is private to the signed-in account that owns the character. Party viewers and Owlbear players with only a seat assignment cannot read or change it.

1. **Define the contract.** Model both responses as `{ text: string, version: number }`. Return empty text and version zero for an owned character with no note. A PUT sends bounded text and `expectedVersion`. Add Fastify parameter, body and response schemas alongside the [character schemas](../../backend/src/schemas/character.ts), including the error statuses below. Register both handlers in [characters/index.ts](../../backend/src/routes/characters/index.ts) and pass the validated ID, `request.appSession` and any body to the service. Take the actor from the session.
2. **Authorize each operation.** The [character service](../../backend/src/services/character-service.ts) already distinguishes reading a sheet from editing one. Give the private note its own stricter owner check. Require an authenticated account, then pass the account and character IDs to an owner-scoped repository query. A missing character and another account's character both return 404. On PUT, check ownership and the expected version atomically with the write, increment the version and return the committed note. Keep the note out of shared sheet responses and party events.
3. **Map failures.** Reject an invalid body at the HTTP boundary with 400. Return a failed `ServiceResult` for a missing session (401), anonymous account (403), unavailable character (404) or stale version (409). Both handlers use [sendServiceError](../../backend/src/errors.ts#L124) to serialize expected failures with the request ID and propagate server failures to the central error handler. A failed database lookup must never become an empty note.
4. **Connect the screen.** With the development backend on port 3000, run `npm --prefix frontend run generate-api`. Put typed `client.GET` and `client.PUT` calls behind a public `useCharacterNote(characterId)` hook, following the [typed draft client](../../frontend/src/api/draft.ts). A page supplies the ID and navigation callback to a screen. The screen calls the hook, distinguishes loading from an empty note, and offers Save only after the read succeeds.
5. **Reconcile the cache.** The feature owns a key such as `["character-note", accountId, characterId]`. Enable the read only after the account resolves. Forward the query's abort signal and cancel an outstanding read for that key before saving. Keep the draft in the form until success. On success cache the returned text and version under the captured key only if the account is still current. No sheet or roster refetch is needed. On 409 retain the draft, refresh only that note and let the player compare changes. On a network failure preserve the draft and offer recovery. Never replay a stale write automatically.

For example, GET returns `{"text":"","version":0}`. PUT with `{"text":"Ask the GM","expectedVersion":0}` returns `{"text":"Ask the GM","version":1}`. A second tab still sending version zero gets 409 and keeps its unsaved text.

Test the authorized read, denied access, first save and stale write using the patterns in [characters-route.test.ts](../../backend/tests/unit-be/characters-route.test.ts) and [character-service.test.ts](../../backend/tests/unit-be/character-service.test.ts). Exercise two competing writes against the database and verify that only one advances the version. In the frontend, delay a GET until after PUT completes and switch accounts during a save. Check that neither response restores stale or private data. See [character cache tests](../../frontend/test/unit/api/characterCache.test.ts) and [editor tests](../../frontend/test/unit/hooks/useCharacterEditor.test.ts).

When adding routes, record the registrations and client sites in the index. Run `npm --prefix backend run check:architecture` locally and inspect any new import or call with `--list`. For example, a `page-feature` finding on `useCharacterNote` means the page is calling the hook directly. Move that call into the screen, rerun the check and run the [project tests](../../AGENTS.md). A clean dependency check cannot prove the owner predicate or the order of cache updates.

## Woodpecker and the advisory report

The pull request, `dev` and `master` validation workflows run `check:architecture` and `test:architecture` immediately after the backend dependency install. The unit step stops on a boundary violation, an invalid approval, stale debt or a failed fixture. There is no complexity or CRAP gate. Security scans, suite dependencies and deploy conditions are unchanged.

Install development dependencies for both apps. Run these commands from the repository root on the revision you want to measure.

```sh
npm --prefix backend run test:coverage && npm --prefix backend run report:architecture
```

The existing coverage command runs backend unit tests under c8, then frontend unit and browser tests under Istanbul. The browser defaults to Chromium. The command clears the previous merged JSON first and stops on a failed suite. The shared merge step uses `istanbul-lib-coverage` and writes HTML, text, LCOV and JSON. Run the entire chain after changing revisions or editing sources. The report requires `backend/coverage/coverage-final.json` and trusts the operator to have collected it on this checkout. Running the merge step alone cannot establish that the suites passed.

The report writes `backend/reports/architecture.json`. To compare two clean revisions, save each JSON and diff the `totals`, `directories`, `cycles` and `boundaries` fields. Check tool versions and unknown counts first. Keep generated coverage and logs out of version control.

- Directory edges count distinct file pairs, separated by runtime and type imports. Each boundary finding includes the rule, file, line, import or call identifier, remediation and any associated ticket.
- ESLint's classic complexity rule scores each function and callback separately. The adapter reads the rule's numeric result through ESLint's internal rule API. Run the fixtures after upgrading ESLint. If a file cannot be measured, the report marks it `unmeasured`, finishes the other files and exits nonzero.
- Istanbul merges statements by source range. A hit in either frontend suite counts once. The innermost function owns each statement start or mapped backend line. Lines shared by sibling functions are skipped. These are statement and line measures, not branch coverage.
- CRAP uses `CC + CC² × (1 − covered / total)³`. Missing or out-of-range data and functions with no usable points score `null`. The report counts CC above 10 and CRAP above 30 for review.

## Reading the result

[ADR 0002](../adr/0002-operation-ownership.md) defines the rules. [The policy](../../backend/scripts/architecture/policy.ts) names the checks and prints the suggested fix for each new finding.

| Rule | Why the match needs attention |
|---|---|
| `page-feature` | A route entry reaches a feature or context. Pass inputs and navigation callbacks to a consuming component. |
| `ui-internals` | A UI caller reaches Query internals, a standalone operation, storage, transport or an SDK. Use a public feature hook. |
| `ui-upward`, `feature-routing` | A lower layer reaches into a page or routing. Move shared UI down and keep navigation decisions at the route. |
| `route-service`, `plugin-io` | HTTP or plugin code reaches persistence, business code or external I/O. Delegate to a service or the appropriate adapter. |
| `domain-io`, `service-layer`, `persistence-layer` | A calculation depends on I/O or a layer imports an implementation belonging to another layer. Keep infrastructure types behind their contracts. |
| `schema-runtime` | A schema depends on a mixed implementation. Extract dependency-free values. |
| `app-boundary`, `computed-import` | A production import crosses apps, reaches test code or has no statically reviewable target. |
| `runtime-cycle` | The directed import participates in a runtime cycle. Remove the dependency or import a lower-level definition. |

## Retiring existing debt

The [initial inventory](../../backend/scripts/architecture/baseline.txt) was captured on [1594cd0c](https://github.com/Tackgnol/scvmrack/tree/1594cd0cd0b3eebbbd4aa6797dda5731769bfb4a) for review. Each row has a removal ticket, rule, importer and resolved dependency or call fingerprint. The table above gives the reason by rule. Counts include both imports and calls and can overlap within a file.

1. Find the affected entries with `--list`. Follow the ticket and inspect the operation, including the completion and failure paths.
2. Fix the caller and add a regression test. Run the check and remove exactly the `STALE` rows for the resolved findings. Breaking a cycle can retire several edges at once.
3. Re-run the check. Review the baseline diff alongside the source diff. Never trade a fixed site for a new one. There is no update mode. A changed call fingerprint needs review even when the file and count stay the same.

An import key includes the resolved module and original symbol. `#*` identifies a concrete namespace, side-effect or whole-module dependency. It never matches other symbols as a wildcard. Call IDs hash the enclosing declaration name and expression with normalized line endings. In a strongly connected component every directed module edge is tracked individually. The checker consumes each matching record once.

## Approved departures

The [ADR register](../adr/0002-operation-ownership.md#exception-register) is the only approval source. The migration inventory grants no new permissions. For a genuinely unavoidable departure, follow the ADR review process and replace its empty-state sentence with one fenced `json` object per approved site under the same heading.

Each object must contain nonempty strings for `site` (the entire `--list` line including line number), `owner`, `issue` (RPG identifier), `constraint`, `attempt`, `test`, `reviewer`, `revision` (full commit SHA), `expires` (first invalid UTC date in YYYY-MM-DD format) and `removal`. Matching is literal. Reviewers verify the linked evidence, approval and regression test. A moved site requires a fresh review.

## What still needs review

- The scanner resolves project paths, index files, NodeNext specifiers, explicit type imports and re-exports, literal lazy imports and side effects. External packages are classified by specifier. Generated `frontend/src/api/schema.ts` and declaration files are skipped as implementations. Their importers are checked.
- The policy recognizes project conventions such as `pages/`, `router/`, `components/`, `hooks/`, `features/`, `routes/` and `services/`. Legacy backend `lib/` is treated conservatively. Confirm module roles, mixed exports and hook visibility when changing structure. Update fixtures when adding a new layout or API client.
- Helper traversal is conservative. A mixed helper or star barrel may load unrelated code. The AST checks common calls and globals, without proving arbitrary data flow through callbacks, injected clients, reflection or dynamically selected properties. Review renamed wrappers, authorizations, retries, provider lifetimes and cache ordering by tracing the actual operation.
- Keep the regular type checks and behavior tests. The architecture checks and advisory metrics cover separate questions.
