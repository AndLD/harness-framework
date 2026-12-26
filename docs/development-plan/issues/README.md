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
| [I-59](./I-59.md) | `harness flow waves --switch` leaves the next reading on the old mode, with no word that the settings and the log disagree | procedures | C1 | 1 | ⬜ | — |
| [I-60](./I-60.md) | By steps, `harness flow next` names a step whose unit waits for the owner, and a worker is started on it | procedures | C1 | 1 | ⬜ | — |
| [I-61](./I-61.md) | One pull request merged with no `Plan:` line fails the documentation check of every other open pull request, and the prompt of a worker does not say where the line goes | Git rules | C2 | 2 | ⬜ | — |
| [I-62](./I-62.md) | A worker on the command line may end with a message that is not its step report, and the orchestrator has no other source | runtime adapters | C1 | 1 | ⬜ | — |
| [I-63](./I-63.md) | The log of a flow names the account by its e-mail address, which a public repository then publishes | procedures | C1 | 1 | ⬜ | — |
<!-- issue-queue:end -->