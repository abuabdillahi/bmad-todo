---
title: 'Failure announcements match the list when calls on one todo overlap'
type: bugfix
ticket: '18'
created: '2026-11-29'
status: built
baseline_revision: 'e3676cdd8b17237aa99848bb69a35eb902c6b264'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Problem:** When calls on one todo overlap, the optimistic-mutation helper's failure messages contradict the list. A failing edit or toggle with a queued delete says the todo is "back" or "still open/done" while the row stays gone. A queued delete's 404 announces "Deleted" right after "was deleted elsewhere". A toggle undone at once, with both PATCHes failing, names the wrong verb. A failed delete re-inserts at the index captured when it was applied. The 15 s write abort is untested on PATCH, and the whole-character cut is untested for the add, edit, reopen and delete leads (retrospective A10: R3, R4, R7 leads, R8).

**Approach:** Each failure text is chosen after the revert, from what the list shows then. A chain that announced a follow-up's `not-found` makes a later delete's success silent. A reverted delete is placed beside the neighbours it had, falling back to the old index. Missing unit tests are added.

## Boundaries & Constraints

**Always:** The final list state stays exactly as it is today in every overlap (2.19's tests stay green). Keep composition `lead + " " + reason`. All strings live in `messages.ts` (AD-14). Each failure is still announced once, kind `failure`.

**Never:** No change to the API contract, `client.ts` behaviour, the e2e `quoteText` helper (#77), the announcer, or the components. No new dependencies. Do not delete or loosen an existing test assertion.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Edit fails, delete queued | edit "Buy milk"→"Buy oat milk" (503), then delete queued | row stays gone; edit announces `Couldn't save your edit to “Buy milk”. <reason>` (no "back") | delete then announces Deleted or its own failure |
| Toggle fails, delete queued | complete (or reopen) 503, delete queued | row stays gone; `Couldn't mark “{t}” done. <reason>` / `Couldn't reopen “{t}”. <reason>` | — |
| Edit and queued delete both fail | edit 503, then delete 503 | row back with pre-edit text; delete lead quotes the restored text "Buy milk" | — |
| Edit 404, delete queued | edit 404, delete then 404 | one announcement: `“{t}” was deleted elsewhere.`; no "Deleted" | delete still resolves `ok`, never reverts |
| Plain delete 404 | delete alone, 404 | `Deleted “{t}”.` (unchanged) | — |
| Toggle undone at once, both fail | complete then reopen on an open todo, both 503 | row open; both announce `Couldn't mark “{t}” done, so it's still open. <reason>` | — |
| Delete fails after adds/deletes in flight | list [A, B, C], delete B, then a todo is added on top and A is deleted, delete B fails | B returns directly above C (below its old upper neighbour if that is still there, else above its old lower one) | neither neighbour left: old index, clamped |
| PATCH stalls | `updateTodo` no response 15 s | aborted at 15 s, not before; rejects `network`; no timer left | — |

</intent-contract>

## Code Map

- `apps/web/src/todos/mutations.ts` -- the helper. `Entry.index` (line 107) is set in `applyToCache` (:157) and copied in `revert` (:184); `writeTodo` (:145) inserts at it. `failureText` is called in `execute` (:255) **after** `revert`, so reading the cache there sees the restored list; `editDescription`'s `shown()` (:340) already does this. `Chain` (:115) holds per-todo flags; `createFailed` is reset when a create executes (:240) — reset any new flag in the same place. Success text is announced at :263.
- `apps/web/src/todos/messages.ts` -- `lead` (:53), `reasonFor` (:68), `failureMessage` (:78). Add the three "row is gone" leads here; reuse `reasonFor`.
- `apps/web/src/todos/mutations.test.ts` -- helpers `setup`, `heldPatches` (:445), `heldRequests` (:827), `problem`, `flush`. The overlap test at :984 pins final list state; extend nearby. The delete-failure test at :881 pins old-slot restore for `[second, first]` and must still pass.
- `apps/web/src/todos/messages.test.ts` -- `K7 cuts on a whole character in every message` (:67) and the `leads` table (:78).
- `apps/web/src/api/client.test.ts` -- delete write-timeout test (:210); `updateTodo` already imported.
- `_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md` -- Leads table (:69-79); document the new leads and when they apply.

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/src/todos/messages.ts` -- add leads for edit, complete and reopen when a queued delete keeps the row gone: `Couldn't save your edit to “{t}”.`, `Couldn't mark “{t}” done.`, `Couldn't reopen “{t}”.`, and a way to compose them with the reason, using `reasonFor`. Use the same validation rule as their actions -- R3 needs a lead without "back" or "still".
- [x] `apps/web/src/todos/mutations.ts` -- (a) edit/toggle `failureText`: when the todo is absent from the list after the revert, use the new leads. (b) toggle: otherwise pick `complete` or `reopen` from the restored row's `completed`, not the click's value. (c) delete `failureText` quotes the restored row's text, falling back to the clicked text. (d) chain flag set when a follow-up's `not-found` is announced, reset when a create executes; a success on that chain then announces nothing. (e) replace `Entry.index` with a slot holding the index and the ids above and below at apply time; `revert` copies it; `writeTodo` places an absent todo below its upper neighbour, else above its lower one, else at the clamped index. Update the doc comments that these change -- R3, R4.
- [x] `apps/web/src/todos/mutations.test.ts` -- one test per I/O matrix row except PATCH stall, asserting the exact `announce` calls and the final `list()` -- the ticket's Verify.
- [x] `apps/web/src/todos/messages.test.ts` -- whole-character cut assertions for the add, edit, reopen and delete leads and the three new leads; composition tests for the new leads -- R7 leads.
- [x] `apps/web/src/api/client.test.ts` -- run the delete write-timeout test for PATCH (`updateTodo`) too, keeping every assertion -- R8.
- [x] `_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md` -- add the new leads to the Leads table with when they apply, and say the toggle lead follows the restored state and the delete's `{t}` is the restored text -- the doc would otherwise be wrong.

**Acceptance Criteria:**
- Given any overlap in the matrix, when its calls settle, then every announcement names a state the list shows at that moment, and the final list equals today's.
- Given the full unit, component and integration suites, when run, then they pass and typecheck is clean.

## Implementation Notes

- `messages.ts` exports `goneLead` and `goneFailureMessage(action, failure, text)`; it reuses `reasonFor`, so the gone `edit` lead gets the validation reason under the same rule as `edit`.
- `mutations.ts`: `Entry.index` became `Entry.slot` (`{ index, above, below }`, `TOP` for absent); `shownTodo(id)` reads the list after the revert for every failure text; `Chain.notFoundAnnounced` is set beside the `lastNotFound` record and reset with `createFailed`.
- The matrix row "Plain delete 404" is already pinned by the existing test; the new test beside it checks a settled chain's `deletedElsewhere` does not silence a later plain delete's `Deleted`.
- The slot tests use two adds where one would give the same list as the old index, so each case tells the neighbour rule from the index fallback.

## Plan Change Log

## Review Triage Log

### 2026-11-29 — Review pass
- verdicts: 4 findings — high 0, medium 0, low 4, false 0, maybe-false 0
- findings:
  - `[low]` `[reject]` Delete success after a failed queued-ahead edit quotes the refused edit text (`Deleted “Buy oat milk”` after `Couldn't save your edit to “Buy milk”`) — real, but needs an edit, a delete clicked before the edit's PATCH answers, and that PATCH failing. The row is gone, so no list state is contradicted. The fix makes `MutationSpec.successText` read the entry's base, which adds structure rather than correcting a line.
  - `[low]` `[patch]` Toggle failures quote the text captured at click, not the restored row's — `setCompleted`'s `failureText` now quotes `shown.description` (row present) and `shownTodo(id)?.description ?? description` (not-found). Added test "an edit and a queued completion both answered 503"; 646 tests pass.
  - `[low]` `[reject]` With two queued edits then a delete, the second edit's gone-row lead quotes the first, refused edit — real but needs three calls queued in one flight with the first failing. The fix needs the moved `entry.base` passed into `failureText`, a new parameter on the spec.
  - `[low]` `[reject]` Three or more queued toggles: a failed complete can announce the `reopen` lead because a later queued toggle made the restored row done — real. The row state named is still true, and it is rare (three clicks inside one failing flight). A correct message needs new copy for "a later toggle is pending", which the intent does not settle.

## Design Notes

The gone-row leads drop the "so …" clause rather than inventing a new claim: the list shows nothing for that todo, and the queued delete will speak next. The failure is still announced, so a lost edit is never silent if the delete later fails and the row returns. `{t}` in the gone edit lead is the text before this edit (`todo.description`), which is also what the row would show.

The `not-found` flag only silences success text on the same live chain, so a plain delete answered 404 still announces "Deleted" (AD-13).

## Verification

**Commands** (prefix `export PATH=$HOME/.nvm/versions/node/v26.13.1/bin:$PATH`):
- `pnpm exec vitest run apps/web/src/todos apps/web/src/api` -- expected: all pass, including the new tests
- `pnpm test` -- expected: all pass
- `pnpm typecheck` -- expected: no errors

## Auto Run Result

**Summary.** When calls on one todo overlap, the helper's failure texts are now chosen after the revert, from what the list shows:
- An edit or toggle that fails while a delete is queued says `Couldn't save your edit to “{t}”.` / `Couldn't mark “{t}” done.` / `Couldn't reopen “{t}”.`, with no "back" or "still".
- The toggle lead follows the restored row's state and text.
- A delete's failure quotes the restored row's text.
- A queued delete's 404 after `deletedElsewhere` on the same live chain announces nothing.
- A reverted delete goes back beside its old neighbours (below the upper one, else above the lower one, else at the old index, clamped).
- New tests cover PATCH's 15 s write abort and the whole-character cut for every lead.

**Files changed**
- `apps/web/src/todos/messages.ts`: the gone-row leads (`goneLead`, `goneFailureMessage`).
- `apps/web/src/todos/mutations.ts`: failure texts read after the revert, the `notFoundAnnounced` chain flag, and the neighbour slot in place of `Entry.index`.
- `apps/web/src/todos/mutations.test.ts`: 12 new overlap and slot cases.
- `apps/web/src/todos/messages.test.ts`: whole-character cut tests for every lead, and composition tests for the gone-row leads.
- `apps/web/src/api/client.test.ts`: the write-timeout test runs for PATCH as well as DELETE, with every assertion kept.
- `_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md`: the gone-row leads, how a lead is picked after the revert, and the silent delete 404.

**Review (quick, 1 lens).** 4 findings, all low. 1 patched (the toggle quote), 0 deferred, 3 rejected; reasons are in the Review Triage Log.

**Follow-up review recommended:** false. One low was patched, with 0 high and 0 medium.

**Verification**
- `pnpm exec vitest run apps/web/src/todos apps/web/src/api`: 229 passed.
- `pnpm test`: 27 files, 646 passed.
- `pnpm typecheck`: clean.
- 8 of the new mutation tests fail on the baseline `mutations.ts`, per the implementer's check.

**Residual risks**
- The three rejected lows in the triage log: a delete's success text after a refused edit, two queued edits then a delete, and three or more queued toggles.
- e2e was not run. Nothing here changes the components or the copy for single, non-overlapping calls.
