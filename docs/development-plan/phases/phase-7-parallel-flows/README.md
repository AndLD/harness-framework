[← Development plan index](../../README.md)

# Phase 7 — Parallel steps in a flow (waves) (8 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

A flow runs one step at a time even when the account has usage to spare and its next steps do not depend on each other. This phase lets the orchestrator start every step whose `Needs` are met, up to a limit of workers; a limit of 1 is the mode of today and stays the default. There is no stored map of waves: the order is already in the `Needs` of the steps, and a second copy of it would need a check of its own. It goes on from Phase 5, which left parallel steps out and kept room for them.

**Execution order:** the order of the ids. The issues that parallel work would make frequent come first, in the same release: I-51 (the estimate of a step with two models), I-52 (a record pull request that stays unmerged) and I-53 (generated pages that conflict or miscount), and I-42 of the release before it (a branch updated by the workflow has no checks).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [7.1](./7.1.md) | The rules of parallel steps in a flow: whatever is ready, up to a limit of workers | C3 | 3 | ⬜ |
| [7.2](./7.2.md) | The flow tools with several steps running | C2 | 3 | ⬜ |
| [7.3](./7.3.md) | A trial of parallel steps with two and three workers | C2 | 2 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** with a limit of 1 a flow runs exactly as before; with a higher limit the orchestrator starts every step whose `Needs` are met, up to the limit, and never two steps whose tasks or issues share an area; the usage gate counts the steps that are running; `harness flow status` and `next` are right with several steps running; the limit can be changed in the middle of a flow, both ways; a trial with two and then three workers is recorded, with the limit it recommends.

## Implementation log

Printed from the merged pull requests by `node tools/harness.mjs plan log 7` (every squash commit carries a `Plan: <task id>` line). Each task writes its own log, `<id>.log.md`, beside its task file.

<!-- The block between the task markers is generated from the task files by `harness plan summary`; edit a task file, not the table. -->
