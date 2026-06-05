# OctoPerson · Reuse Audit Result

Date: 2026-06-05

This document records the Phase 0 reuse audit required by `docs/IMPLEMENTATION_PLAN.md`.
The audit was performed read-only against:

- `/Users/wangyixiao/WorkSpace/OctoAudit`
- `/Users/wangyixiao/CompanySpace/UPersona`
- `/Users/wangyixiao/WorkSpace/OctoDesk`

## Summary

The reuse decision from `OctoPerson.opus.md` remains valid after checking the local projects. OctoPerson should reuse mechanisms and contracts, not domain content. The implementation starts with a fresh `octoperson-core` DI library and ports only the reusable shapes: pack loader, audit envelope/hash-chain pattern, proposal/apply review contract, lifecycle semantics, export gates, and templates.

## Decisions

| Asset | Local Evidence | Decision | Notes |
|---|---|---|---|
| `audit-core` DI style | `OctoAudit/packages/audit-core/src/deps.ts` | Adapt | The DI bundle is directly compatible with a pure Node core. OctoPerson changes the domain interfaces and keeps injected `db/config/logger/modelProvider/packResolver/traceSink/clock/uuid/historyReader`. |
| Pack resolver | `OctoAudit/packages/audit-core/src/auditPackResolver.ts` | Adapt | The runtime-first/source-fallback loader and `syncToRuntime()` pattern are reused. Phase 0 supports only builtin/local sources; remote is deliberately excluded. |
| Host Electron wiring | `OctoAudit/electron/services/host/packResolver.ts` | Do not reuse | This only maps Electron app paths into the core resolver. OctoPerson is CLI/TUI-first, so path wiring belongs in CLI config. |
| Template import safety ideas | `OctoAudit/packages/audit-core/src/templateImport/*` | Adapt later | Useful for cold-start Markdown reverse import, but `.docx` parsing and audit report details are out of scope for Phase 0. |
| Report readiness and validation issues | `OctoAudit/packages/audit-core/src/__tests__/reportReadiness.test.ts` and related services | Adapt | The gate shape maps to OctoPerson export readiness: evidence completeness, scope legality, marker conflict, hook safety. Domain checks are rewritten. |
| UPersona skill pack schema | `UPersona/apps/api/src/lib/skill-pack-schema.ts` | Adapt | The structured pack validation confirms the value of narrow, schema-first pack contracts. OctoPerson will use Zod schemas from `docs/03_DATA_MODEL.md`, not the UPersona business schema. |
| UPersona lifecycle/staleness patterns | `UPersona/docs/storage-lifecycle.md`, `UPersona/apps/api/src/lib/stale-recompile.ts` | Adapt | Lifecycle semantics are reused in the card state machine. Storage layer is rewritten for local SQLite/registry. |
| UPersona evidence tests/routes | `UPersona/apps/api/src/routes/evidence.ts`, `UPersona/apps/api/src/tests/evidence-*.test.ts` | Adapt | Useful for evidence authority and rejection handling. Cloudflare/D1 and route code are not reused. |
| Append-only audit hash chain | `OctoDesk/server/src/services/audit/recordAuditEvent.ts` | Adapt | The per-chain hash idea and canonical event names are reused. Phase 0 implements an in-memory trace sink; durable storage comes later. |
| Audit event name lint | `OctoDesk/tests/scripts/audit-event-name-lint.test.ts` | Adapt | Canonical `<resource>.<past_tense>[.modifier]` naming is enforced in core tests and will become a linter rule. |
| CLAUDE/AGENTS/SKILL templates | `OctoDesk/CLAUDE.md`, `OctoDesk/AGENTS.md`, `OctoDesk/resources/skills/builtin/*/SKILL.md` | Adapt | Structure and marker habits are useful. Business content is not copied. |
| Electron IPC/mobile app/license enforcement | OctoDesk and OctoAudit app shells | Do not reuse | Platform/runtime concerns do not belong in the local-first CLI MVP. |

## Phase 0 Implementation Consequence

The first code commit creates:

- `packages/core` with DI interfaces, in-memory DB, audit trace sink, and a builtin/local workflow pack resolver.
- thin package shells for connectors/redaction/index/providers/exporters/linter/cli/review-ui, so later phases can fill them without changing the monorepo contract.
- a minimal builtin `workflow-compiler` pack fixture used by core tests.

Remote pack sources, Electron host path wiring, domain-specific audit standards, UPersona Cloudflare storage, and OctoDesk business templates are intentionally not copied.

