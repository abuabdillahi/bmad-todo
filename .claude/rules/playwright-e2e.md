---
paths:
  - "**/*.spec.ts"
  - "**/*.e2e.ts"
  - "**/e2e/**"
  - "**/playwright.config.*"
---

# Playwright end-to-end tests

Tests should wait for events, not for time, and find elements the way a user would. Fixed sleeps pass on a fast laptop and fail on a slower CI runner.

## Waiting

- Never use `page.waitForTimeout()` or any fixed sleep.
- Rely on web-first assertions, which retry until they pass or time out: `await expect(locator).toBeVisible()`, `toHaveText()`, `toHaveCount()`.
- When the test depends on a request finishing, wait for it explicitly:

```ts
const saved = page.waitForResponse(r => r.url().includes('/api/items') && r.request().method() === 'PATCH');
await page.getByRole('button', { name: 'Save' }).click();
await saved;
```

### Asserting that something did *not* happen

Do not sleep and then check. Wait for a signal that the app has settled, then assert:

```ts
// Bad: passes or fails depending on machine speed
await page.waitForTimeout(300);
expect(requests).toHaveLength(0);

// Good: wait for the UI to reach its final state, then check
await expect(page.getByRole('textbox', { name: 'Title' })).not.toBeFocused();
await expect(page.getByRole('status')).toHaveText('No changes');
expect(requests).toHaveLength(0);
```

## Locators

- Prefer, in order: `getByRole` (with `name`), `getByLabel`, `getByPlaceholder`, `getByText`, then `getByTestId`.
- Do not use CSS selectors, XPath, `nth()` or `first()` to pick between matches. If more than one element matches, scope the locator instead.
- Scope to a region so text repeated elsewhere cannot match, for example text echoed into a screen-reader live region:

```ts
const list = page.getByRole('list', { name: 'Items' });
await expect(list.getByRole('listitem').filter({ hasText: 'Buy milk' })).toBeVisible();
```

## Accessibility

- If the project has a shared accessibility (axe) helper, call it in every end-to-end test, at the point where the page shows the state under test.
- If there is no helper, use `@axe-core/playwright` and tell the user you added it.

## Flakiness

- Do not raise timeouts or add `test.retry()` to make a flaky test pass. Find what the test is racing against and wait for that.
- Each test sets up its own data and does not depend on another test having run first.
- Mock only third-party services. Let the app talk to its own backend.

## Structure

- Name tests by the user-visible behaviour they check ("shows an error when the save fails"), not by implementation.
- Cover the failure path as well as the success path.
