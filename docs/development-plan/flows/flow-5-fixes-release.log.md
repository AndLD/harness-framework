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

### 2026-12-24 15:50 — step 1 ended: done
- **Usage after:** 5-hour 12% (resets 2026-12-24T17:50:00Z) · weekly 3% (resets 2026-12-27T21:00:00Z) · **Measured:** 5-hour +3% with the orchestrator's own work, weekly +1%; estimated 5-hour 7.2%, weekly 1% · **Pull requests merged:** #289 (I-40), #290 (I-41), #291 (I-42) · **Ids done:** I-40, I-41, I-42 · **Worker:** local_9b453d60-d796-4829-8f2c-9ec2d6b8de8b, 79 turns, context 16% after the step
- **Report:** the worker calls the step partial, for I-42 only (the decision below). The app's auto mode refused its attempt to delete the `action_required` run after an update, and it did not go around the refusal. Not verified: a pull request updated by the workflow on this repository since the change. The orchestrator's message about the worktree's base arrived after the report; the worker had started from `origin/develop` by its own claim rule.

### 2026-12-24 15:50 — decision D2: is I-42 done by saying how a project gets the checks
- **Options:** (a) accept it; (b) continue the worker, so that an updated branch gets its checks with no person and no secret.
- **Own analysis** (the report shows its recommendations on the same page, so they had been seen): (a). The issue's "done when" allows either way, and the second is met: the template and this repository's copy name the two ways, the workflow warns in its log, and `scaffold.test.mjs` holds both. The first way without a secret means removing the host's approval gate for a run of a bot, which is not a flow's to do.
- **Worker's recommendation:** the owner sets the secret `AUTO_MERGE_TOKEN` and the next live update is confirmed.
- **Choice:** (a); the secret is the owner's and goes into the digest, and flow 6 watches the first live update · **Decided by:** the orchestrator (seamless mode).

### 2026-12-24 15:50 — decision D3: the `merge-guard` row of the host contract does not name an empty pull request
- **Options:** (a) leave the contract as it is; (b) add "no changed files" to the row, which every host adapter must then refuse.
- **Own analysis** (seen with the recommendations): (a). A new duty for every adapter does not belong in a patch release of three fixes, and an adapter that refuses more than the row asks stays conformant.
- **Worker's recommendation:** the row could list it, by the owner or at D3.
- **Choice:** (a) · **Decided by:** the orchestrator (seamless mode).

### 2026-12-24 15:53 — decision D2: a development version `0.6.1-dev.1` before the final cut (step 1a)
- **Options:** (a) insert the step; (b) cut `0.6.1` directly, since no project takes the development version.
- **Own analysis:** (a). The procedure `release` and the releasing guide ask for a development version before every final one, and name no exception for a patch; flow 6 plans one for the same reason. It costs 1 SP.
- **Worker's recommendation:** none (the orchestrator found it while it prepared step 2).
- **Choice:** (a); the releases file has the row · **Decided by:** the orchestrator (seamless mode).

### 2026-12-24 15:53 — step 1a started
- **Executor:** session, reused from step 1 · **Worker:** local_9b453d60-d796-4829-8f2c-9ec2d6b8de8b · **Account:** nil10035@gmail.com · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 1 SP, weekly 0.7% · **Start:** warm
- **Usage before:** 5-hour 12% (resets 2026-12-24T17:50:00Z) · weekly 3% (resets 2026-12-27T21:00:00Z)

### 2026-12-24 15:57 — decision D3: the note of `0.6.1-dev.1` goes back to the worker
- **What the version changes** (the orchestrator's own list, written at 15:53 before it read the note). From the three changelog fragments and the paths changed since `v0.6.0`: (1) I-40: only a project made from the template from now on is asked for the flows' permissions; an existing project does nothing. (2) I-41: the shell guard refuses `gh pr merge --auto` on a pull request with no changed files, or whose files it cannot read; no action, but an agent that turned it on right after a claim now gets a refusal. (3) I-42: the comment and a warning in `update-branches.yml`; optional: the secret `AUTO_MERGE_TOKEN`. No contract, profile role or core rule changes, and no migration script is needed.
- **Options:** (a) accept the note; (b) send it back.
- **Own analysis:** (b). The note covers the orchestrator's list, but it says the sync brings the new `update-branches.yml`. A project made by `init` from `v0.6.0` and synced to `401ebec` kept its own workflow as it was, also when nobody had edited it; only the vendored template changed. The fragment of I-42 says the same. The required action 2 of the shipped `0.6.0` note makes that claim for the three pinned workflows: from `v0.5.0` to `v0.6.0` they were unchanged, with no pinned action (its check, `check security`, does show it).
- **Worker's recommendation:** none on this point.
- **Choice:** (b): the note and the fragment are fixed on the release branch, and the new note corrects the one of `0.6.0`, which stays as it shipped. The sync itself is right by design: a scaffolded file is the project's once written · **Decided by:** the orchestrator (seamless mode).

### 2026-12-24 15:59 — step 1a ended: done
- **Usage after:** 5-hour 16% (resets 2026-12-24T17:50:00Z) · weekly 3% (resets 2026-12-27T21:00:00Z) · **Measured:** 5-hour +4% with the orchestrator's own work, weekly +0%; estimated 5-hour 3.4%, weekly 0.7% · **Pull requests:** #293, open for the final version · **Worker:** local_9b453d60-d796-4829-8f2c-9ec2d6b8de8b, two turns (the second for the note)
- **Report:** the note and the fragment of I-42 are corrected at `36630b7`. The orchestrator ran the note on two scratch projects: from `v0.6.0`, the copy of the workflow has no placeholder left and `check all` passes; from `v0.5.0`, `check security` shows 13 findings of S2-004 and S3-001 before the copy and 10 after it, none of them in `update-branches.yml`. For the final note: the pinned lines of `upload-artifact` and `setup-uv` are in `adapters/stack/`, not in the host's templates.

### 2026-12-24 15:59 — decision D2: a sync does not deliver a changed workflow to a project
- **Options:** (a) leave the sync as it is, and let the migration notes and `check security` carry it; (b) file it as an issue.
- **Own analysis** (the report shows its recommendations on the same page, so they had been seen): (a). It is the design (a scaffolded file is the project's once written), so it is no defect; delivering it would be a feature, which is the owner's to put in the backlog.
- **Worker's recommendation:** a design question for the owner.
- **Choice:** (a), and it goes into the digest for the owner · **Decided by:** the orchestrator (seamless mode).

### 2026-12-24 16:05 — decision D1: the cut of `0.6.1-dev.1`
- **Options:** (a) tag `0.6.1-dev.1` at `36630b7` of `release/0.6.1` and keep #293 open for the final version; (b) hold it for the place of two pinned lines in the note.
- **Own analysis:** (a). The note covers the orchestrator's list and its commands were tried; the place of the two lines is a detail for the final note. The checks of #293 at `36630b7` were green: `pr-title`, `changes`, `static checks`, `verify`.
- **Worker's recommendation:** the final note carries the correction of the `0.6.0` note too, which holds.
- **Choice:** (a) · **Decided by:** the orchestrator (seamless mode). **Done:** the annotated tag `0.6.1-dev.1`, pushed from the worktree of the release branch through the pre-push gate.

### 2026-12-24 16:05 — step 2 started
- **Executor:** session, reused from step 1a · **Worker:** local_9b453d60-d796-4829-8f2c-9ec2d6b8de8b · **Account:** nil10035@gmail.com · **Model:** Sonnet 5.5 at high effort · **Permissions:** auto · **Estimate:** 1 SP, weekly 0.7% · **Start:** warm
- **Usage before:** 5-hour 16% (resets 2026-12-24T17:50:00Z) · weekly 3% (resets 2026-12-27T21:00:00Z)

### 2026-12-24 16:08 — step 2 ended: done
- **Usage after:** 5-hour 18% (resets 2026-12-24T17:50:00Z) · weekly 3% (resets 2026-12-27T21:00:00Z) · **Measured:** 5-hour +2% with the orchestrator's own work, weekly +0%; estimated 5-hour 3.4%, weekly 0.7% · **Pull requests:** #293, retitled for the final version, at `9d72fcf` · **Worker:** local_9b453d60-d796-4829-8f2c-9ec2d6b8de8b
- **Report:** the versions, the changelog and the complete note; no deviation. The merge and the tag are the orchestrator's (the decision below).

### 2026-12-24 16:08 — decision D3: the final cut of `0.6.1`
- **Options:** (a) merge #293 into `main` by merge commit and tag `v0.6.1` once its checks are green; (b) send the note back.
- **Own analysis:** (a). The note, read in full, has the three points of the orchestrator's own list (the entry of 15:57), the correction of the `0.6.0` note and the right places of the pinned lines. A project made from `v0.6.0` took the tree of the release branch: it migrates to `0.6.1`, `check all` passes and `check security` is clean.
- **Worker's recommendation:** the tag goes on the merge commit before the merge back into `develop`, as the releasing guide says.
- **Choice:** (a) · **Decided by:** the orchestrator (seamless mode).

### 2026-12-24 16:12 — decision D2: the calibration says to set `reuse` to `never` in the next flows
- **Options:** (a) set it in flow 6 and in the flow template; (b) keep `auto`.
- **Own analysis:** (b). The verdict is one median over 5 warm steps of two models. On Sonnet, which runs all of flow 6 but step 11, a warm start cost 0.83 of a cold one (3 steps); the 1.6 comes from 2 Opus steps. In this flow the warm cuts used 4% and 2% of the 5-hour window, the orchestrator included. The template is a distributed file, and 5 steps are too few to change it.
- **Worker's recommendation:** none (no worker is involved).
- **Choice:** (b), to look at again at the end of flow 6 · **Decided by:** the orchestrator (seamless mode).

### 2026-12-24 16:17 — stop: finished
- **Digest:** done: `0.6.1` is released, with the tag `v0.6.1` on `c526349` of `main` (#293) and the GitHub release published by its workflow; `0.6.1-dev.1` is tagged on `36630b7`; `main` is merged back into `develop` by #295, `1854b6a`. Both merges are merge commits on green required checks, with no auto-merge and no bypass. The steps: I-40, I-41 and I-42 (#289 to #291), step 1a and step 2.
- **Decided alone, for review later:** D2: I-42 is done by the explanation, the warning and the secret; step 1a, the development version; a sync does not deliver a changed workflow; `reuse` stays `auto` in flow 6. D3: the host contract stays as it is; the note of `0.6.1-dev.1` went back; the final cut of `0.6.1`.
- **Deviation of the orchestrator:** #292 merged with its `Plan:` line in the pull request body only, so `check off-plan` was red on `develop` until #294 added the record.
- **For the owner:** the secret `AUTO_MERGE_TOKEN` (I-42), without which an updated branch can still wait for a person; and whether a sync should offer the changed workflows to a project, which would be a backlog item: a project that took `0.6.0` by its note alone still has unpinned actions, and the note of `0.6.1` corrects it.
- **Not verified:** a pull request updated by the workflow on this repository since I-42; flow 6 watches the first one.
- **Calibration:** `harness flow calibrate` proposes the same coefficients as at the end of flow 4 (pro.perSp.opus.tasks 2.47 and 0.33, sonnet.consumer-take 2.5 and 0.04, sonnet.cut 3 and 0.09, sonnet.tasks 2 and 0.25). Nothing is written.
- **Usage:** the flow used 5-hour +10%, weekly +1%; now 5-hour 19% (resets 2026-12-24T17:50:00Z) · weekly 3% (resets 2026-12-27T21:00:00Z), account nil10035@gmail.com.
- **Next:** flow 6, step 1 (`harness flow dispatch 6 1`), by a new orchestrator session, since the owner asked for flows 5 and 6.
