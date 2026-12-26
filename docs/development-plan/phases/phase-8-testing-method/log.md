[← Phase 8](./README.md)

# Phase 8 — work log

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
- **Tasks:** 8.1 to 8.3, promoted from the backlog items B-15, B-16 and B-18.
- **Branch:** `docs/triage-reports-2026-12-23`
- **Decisions / deviations from the plan:** the owner decided on 2026-12-24 to take the reduced form of the three requests, as the triage recommended, together, since they change one section. No task adds a switch, a check or a CI job; one that turns out to need it goes back to the owner.
- **Problems / blockers / findings:** none.
- **Next step:** flow 6 reaches 8.1 after 4.9.
- **Verify with:** `npm run docs:check`

### 2026-12-26 — the phase is closed
- **Tasks:** 8.1, 8.2, 8.3 (pull requests #314, #315, #316), done in step 7 of flow 6.
- **Branch:** `docs/phase-8-close` — done.
- **Decisions / deviations from the plan:** the owner approved the three rules on 2026-12-26 ("Approve with sentence", on the question whether to approve them with one sentence added to 3.5), through the orchestrator of flow 6. The sentence is in 3.5: only the cases that fit the code apply (code that only calls an outside service needs just "an answer that never comes"), and the probe of C3 reads the same. The exit criteria hold: section 3 of the method has 3.5, 3.6 and 3.7, each saying when it applies; the code review has the probes (C3 for 3.5 and 3.6, C5 for 3.7); both stack presets name the library of the role `property-testing` (fast-check, Hypothesis); `core/reviews/code/load-targets-template.md` exists and C5 links it; a project without these risks has nothing to do. Deferred: mutation testing (backlog item B-17), as the phase said.
- **Problems / blockers / findings:** none.
- **Next step:** Phase 7 (7.1), by the flow.
- **Verify with:** `npm run docs:check`, `node --test`
