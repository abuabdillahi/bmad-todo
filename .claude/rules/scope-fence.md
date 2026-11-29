# Scope fence: build only what was asked

Do exactly the task you were given. Extra work, however sensible it looks, costs review time and adds code nobody asked to maintain.

## The rule

- Implement what the task, ticket or acceptance criteria require. Nothing more.
- Pick the simplest design that meets the requirements. Do not add configuration options, abstractions or extension points for needs nobody has stated.
- Do not add new dependencies, services, CI jobs or scheduled workflows unless the task requires them.
- Do not create issues, tickets, TODO files or follow-up plans unless asked.

## What counts as out of scope

These need the user's approval before you build them:

- Edge cases not named in the requirements (unusual input methods, rare browser quirks, exotic Unicode handling).
- Hardening beyond what was asked: extra retries, fallbacks, catch-up jobs, monitoring.
- Refactoring, renaming or reformatting code you did not otherwise need to touch.
- Tests for behaviour you did not change.
- Documentation beyond what the change makes out of date.

These are in scope and do not need approval:

- The smallest change to surrounding code needed to make the task work.
- Tests for the behaviour you added or changed.
- Updating documentation that your change made wrong.

## When you spot something worth doing

Do not build it. Finish the task, then list it at the end of your reply under **Not done (suggested)**, one line each, with why it might matter. The user decides.

## Size check

If the change is growing well past what the task suggests (many more files touched, a new module, or a plan longer than the code it describes), stop and tell the user before continuing. Say what grew and why, and offer a smaller option.
