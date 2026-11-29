---
title: 'Failure announcements match the list when calls on one todo overlap'
type: bugfix
ticket: '18'
created: '2026-11-29'
status: built
baseline_revision: 'f4a5910da56fcd764db83b2552c5249224795e30'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md'
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** When edits, completions and deletes of one todo are queued together, the mutation helper's failure announcements contradict the list (retro R3, R4): an edit/toggle failure says the todo is "back"/"still open" while a queued delete keeps the row gone; a queued delete's 404 announces "Deleted" right after "deleted elsewhere"; a toggle undone at once with both PATCHes failing names the wrong verb; a failed delete re-inserts at the index captured at apply time, a stale slot once other rows moved. Tests also miss the PATCH write timeout (R8) and the whole-character cut for the edit, reopen, delete and add leads (R7).

**Approach:** Build the edit/complete/reopen failure text from the list as it stands after the revert (verb from the shown `completed`, a lead without "back"/"still" when the row is gone); mark a todo's chain once a follow-up answers 404 and announce no "Deleted" from it afterwards; re-insert a reverted row beside its neighbours. Add the missing unit tests.

## Boundaries & Constraints

**Always:** all strings stay in `messages.ts` (AD-14); `quote()` used for every `{t}`; the final list state of every existing test is unchanged; a delete's 404 with no earlier 404 on that todo still announces "Deleted" (AD-13); `MutationSpec`'s public shape and `MutationHelper`'s API stay the same.

**Never:** change `client.ts` (R8 is a test gap only); touch the e2e `quoteText` helper (that is backlog #77); change the `lastNotFound` record or the list area's de-duplication; add retries or new request kinds.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Edit fails, delete queued | `[A]`; edit A held, delete A queued; edit → 503; delete → 204 | row stays gone; announces `failure` "Couldn't save your edit to “A”. {reason}", then `status` "Deleted “A”." | no "back as it was" |
| Toggle fails, delete queued | as above with complete/reopen | "Couldn't mark “A” done. {reason}" / "Couldn't reopen “A”. {reason}" | no "still open/done" |
| 404 then queued delete | edit (or toggle) A held, delete A queued; edit → 404; delete → 404 | "“A” was deleted elsewhere." once; no "Deleted" announced; delete resolves `ok` | — |
| Toggle undone, both fail | open A; complete, then reopen at once; both → 503 | A open throughout; both failures say "Couldn't mark “A” done, so it's still open. {reason}" | verb follows what the list shows |
| Delete reverts after list moved | `[B, A, C]`; delete A held; add D on top (`[D, B, C]`); delete → 503 | list `[D, B, A, C]` (after B); if B gone too, before C; if both gone, clamped old index | "back in the list" lead unchanged |

</intent-contract>

## Code Map

- `apps/web/src/todos/mutations.ts` -- the helper. `Entry` (l.100) holds `base`/`index`; `applyToCache` (l.157) captures them; `writeTodo` (l.145) inserts at `index` or on top; `revert` (l.175) rebuilds from `base`, re-applies later pending entries and copies `index` to them (l.184) — copy the neighbours too. `Chain` (l.115) gets the 404 flag; `execute` (l.231) sets it in the failure branch for a `follow-up` with `not-found`, and skips `successText` when it is set (success branch l.262). `failureText` runs inside `settle` after `revert` (l.251-257), so it can read the cache. `setCompleted` (l.324) captures `completed`/`description` at click time — read the shown todo after the revert instead, as `editDescription` already does with `shown()` (l.340). `deleteTodo` (l.351) swallows its own 404 in `send`.
- `apps/web/src/todos/messages.ts` -- `lead` table (l.53), `reasonFor` (l.68), `failureMessage` (l.80), `messages` export (l.91). Add the row-gone leads here.
- `apps/web/src/todos/mutations.test.ts` -- `setup`, `held`, `flush`, `problem` helpers (l.35-72); `heldPatches` (l.445) and `heldRequests` (l.827) are local to their `describe` blocks. Existing delete-revert test (l.880) expects `[second, first]` → keep passing.
- `apps/web/src/todos/messages.test.ts` -- whole-character test (l.67) covers added, deleted, deletedElsewhere, complete only.
- `apps/web/src/api/client.test.ts` -- write-timeout tests for POST (l.160) and DELETE (l.211) using `stall()`; `updateTodo` is the PATCH call.
- `_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md` -- Voice and Tone tables (l.70-104): document the new leads and the suppressed "Deleted".

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/src/todos/messages.ts` -- add leads for an edit, complete or reopen whose row a queued delete keeps gone: "Couldn't save your edit to “{t}”." / "Couldn't mark “{t}” done." / "Couldn't reopen “{t}”." and a composer (lead + `reasonFor`) -- the list shows no row, so the lead claims nothing about it.
- [x] `apps/web/src/todos/mutations.ts` -- (a) `setCompleted` and `editDescription` failure text read the todo from the cache after the revert: row present → verb from its `completed` (`complete` lead if open, `reopen` if done) and its shown text; row absent → the row-gone lead with the call's own verb and the click-time text; `not-found` stays `deletedElsewhere`. (b) chain flag set on a follow-up's `not-found`; a later success on that chain announces no `successText`. (c) record the ids of the row's neighbours above and below at apply time; revert re-inserts after the one above if present, else before the one below, else at the clamped index, else on top; `revert` carries neighbours to later entries as it does `index`. Update doc comments.
- [x] `apps/web/src/todos/mutations.test.ts` -- one test per I/O matrix row, asserting both the announce calls (in order) and the final list.
- [x] `apps/web/src/todos/messages.test.ts` -- extend the whole-character test to the add, edit, reopen and delete leads and the new row-gone leads.
- [x] `apps/web/src/api/client.test.ts` -- a PATCH (`updateTodo`) with no response for 15 s is aborted and rejects as `network`, and not before, leaving no timer.
- [x] `_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md` -- add the row-gone leads and the "no Deleted after deleted elsewhere" rule to the Overrides table.

**Acceptance Criteria:**
- Given the existing suite, when it runs, then every pre-existing test passes unchanged.
- Given any matrix scenario, when its calls settle, then no announcement states something the list does not show.

## Implementation Notes

- `messages.ts`: `rowGoneLead` (edit/complete/reopen) and `rowGoneFailureMessage` (lead + `reasonFor`), exported on `messages`.
- `mutations.ts`: `Entry.index` became `Entry.slot` (`{index, above, below}`); `insertionPoint` picks after-above, before-below, clamped index, top. `Chain.notFound` is set on a follow-up's `not-found`, cleared when a create executes, and suppresses `successText`. Toggle and edit failure texts read the reverted cache via `shown(id)`.
- A toggle's `not-found` still quotes the click-time text, as before.

## Plan Change Log

## Review Triage Log

### 2026-11-29 — Review pass
- verdicts: 1 findings — high 0, medium 0, low 1, false 0, maybe-false 0
- findings:
  - `[low]` `[patch]` `Chain.notFound` is lost once the chain empties, so a delete made later (not queued) on a row still shown after an edit/toggle 404 announces "Deleted" after "deleted elsewhere", while the `deleteTodo` doc comment and EXPERIENCE.md promised suppression for any earlier 404 — real but rare (the row is visible only until the settle-time refetch) and outside the ticket's queued case; a code fix would add a guard, so the patch is the direct correction: the `deleteTodo` and `Chain.notFound` comments, the `deleted` comment in `messages.ts` and both EXPERIENCE.md delete rows now say the suppression holds for a delete queued behind a call answered 404. Tests re-run green.

## Design Notes

Reading the cache after the revert is what `editDescription` already does; extending it to toggles fixes R3's verb bug without capturing more state. The neighbour rule matches "a reverted delete returns beside its neighbours" (ticket Verify); the index stays as the last fallback so the existing test (`[second, first]`) keeps its slot.

## Verification

**Commands** (prefix `export PATH=$HOME/.nvm/versions/node/v26.13.1/bin:$PATH;`):
- `pnpm vitest run --project unit apps/web/src/todos apps/web/src/api` -- expected: all pass
- `pnpm test` -- expected: all pass
- `pnpm typecheck` -- expected: no errors

## Auto Run Result

Status: built

**Summary:** Failure announcements now match the list when calls on one todo overlap (#78, retro R3/R4/R7/R8, action A10). Edit/complete/reopen failure text is read from the list after the revert: the verb follows what the list shows, and if a queued delete keeps the row gone the lead claims nothing about it. A delete queued behind a call answered 404 announces no "Deleted". A reverted delete returns beside its old neighbours. Missing tests were added for the PATCH write timeout and for whole-character cuts in every lead.

**Files changed:**
- `apps/web/src/todos/messages.ts`: row-gone leads (`rowGoneLead`, `rowGoneFailureMessage`).
- `apps/web/src/todos/mutations.ts`: `Slot` with neighbour ids and `insertionPoint`; `Chain.notFound`; failure texts read after the revert.
- `apps/web/src/todos/mutations.test.ts`: one test per I/O matrix row.
- `apps/web/src/todos/messages.test.ts`: whole-character cut for the add, edit, reopen, delete and row-gone leads.
- `apps/web/src/api/client.test.ts`: the 15 s abort on PATCH.
- `_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md`: Overrides rows for the new leads and the suppressed "Deleted".

**Review findings:** 1 patched (low: doc wording narrowed to a delete queued behind a call answered 404). 0 deferred, 0 rejected.

**Follow-up review recommended:** false (patched: high 0, medium 0, low 1).

**Verification:** `pnpm vitest run --project unit apps/web/src/todos apps/web/src/api` passed (225 tests). `pnpm test` passed (27 files, 642 tests). `pnpm typecheck` was clean. On the old `mutations.ts`, 8 of the new tests failed. The matrix audit covered all 5 rows.

**Residual risks:** A delete made after the chain empties, on a row still shown after a 404 and before the refetch, still announces "Deleted" (documented as such). A toggle's 404 quotes the text from the time of the click. The e2e suite was not run.
