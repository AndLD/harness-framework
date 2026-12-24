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
