[← Phase 7](./README.md)

# Phase 7 — work log

Append-only log of the phase-wide matters of this phase (the session protocol of the method): decisions that concern the whole phase, and
pauses. Newest entry at the bottom.

## Entry template

```markdown
### YYYY-MM-DD — short summary
- **Tasks:** x.y, x.z
- **Branch:** `<type>/x.y-slug` — done | WIP (what remains, what is uncommitted or unpushed)
- **Decisions / deviations from the plan:** …
- **Problems / blockers / findings:** …
- **Next step:** the exact next action
- **Verify with:** commands that show the current state is healthy
```

## Entries

### 2026-12-24 — the phase is planned
- **Tasks:** 7.1 to 7.3, promoted from the backlog item B-13 and split.
- **Branch:** `docs/triage-reports-2026-12-23`
- **Decisions / deviations from the plan:** the owner decided on 2026-12-24 to build waves in flow 6, by the triage's recommendation: whatever is ready by its `Needs`, up to a limit of workers, and no stored map. The item was 8 SP, more than one session, so it is three tasks of the same total: the rules, the tools, the trial.
- **Problems / blockers / findings:** none.
- **Next step:** flow 6 reaches 7.1 after 8.3.
- **Verify with:** `npm run docs:check`

### 2026-12-26 — the phase is reworked to rolling waves
- **Tasks:** 7.1 to 7.3 changed, 7.4 and 7.5 added; 8 SP become 14.
- **Branch:** `docs/phase-7-rolling-waves`
- **Decisions / deviations from the plan:** the owner reviewed the first version of 7.1 (#318, not merged) against waves that run in practice, and decided: "Rework to rolling waves". What the first version had wrong: only whole steps ran side by side, so a step of many tasks stayed serial; and it kept units apart by an issue's `Area:`, which lists the framework's own areas, is `Unclassified` in a project, and so would let no two issues run together. What practice showed about a map of rows kept by hand: work inside rows went about 2.4 times faster than one by one, but the slots of the workers stood empty about 44% of the time, waiting for the slowest unit of a row; the map was edited in 32 commits in four days; and areas as wide as an app gave rows of one to three units. A simulation of the same units without the barrier had three workers finish about as fast as rows of six; it is optimistic, since some units were filed later and some prerequisites were only in the text.
- **Problems / blockers / findings:** six workers overloaded one machine, so the default limit is 3 and a project may name a load above which a push waits.
- **Next step:** the worker of 7.1 reworks #318; its new text of method section 7 is the owner's to approve.
- **Verify with:** `npm run docs:check`

### 2026-12-26 — strict waves are the default, rolling is a choice
- **Tasks:** 7.1, 7.3, 7.4 and the exit criteria.
- **Branch:** `docs/flow-6-consumer`
- **Decisions / deviations from the plan:** the owner decided that rolling is off by default. A wave starts when the one before it is done, unless the project, the flow or the owner's word for a run switches rolling on. The rest of the rework stands: units are tasks or steps, the map is generated, `Touches:` keeps units apart, 3 workers by default.
- **Problems / blockers / findings:** none.
- **Next step:** the worker of 7.1 reworks #318 by the changed task.
- **Verify with:** `npm run docs:check`

### 2026-12-28 — the phase is closed
- **Tasks:** 7.1 to 7.5, done in steps 11 to 13 of flow 6 (7.1 in #318, 7.3 in #331), then I-59 to I-63, the defects that the trial found (step 13a); released in `0.7.0`.
- **Branch:** `docs/close-flow-6` — done.
- **Decisions / deviations from the plan:** the owner approved the new text of method section 7 on 2026-12-26 ("Approve and merge") and kept 3 workers as the default on 2026-12-27 ("Release, keep 3"), where the trial recommended 2 for units that need each other; the flow template gives that as advice.
- **The exit criteria:** by steps nothing changed (flow 6 itself ran so to its end); by waves the ready units start up to the limit, tasks of one step included, and two that share an area never run together; the map is generated; the gate counts the running units; `status`, `next` and `waves` read several running; the limit and the mode changed in the middle of both trial flows, both ways, with the two defects of that switch fixed (I-59, I-60); 26 working copies were cleared without a loss; the trial is recorded with the limit it recommends.
- **Problems / blockers / findings:** no gain in time is proved: the two runs differ in mode, workers and shape, and the third run that would separate them was not made. No project has run waves with these tools yet but the trial. The first take by a project found five gaps, filed as I-64 to I-68; I-66 (a hold by the State column alone is lost by waves) is the one to fix before a project with such holds switches to waves. I-58 stays open.
- **Next step:** none in this phase.
- **Verify with:** `npm run docs:check`, `node --test`
