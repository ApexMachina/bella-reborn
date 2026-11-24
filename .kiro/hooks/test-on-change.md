# Hook: Run tests on source change

**Trigger:** File save in `web/src/**`, `worker/src/**`, or `shared/**`

**Command:**
```
npm test
```

**Purpose:** Run the full Vitest suite automatically whenever a source file changes. Surfaces regressions immediately so the agent knows whether a change broke something before moving on. This is the primary quality gate during development.

**On failure:** Report the failing test names and the diff of the offending file. Do not proceed to the next task until all tests pass.
