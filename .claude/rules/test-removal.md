# Removing code is not removing its guards

Tests, CI checks and assertions protect behaviour, not files. When you remove or replace code, the behaviour a test guards is often still alive somewhere else. Deleting the test removes the only thing that would notice it breaking.

## Before deleting or rewriting any test

1. List what the test asserts, in plain words (for example: "deploy fails if the health check never passes").
2. For each assertion, check whether that behaviour still exists after your change. Search the code, config and CI workflows, not only the module you removed.
3. Then:
   - **Behaviour is gone:** delete the assertion.
   - **Behaviour still exists:** keep the assertion. Move it next to the code that now owns the behaviour, or rewrite it against the new interface.
   - **Not sure:** keep it and ask the user.

## Report every removal

At the end of your reply, list each deleted or weakened test under **Tests removed**, with one line on why the behaviour it guarded no longer exists.

## Never do these to get a green run

- Delete, skip (`.skip`, `xfail`, `@pytest.mark.skip`) or comment out a failing test.
- Loosen an assertion (an exact value to "any value", a strict match to "contains") so it passes.
- Raise timeouts or add retries to hide a flaky test.
- Remove a CI step, lint rule, type check or coverage threshold.

If a test fails and you believe the test itself is wrong, explain why and ask before changing it.

## This also applies to

CI workflow steps, health checks, pre-commit hooks, runtime assertions and type-level checks (for example exhaustive `switch`/`match` guards). They are guards too.
