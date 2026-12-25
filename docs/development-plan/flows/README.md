[← Development plan index](../README.md)

# Flows of harness-framework

A flow is an ordered chain of steps that delivers one or more releases; an orchestrator runs it with the procedure `run-flow` and keeps its log. One file
per flow, `flow-<n>-<slug>.md` from the flow template of the plan method, and its log `flow-<n>-<slug>.log.md` from the flow-log template. Numbers are
identities; the order between flows is the `Needs:` line of a flow, else the number. A finished flow stays here.

The table is written from the flow files by `harness plan summary`; edit a flow file, not this table.

<!-- flows-index:start -->
| Flow | Releases | Mode | Size | Est. usage | Status |
| ---- | -------- | ---- | ---- | ---------- | ------ |
| [1 — Release 0.3.0 and its first consumer](./flow-1-release-0-3-0.md) | `0.3.0-dev.1`, `0.3.0-dev.2`, `0.3.0-dev.3`, `0.3.0` | seamless | 20 SP | 21.6% | ✅ |
| [2 — The 0.4.0 release](./flow-2-release-0-4-0.md) | `0.4.0-dev.1`, `0.4.0` | seamless | 30 SP | 45.1% | ✅ |
| [3 — The context optimization release](./flow-3-context-release.md) | `0.5.0-dev.1`, `0.5.0` | seamless | 41 SP | 45.9% | ✅ |
| [4 — The security release](./flow-4-security-release.md) | `0.6.0-dev.1`, `0.6.0-dev.2`, `0.6.0` | seamless | 48 SP | 69.1% | ✅ |
| [5 — The fixes after the security release](./flow-5-fixes-release.md) | `0.6.1-dev.1`, `0.6.1` | seamless | 6 SP | 2.4% | ✅ |
| [6 — Fixes from consumers, testing rules and parallel steps](./flow-6-parallel-steps-release.md) | `0.7.0-dev.1`, `0.7.0` | seamless | 44 SP | 13.6% | 🟡 |
<!-- flows-index:end -->
