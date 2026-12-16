# Check application boundaries

Run from the repository root with the backend development dependencies installed. Both source trees must be present. The checker reads the two TypeScript configs and source files without starting either application or connecting to a database.

```sh
npm --prefix backend run check:architecture
npm --prefix backend run check:architecture -- --list
npm --prefix backend run test:architecture
```

The first command prints counts and cycle members. It exits zero when every current match corresponds to one existing debt entry or one active approval. A new match, stale entry, invalid register or unresolved project module fails the run. Use `--list` to locate an existing match by path, symbol, call ID and current line. The final command runs isolated fixtures, including same-count substitutions and new paths inside a cycle.

## Woodpecker and the advisory report

The pull request, `dev` and `master` validation workflows run `check:architecture` and `test:architecture` immediately after the backend dependency install. The unit step stops on a boundary violation, an invalid approval, stale debt or a failed fixture. There is no complexity or CRAP gate. Security scans, suite dependencies and deploy conditions are unchanged.

Run the following from the repository root with both apps' development dependencies installed. No application build is needed.

```sh
npm --prefix backend run coverage:architecture
npm --prefix backend run report:architecture
```

The first command runs backend unit tests under c8, then frontend unit tests and Chromium under Istanbul. It attempts all suites and exits nonzero if any suite fails or produces no fresh coverage. After interruption or failure, `npm --prefix backend run coverage:architecture -- --resume` reuses only successful outputs with matching commit, input fingerprint and file hash.

The second command writes `backend/reports/architecture.json`. Run it independently for a static report or to inspect an incomplete run. A failed suite for the current inputs is recorded in the JSON and returns a nonzero exit code. Missing, stale, invalid or mismatched coverage leaves affected metrics unknown. A frontend file needs maps from both suites. Neither old coverage files on their own nor the absence of a coverage run can establish a passing test result.

To compare revisions, save the first report outside the checkout. Collect and report again on the second revision using the same tooling and suites.

```sh
npm --prefix backend run report:architecture -- --compare ../previous-architecture.json
```

Paths passed to `--compare` are relative to the repository root or absolute. Check `tools`, `scope`, `suites` and the number of unknown results before interpreting differences. The comparison omits the CRAP threshold delta for different tools, scope or unsuccessful suites. Only share the generated report. Raw coverage, local test logs and collection receipts stay out of version control.

### Reading the JSON

- `commit` is the checkout HEAD. The fingerprint covers app sources, tests, package manifests, lockfiles and test configuration. Use a clean checkout when publishing a comparison.
- `directories` counts distinct importer and target file pairs per directory pair, separating type-only and runtime dependencies. `cycles` lists runtime components. `boundaries` identifies the rule, file, line, dependency or call fingerprint, remediation and any associated ticket. `kind` separates debt, approved deviations and new violations.
- `files` includes per-function name, range, cyclomatic complexity, coverage and CRAP. Lines start at one and columns at zero. ESLint classic complexity scores nested functions and callbacks independently. Implicit class initializers and static blocks are excluded.
- Frontend statements are merged by original start and end coordinates, counting a hit in either suite once. The innermost function containing the statement start receives it. Backend c8 reports mapped line ranges. The innermost function owns a line unless sibling ranges make attribution ambiguous. These estimates measure statements or lines. Branch coverage is a separate metric.
- CRAP uses `CC + CC² × (1 − covered / total)³`, rounded to three decimals. No usable points means `null`. The counts above CC 10 and CRAP 30 are review aids. Check totals for unknowns and individual file mappings when comparing revisions.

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
