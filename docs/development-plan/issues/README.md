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
| [I-40](./I-40.md) | The template repository does not ask for the flows' permissions | bootstrap and sync | C2 | 1 | ⬜ | — |
| [I-41](./I-41.md) | Auto-merge can be turned on for a pull request with no changed files | Git rules | C2 | 1 | ⬜ | — |
| [I-42](./I-42.md) | The branch update by the workflow leaves a pull request with no checks | host adapters | C2 | 2 | ⬜ | — |
| [I-48](./I-48.md) | `harness host protect` sets required checks with no expected source | host adapters | C2 | 1 | ⬜ | the [first security review](../../quality-reviews/security/2026-11-08.md), finding S-20261108-05 |
| [I-49](./I-49.md) | A policy hook that fails lets the call proceed | runtime adapters | C2 | 1 | ⬜ | the [first security review](../../quality-reviews/security/2026-11-08.md), finding S-20261108-09 |
| [I-50](./I-50.md) | `harness branch update` brings back a file that the stacked branch deleted or moved | Git rules | C2 | 3 | ⬜ | [#273](https://github.com/AndLD/harness-framework/issues/273) |
| [I-51](./I-51.md) | A flow step with two models is estimated, calibrated and dispatched as the first one alone | checks | C2 | 3 | ⬜ | [#275](https://github.com/AndLD/harness-framework/issues/275) |
| [I-52](./I-52.md) | A flow step's record pull request can stay unmerged, and `harness flow status` does not say so | checks | C2 | 3 | ⬜ | [#271](https://github.com/AndLD/harness-framework/issues/271) |
| [I-53](./I-53.md) | The generated pages of the plan conflict, or merge into a wrong count, when two pull requests change the plan | plan format | C2 | 3 | ⬜ | [#277](https://github.com/AndLD/harness-framework/issues/277) |
| [I-54](./I-54.md) | `harness branch update --previous origin/<branch>` reports a conflict that does not exist | Git rules | C2 | 1 | ⬜ | [#274](https://github.com/AndLD/harness-framework/issues/274) |
| [I-55](./I-55.md) | The framework's own plan records count as code, so a flow's record runs the whole CI | checks | C2 | 2 | ⬜ | [#280](https://github.com/AndLD/harness-framework/issues/280) |
| [I-56](./I-56.md) | An old development version is named the current release after its final version is released | checks | C1 | 1 | ⬜ | [#276](https://github.com/AndLD/harness-framework/issues/276) |
| [I-57](./I-57.md) | `harness check links` crashes when a tracked file was moved or deleted and the change is not staged | checks | C1 | 1 | ⬜ | — |
<!-- issue-queue:end -->
