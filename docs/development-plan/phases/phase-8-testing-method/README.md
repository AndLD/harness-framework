[← Development plan index](../../README.md)

# Phase 8 — Tests for failures, general rules and load (6 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

The testing section of the method asks for unit, integration and end-to-end tests, and all three can be green while a stopped process leaves work unfinished for good, a repeated job sends twice, an input nobody thought of breaks a rule, or one slow job holds up the rest (reports 281, 282 and 284, most of them seen in a consumer). This phase adds what to test, in a few lines each and for every project: no profile switch, no new check, no new CI job. What depends on a product (its failure matrix, experiments on a running system, full load runs and their environments) stays with the project. Mutation testing (backlog item B-17) is not part of it.

**Execution order:** the order of the ids, in one step of a flow: all three change section 3 of the method, so they are written one after another, never in parallel.

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [8.1](./8.1.md) | The method asks for tests of failure: a stop, a second delivery, no answer, one bad item | C2 | 2 | ⬜ |
| [8.2](./8.2.md) | The method asks for property-based tests where a rule holds for every input | C2 | 2 | ⬜ |
| [8.3](./8.3.md) | The method asks for load tests that do not depend on speed, and a template for load targets | C2 | 2 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** section 3 of the method says which failures, which general rules and which load-related behavior a project tests, and when each applies; the code review has probes for them; each stack preset names its library for generated inputs; the load-targets template exists and is linked from where the framework speaks of load targets; a project that has none of these risks has nothing to do.

## Implementation log

Printed from the merged pull requests by `node tools/harness.mjs plan log 8` (every squash commit carries a `Plan: <task id>` line). Each task writes its own log, `<id>.log.md`, beside its task file.

<!-- The block between the task markers is generated from the task files by `harness plan summary`; edit a task file, not the table. -->
