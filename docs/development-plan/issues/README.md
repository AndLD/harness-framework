[← Development plan](../README.md)

# Issue queue

The defects and improvements found in use. They are not a phase: they have no goal, no exit criteria and no end, and their size is not in the totals of the
plan. Each issue is a file of its own here (`I-<n>.md`, from the framework's issue template) with its log beside it (`I-<n>.log.md`), and a branch
`bugfix/I-<n>-<slug>`. This index lists the open and in-progress issues only; an issue that is done moves to the [archive](./archived/README.md)
when `harness plan summary` runs, so an agent that works the queue reads this file and never the archive.

Before adding an issue, look for the same or a close problem in this index and the archive (title and area first, then the files); the same problem is added to
the `Reported:` line of the issue that holds it.
A request for something new, which is not a defect, is an item of the [backlog](../backlog/README.md), not an issue.

<!-- issue-queue:start -->
| Issue | Title | Area | Agent | SP | Status | Reported |
| ----- | ----- | ---- | ----- | -- | ------ | -------- |
| [I-48](./I-48.md) | `harness host protect` sets required checks with no expected source | host adapters | C2 | 1 | ⬜ | the [first security review](../../quality-reviews/security/2026-11-08.md), finding S-20261108-05 |
| [I-58](./I-58.md) | A pull request that the update workflow brings up to date waits for a person's approval, with every check green | host adapters | C2 | 2 | ⬜ | — |
| [I-64](./I-64.md) | `harness flow check` refuses the log entries that a project's own tools wrote before `0.7.0`, when their `Unit:` is no task of the step | checks | C1 | 1 | ⬜ | — |
| [I-65](./I-65.md) | A Model cell `by marker` cannot be read when the step names its tasks by a version | checks | C1 | 1 | ⬜ | — |
| [I-66](./I-66.md) | By waves, a task that is held only by the State ⏸ of its step reads as ready, and a worker can be started on it | checks | C2 | 2 | ⬜ | — |
| [I-67](./I-67.md) | A sync leaves the skill of a project procedure that was removed, and `check generated` passes | bootstrap and sync | C1 | 1 | ⬜ | — |
| [I-68](./I-68.md) | The migration note of `0.7.0` misses what a project with its own tools for waves meets | checks | C1 | 1 | ⬜ | — |
<!-- issue-queue:end -->