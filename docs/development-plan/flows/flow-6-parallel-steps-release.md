[← Flows](./README.md)

# Flow 6 — Fixes from consumers, testing rules and parallel steps

**Releases:** `0.7.0-dev.1`, `0.7.0` · **Needs:** flow 5 · **Log:** [`flow-6-parallel-steps-release.log.md`](./flow-6-parallel-steps-release.log.md)

What the triage of 2026-12-23 found, and the features the owner chose from it on 2026-12-24, in the release `0.7.0`. The defects come first, because two of them lose work or records without a word (steps 1 and 5) and three of them would happen more often with several workers (steps 2, 4 and 5). Steps 1 and 2 follow each other because they change the same tool, `harness branch update`. Then the small features: the project's own settings (step 6) and the three additions to the testing section of the method (step 7, one worker, since they change one section). Then the waves, strict by default and rolling by choice (steps 11 to 13; reworked on 2026-12-26 by the owner's decision, with steps 12a and 12b added), tried with two and three workers. The development version that the procedure `release` asks for before a final tag comes after them, with its migration note (step 13a); the owner reviews the note and the trial (step 14), then the final cut (step 15). Last, the consumer of this flow, `AndLD/quaerentor-flow`, was to take `0.7.0` (step 16, added by the owner on 2026-12-26). The take was prepared and stopped, and the owner put it off on 2026-12-27; it waits in the backlog, and what it found missing in the migration note is in the issue queue (I-64 to I-68). The note still has to say everything a project must do that has only the note. The numbers 8 to 10 are not used: those steps were taken out on 2026-12-24, before the flow started (the log says why). The flow itself runs one step at a time. It needs flow 5, whose I-42 (a branch updated by the workflow has no checks) parallel pull requests would meet all the time. Steps 7 and 11 stop for the owner's review, because they change the method and the rules of a flow. Every step has one model, since a step with two is estimated as the first alone until I-51 is fixed. The owner set the mode to seamless on 2026-12-24, as for flow 5, whose permissions it shares.

## Settings

```json
{
  "mode": "seamless",
  "askAt": "D2",
  "repos": {
    "quaerentor": { "remote": "AndLD/quaerentor-flow", "role": "consumer", "kinds": ["consumer-take"] }
  },
  "permissions": { "mode": "auto", "allow": ["Bash(git *)", "Bash(gh *)", "Bash(npm *)", "Bash(node *)", "Bash(sed *)", "Bash(ls *)"] }
}
```

## Steps

| # | Kind | Repo | Scope | Needs | Stops for | SP | Est. usage | Model | State |
| - | ---- | ---- | ----- | ----- | --------- | -- | ---------- | ----- | ----- |
| 1 | tasks | home | I-54, I-50 | — | — | 4 | 1% | C2 | ✅ |
| 2 | tasks | home | I-53 | 1 | — | 3 | 0.8% | C2 | ✅ |
| 3 | tasks | home | I-55, I-56, I-57 | 2 | — | 4 | 1% | C2 | ✅ |
| 4 | tasks | home | I-51 | 3 | — | 3 | 0.8% | C2 | ✅ |
| 5 | tasks | home | I-52, I-49 | 4 | — | 4 | 1% | C2 | ✅ |
| 6 | tasks | home | 4.9 | 5 | — | 1 | 0.3% | C2 | ✅ |
| 7 | tasks | home | 8.1, 8.2, 8.3 | 6 | owner review | 6 | 1.5% | C2 | ✅ |
| 11 | tasks | home | 7.1 | 7 | owner review | 4 | 2.4% | C3 | ✅ |
| 12 | tasks | home | 7.2 | 11 | — | 3 | 0.8% | C2 | ✅ |
| 12a | tasks | home | 7.4 | 12 | — | 3 | 0.8% | C2 | ✅ |
| 12b | tasks | home | 7.5 | 12a | — | 2 | 0.5% | C2 | ✅ |
| 13 | tasks | home | 7.3 | 12b | — | 2 | 0.5% | C2 | ✅ |
| 13a | tasks | home | I-59, I-60, I-61, I-62, I-63 | 13 | — | 6 | 1.6% | C2 | ✅ |
| 13b | cut | home | `0.7.0-dev.1` | 13a | — | 1 | 0.7% | C2 | ✅ |
| 14 | decision | home | the final cut of `0.7.0`, after the trial of 7.3 and a reading of the note of `0.7.0-dev.1` as a project that has only the note | 13b | owner review | 1 | 0.3% | — | ✅ |
| 15 | cut | home | `0.7.0` | 14 | — | 1 | 0.7% | C2 | ✅ |
| 16 | decision | home | whether `AndLD/quaerentor-flow` takes `0.7.0` in this flow; planned as a take, which was prepared and stopped: the owner put it off on 2026-12-27 (the log says how) | 15 | — | 2 | 0.5% | — | ✅ |

State: ⬜ not started · 🟡 running · ⏸ waits for the owner · ⛔ blocked · ✅ done. The State column is a cache of the repository's state; the log is the record.
