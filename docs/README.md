# OctoPerson · 工程文档组

> 个人 AI 工作方式编译器（Personal AI Workflow Compiler）的工程规格文档集。
> **唯一上游事实源**：[`../OctoPerson.opus.md`](../OctoPerson.opus.md)（master blueprint）。本目录是从 blueprint 派生、面向实施的标准工程文档；如有冲突以 blueprint 为准，并应回写修正。
> 日期：2026-06-04 ｜ 维护：本文件随文档增改同步。

---

## 0. 一句话

OctoPerson 读取用户本地 Claude Code / Codex（及 dogfood 阶段的 OpenClaw）的真实历史，客观反向提炼「以后 AI 应如何与该用户协作」，编译成**可审查、可迁移、可执行、可回滚、带证据**的资产（Workflow Card / Skill / Policy / CLAUDE.md / AGENTS.md / hooks…），并以 marker 写入、版本治理、回放评估保证长期可信。它是**编译器 + 资产管理系统**，不是记忆库、不是聊天入口、不是 agent runtime。

## 1. 文档地图

| 文件 | 内容 | 读者 |
|---|---|---|
| [00_EXECUTIVE_BRIEF.md](00_EXECUTIVE_BRIEF.md) | 2 页决策摘要：定位、差异化、MVP、风险、下一步 | 决策者 |
| [01_PRD.md](01_PRD.md) | 产品需求：问题/用户/目标/非目标/提炼对象/用户故事/MVP 双轨/成功指标/cold-start | 产品 + 工程 |
| [02_ARCHITECTURE.md](02_ARCHITECTURE.md) | 技术选型(Node/TS)、monorepo、octoperson-core DI、pipeline、Episode Segmenter、连接器、provider、策略选择器 | 工程 |
| [03_DATA_MODEL.md](03_DATA_MODEL.md) | Event/Episode/Candidate/Workflow Card/Evidence(+反证)/workflow-pack.yaml/打分模型/生命周期/Policy | 工程 |
| [04_SECURITY.md](04_SECURITY.md) | 数据最小化、Privacy Modes、secret 扫描、LLM 后端隐私、6 类威胁、hook 发布闸、enforcement model | 工程 + 安全 |
| [05_VERSIONING_EVAL.md](05_VERSIONING_EVAL.md) | 版本治理、生命周期、Install Matrix、Marker/Patch 契约、Eval/Replay(baseline/labeling/shadow) | 工程 |
| [06_EXPORT_TARGETS.md](06_EXPORT_TARGETS.md) | 各平台导出策略、能力矩阵(enforcement_strength)、降级、载体决策、真实模板 | 工程 |
| [07_OCTO_REUSE.md](07_OCTO_REUSE.md) | Octo 家族(OctoAudit/UPersona/OctoDesk)可复用性审计 + 逐项提取计划 | 工程 |
| [08_ROADMAP.md](08_ROADMAP.md) | 双轨路线图 + 各 Phase 功能与验收 | 全员 |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | 分步骤实施计划（每步可 commit、可自测） | 实施者 |
| [SOURCE_LEDGER.md](SOURCE_LEDGER.md) | 证据台账 + 来源索引（事实分级、需复核项） | 全员 |

## 2. 统一术语与约定（所有文档共用，务必一致）

- **项目名** OctoPerson；**品类词** Personal AI Workflow Compiler；**CLI 主命令** `octoperson`（**不用 `op`**，撞 1Password）。
- **技术栈** Node/TypeScript，pnpm monorepo；**核心包** `octoperson-core`（DI 库，仿 OctoAudit `audit-core`，纯逻辑无 IO 副作用、可单测）。
- **canonical IR** = `workflow-pack.yaml`（**不是** `profile.yaml`；后者是 pack 内子文件）。
- **核心审查单位** = Workflow Card。数据层级：Evidence/Event/Episode → Candidate → Reviewed Artifact(Profile/Workflow Card/Skill/Policy/Quality Gate) → Personal Workflow Pack → Target Export。
- **MVP 双轨**：**Public MVP**(Claude Code + Codex) ／ **Private Dogfood**(Public + OpenClaw adapter，Hermes 只读) ／ **V1.5**(OpenClaw/Hermes 一等)。公开 MVP **不含** OpenClaw/Hermes 导出。
- **hooks = best-effort guardrail，不是完整 enforcement boundary**；能力矩阵用 `enforcement_strength: advisory | guardrail | enforceable`。质量门禁四语义：`pre_action_block / post_action_feedback / final_response_continue / manual_review_required`；可验证性：`text_checkable / tool_checkable / environment_checkable / manual_attestation / not_machine_verifiable`。
- **证据角色** `evidence_role: supporting | counter | failure | override`；证据 lineage 用 append-only + hash 链。
- **打分** 拆 `confidence_score / impact_score / risk_score / export_priority`，**加权加法（不连乘）**；`sensitivity/risk` 只压 export_priority。
- **写入** marker 三模式 `replace_marker_region / append_versioned_block / external_pack_only`；默认只生成 patch、不覆盖、可回滚。
- **LLM 后端** 默认本地(Ollama/纯规则)；**Host CLI**(`claude -p`/`codex exec`) = experimental opt-in（能力检测+降级）；敏感/secret 强制本地。
- **价值指标** = 减少用户重复提示/纠错次数（非任务成功率）。

## 3. 执行顺序（强约束）

先 **Octo 家族可复用性审计 + 抽 `octoperson-core` 骨架** → 定 **schema** → 写 **CC/Codex 连接器** → 脱敏 → 抽取 → Review → 导出 → 回放评估。不要从空白起步、也不要先写 connector。详见 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)。

> 注：本项目要求一次把所有值得实施的部分做完、最终是一个完整状态；分步骤只为方便开发与提交，**不分期上线**。
