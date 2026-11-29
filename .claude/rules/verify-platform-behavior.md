# Prove platform behaviour before building on it

Documentation describes what a platform should do. It does not prove what it does in this project's environment. Code and tests built on an unverified assumption can look complete and never work.

## What this covers

Any behaviour of a system outside this codebase that your change depends on, for example:

- CI/CD features: scheduled or cron workflows, triggers, concurrency rules, caching, secrets availability.
- Cloud, hosting and network behaviour: tunnels, proxies, DNS caching, load balancer health checks.
- Third-party APIs and SDKs: rate limits, retry semantics, webhook delivery, auth token lifetimes.
- Runtime and browser behaviour you have not seen in this project: event ordering, storage limits, media and audio APIs.

## The rule

1. Before writing substantial code or tests that rely on such behaviour, build the smallest possible spike that exercises it in the real environment (a real CI run, a real API call, a real browser).
2. Record the evidence: the run link, command output or log lines that show it working. Include it in your reply.
3. Only then build the full solution.

## What does not count as proof

- The platform's documentation, a blog post or your own prior knowledge.
- A test that mocks the platform. A mock shows your code handles the behaviour you assumed, not that the platform behaves that way.
- "It should work" reasoning.

## If you cannot verify it

Say so plainly. State the assumption, what would confirm it, and what breaks if it is wrong. Then ask the user whether to proceed, verify it themselves, or choose a design that does not depend on it. Do not write large amounts of code or tests around an unverified assumption.
