[← Flow 5 — The fixes after the security release](./flow-5-fixes-release.md)

# Flow 5 — The fixes after the security release — log

Append-only log of this flow, written by its orchestrator (the procedure `run-flow`); newest entry at the bottom. It is the record of the flow: a
session that continues the flow reads the flow file, the tail of this log and the current step report, nothing older.

Entries are written from the entry templates of the [flow-log template](../../../core/plan/flow-log-template.md).

## Entries

### 2026-11-08 16:10 — decision D2: the defects found by flow 4 are a flow of their own, for `0.6.1`
- **Options:** (a) a patch release `0.6.1` with I-40, I-41 and I-42; (b) a minor release `0.7.0`, leaving room for B-5 (the host-side gate of S-03) once promoted.
- **Own analysis** (written by the orchestrator of flow 4, which recorded it): (a): the three are defects of what exists, and B-5 waits for an identity the owner creates first.
- **Worker's recommendation:** none (no worker is involved).
- **Choice:** (a); the owner moved the features I-44 and I-45 to the backlog the same day (B-4, promoted to 2.12 in `0.6.0`, and B-5) · **Decided by:** the owner ("0.6.1").

### 2026-12-24 15:20 — decision D3: the mode of the flow, brainstorm to seamless
- **Options:** (a) stay in brainstorm (`askAt` D2); (b) seamless: the orchestrator decides every level and keeps a "review later" digest of its D2 to D4 decisions.
- **Own analysis:** none was needed: the mode of a flow is the owner's setting, and the owner asked for it by name. No step of this flow stops for the owner. The hard limits of the procedure `run-flow` and what the entry file keeps for the owner stay as they are. `askAt` stays in the block and is not read in this mode.
- **Worker's recommendation:** none (no worker is involved).
- **Choice:** (b) · **Decided by:** the owner ("Turn mode of flow 5 and 6 to seamless instead of brainstorm").

### 2026-12-24 16:10 — decision D2: no step of this flow takes the version in a consumer
- **Options:** (a) keep the take of `0.6.1` (step 3); (b) take it out, so that the flow ends at the cut.
- **Own analysis:** none was needed: the owner asked for it. What is lost is the proof on a real project, so the migration note has to be complete on its own, and a defect found by an update becomes an issue.
- **Worker's recommendation:** none (no worker is involved).
- **Choice:** (b), as for flow 6 · **Decided by:** the owner ("remove step of bot-rts taking 0.6.1").

### 2026-12-24 15:31 — running
- **Orchestrator:** the desktop session local_eea400c0-f7fc-487e-b3f4-e15cf750e620 of the account nil10035@gmail.com · **Mode:** seamless · **Steps:** 1 to 2
- **Usage:** 5-hour 9% (resets 2026-12-24T17:50:00Z) · weekly 2% (resets 2026-12-27T21:00:00Z)

### 2026-12-24 15:31 — step 1 started
- **Executor:** session · **Worker:** local_9b453d60-d796-4829-8f2c-9ec2d6b8de8b · **Account:** nil10035@gmail.com · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 4 SP, 5-hour 7.2%, weekly 1% · **Start:** cold
- **Usage before:** 5-hour 9% (resets 2026-12-24T17:50:00Z) · weekly 2% (resets 2026-12-27T21:00:00Z)
- **Note:** the app cut the worker's worktree from `main`, not from `develop`; the orchestrator told the worker to start from `origin/develop`.
