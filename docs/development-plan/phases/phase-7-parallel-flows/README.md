[← Development plan index](../../README.md)

# Phase 7 — Waves: several units of a flow at once, strict or rolling (14 SP)

**Status:** ⬜ Not started · **Work log:** [log](./log.md), and a log beside each task (`<id>.log.md`)

A flow runs one step at a time even when the account has usage to spare and its next tasks do not depend on each other. This phase brings waves: the orchestrator runs independent tasks and steps side by side, up to a limit of workers. A wave starts when the one before it is done (strict, the default); with rolling waves, which a project or a flow switches on, a free worker takes the next ready unit without waiting for the rest of its wave. The map of the waves is generated from the `Needs` and the areas, so there is no second copy to keep; running by steps is the mode of today and stays the default. It goes on from Phase 5, which left parallel steps out and kept room for them.

**Execution order:** 7.1, 7.2, 7.4, 7.5, then the trial, 7.3. The issues that parallel work would make frequent come first, in the same release: I-51 (the estimate of a step with two models), I-52 (a record pull request that stays unmerged) and I-53 (generated pages that conflict or miscount), and I-42 of the release before it (a branch updated by the workflow has no checks).

<!-- phase-tasks:start -->
| # | Task | Agent | SP | Status |
| - | ---- | ----- | -- | ------ |
| [7.1](./7.1.md) | The rules of waves in a flow, strict or rolling: tasks and steps side by side, up to a limit of workers | C3 | 4 | ⬜ |
| [7.2](./7.2.md) | The flow tools with several units running | C2 | 3 | ⬜ |
| [7.3](./7.3.md) | A trial of strict and rolling waves with two and three workers | C2 | 2 | ⬜ |
| [7.4](./7.4.md) | The map of a flow's waves, generated, and the command `harness flow waves` | C2 | 3 | ⬜ |
| [7.5](./7.5.md) | Clear the working copy of a finished unit safely, so that waves do not fill the disk | C2 | 2 | ⬜ |
<!-- phase-tasks:end -->

Task status: ⬜ not started · 🟡 in progress (branch noted in the task's log) · ✅ done. Agent: the task's agent-complexity marker (plan method, section 7).

**Exit criteria:** by steps a flow runs exactly as before; by waves the orchestrator starts every ready unit of the wave, or of any wave when rolling is on, tasks of one step included, up to the limit, and never two that share an area; the generated map is in step with its flow without hand work; the usage gate counts the units that are running; `harness flow status`, `next` and `waves` are right with several running; the limit and the mode can be changed in the middle of a flow, both ways; the working copy of a finished unit is cleared without a loss; a trial that compares strict and rolling waves, with two and three workers, is recorded with the limit it recommends.

## Implementation log

Printed from the merged pull requests by `node tools/harness.mjs plan log 7` (every squash commit carries a `Plan: <task id>` line). Each task writes its own log, `<id>.log.md`, beside its task file.

<!-- The block between the task markers is generated from the task files by `harness plan summary`; edit a task file, not the table. -->
