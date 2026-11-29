---
title: 'The status banner ("Added …", "Deleted …") clears itself after a few seconds'
type: bugfix
ticket: ''
created: '2026-11-29'
status: built
baseline_revision: 'e3676cdd8b17237aa99848bb69a35eb902c6b264'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** After a successful add or delete, the Announcer's status banner ("Added “…”.", "Deleted “…”.") stays on screen until the user presses Dismiss or another message replaces it. It covers the bottom of the page for no reason once the user has read it.

**Approach:** The Announcer clears a `status` message on its own after a fixed delay, with the same fade-out Dismiss uses. Failure and refresh messages keep today's behaviour and stay until replaced or dismissed.

**Decisions (user, 2026-11-29):**
- Only `status` messages auto-clear; `failure` and `refresh` stay until replaced or dismissed. This knowingly revises the earlier "no timer (WCAG 2.2.1)" UX decision: success text repeats what the list already shows, while failure text is the only explanation of what went wrong.
- The delay is 5 seconds.
- The countdown pauses while keyboard focus is inside the banner or the pointer is over it; when both end, the full 5 s starts again.

## Boundaries & Constraints

**Always:**
- Auto-clear goes through `announcer.dismiss()` and plays the existing leaving fade (none under reduced motion).
- Focus never drops to `<body>`: the timer never removes the banner while focus is inside it (EXPERIENCE Focus management, hand-off order).
- A new message (including a repeat of the same text) restarts the countdown; replacing a status with a failure cancels it.
- The live element stays mounted and is never hidden (AD-14).

**Never:**
- Auto-clear `failure` or `refresh` messages.
- Move focus when the timer fires.
- Change `announce`/`dismiss` semantics in `apps/web/src/todos/announcer.ts` or the AD-14 replacement rules.
- Add a setting for the delay.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Status times out | "Added “x”." shown, untouched | Banner fades out after the delay; live element empty | No error expected |
| Failure shown | Any `failure` or `refresh` message | Stays past the delay until Dismiss or replacement | No error expected |
| Replaced mid-countdown | Status, then a new status 3 s later | Second message gets the full delay | No error expected |
| Status → failure | Status, then a failed write | Failure stays; no auto-clear | No error expected |
| Focus in banner | Keyboard focus on Dismiss when the delay ends | Banner stays while focused; full 5 s restarts on blur | No error expected |
| Pointer over banner | Pointer hovers the banner when the delay ends | Banner stays while hovered; full 5 s restarts on pointer leave | No error expected |

</frozen-after-approval>

## Code Map

- `apps/web/src/components/Announcer.tsx` -- owns the banner; `handleDismiss` shows how to fade out (`setLeaving(message)` when `leaveDuration() > 0`, then `announcer.dismiss()`); the existing `leaving` effect already uses `setTimeout`. Add the auto-clear timer here, keyed on the `message` object (each `announce` creates a new one).
- `apps/web/src/todos/announcer.ts` -- the store; do not change.
- `apps/web/src/todos/mutations.ts:263` -- the only `status` caller (`messages.added`, `messages.deleted`); no change.
- `apps/web/src/components/Announcer.component.test.tsx` -- K6/K7 tests; add the new tests here. `ListStates.component.test.tsx:225` shows the fake-timer pattern (`vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] })`).
- `e2e/*.spec.ts` -- assert "Added"/"Deleted" right after the action through `announcement()` in `e2e/helpers.ts:182`; they should still pass, but the full suite must be run to confirm none waits past the delay.
- `_bmad-output/initiative-todo-app/ux-todo-app/EXPERIENCE.md` lines 155, 268, 331, 355, 381 and `DESIGN.md` line 606 -- say "no timer" / "leaving on Dismiss"; this change makes them wrong.

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/src/components/Announcer.tsx` -- add a `STATUS_LIFETIME_MS = 5000` constant and an effect that, while a `status` message shows and the banner is not paused, clears it after the delay with the leaving fade; track pause with focus-in/out and pointer-enter/leave on the region -- the fix.
- [x] `apps/web/src/components/Announcer.component.test.tsx` -- add tests for each matrix row with fake timers, including that `document.activeElement` is never `<body>` -- guards the new behaviour.
- [x] `EXPERIENCE.md`, `DESIGN.md` -- update the lines listed in the Code Map to say status messages clear after 5 s (paused on focus or hover) and failures stay, with the reason from Decisions -- docs the change made wrong.

**Acceptance Criteria:**
- Given a todo was just added, when the user does nothing for the delay, then the "Added" banner fades and disappears and the page bottom is clear.
- Given a failed save message is showing, when the user waits well past the delay, then it is still on screen.
- Given every existing unit, component and e2e test, when run after the change, then all pass unchanged.

## Implementation Notes

- The timer is a `useEffect` keyed on `[message, paused, announcer]`; each `announce` creates a new `message` object, so a new message or a repeat restarts it, and a repeat's one-frame `spoken` blank does not (the message object is the same in both snapshots).
- Pause state: `focusInside` from `onFocus`/`onBlur` on the region (blur only counts when `relatedTarget` is outside it), `hovered` from `onPointerEnter`/`onPointerLeave`.
- `handleDismiss` also resets `hovered`: a mouse click on Dismiss removes the button under the pointer, so no `pointerleave` follows and the next status would otherwise stay paused. Found while building; covered by its own test.
- The `watchFocusDuringRemoval` test helper moved from the Dismiss `describe` to module scope so the new tests can share it (no behaviour change).
- EXPERIENCE.md line 202 (the recovery-line note that the Announcer message "stays on screen") was also made wrong by this change and now says "for at least its 5 s lifetime".

## Plan Change Log

## Review Triage Log

**Pass 1 (quick lens), 2026-11-29.** Verdicts: high 0, medium 1, low 2, false 1, maybe-false 0.

| # | Finding | Verdict | Route | Evidence / action |
|---|---------|---------|-------|-------------------|
| 1 | `handleBlur`: a window/tab switch while Dismiss is focused clears `focusInside`, so the timer unmounts the focused button and focus lands on `<body>` | medium | patch | Headed Chromium spike: switching windows fires `focusout rel=null active=dismiss`, so `contains(relatedTarget)` is false while focus is still inside. Fix: also keep the pause when `document.activeElement` is still in the region; one test added. |
| 2 | Hover/focus pause rests on browser events only checked in jsdom (verify-platform-behavior rule) | low | patch | Real-Chromium spike: `pointerenter` on hover-in, `pointerleave` on hover-out, Tab out gives `focusout rel=after`. After a click removes Dismiss, `pointerleave` does fire once the pointer next moves, so the `handleDismiss` comment was inaccurate; comment reworded, `setHovered(false)` kept. |
| 3 | AC 3 (all existing tests pass) has no recorded run | false | reject | `pnpm test:all` run after implementation: unit, component, integration, contract, e2e, axe coverage and scenario coverage all `passed`. |
| 4 | New tests tagged K6 (accessible names, keyboard) instead of K7 (Announcer messages) | low | patch | `test-strategy.md:59-60`; K7 covers the Announcer and Dismiss. Retagged to K7. |

## Design Notes

The timer lives in the component, not the store, because the fade-out (`leaving`) and focus are component concerns and `handleDismiss` already does both. Restarting the full delay after a pause ends is simpler than tracking time left and is enough here.

## Verification

**Commands:**
- `pnpm test` -- expected: all unit, component and integration tests pass, including the new ones.
- `pnpm typecheck` -- expected: clean.
- `pnpm --filter ./e2e test` -- expected: full Playwright suite passes.

