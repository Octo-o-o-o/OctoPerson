# OctoPerson · 路线图（ROADMAP）

> **版本**：v1.0 · 2026-06-04
> **蓝图来源**：`OctoPerson.opus.md`（opus-1.0）§10.3 / §12.3 / §14.12
> **执行原则**：先抽 `octoperson-core` 骨架 → 定 schema → 写 connector，不从空白起步。见蓝图 §14.12。

---

## 双轨说明

> 见蓝图 §10.1。两轨并行，验收标准分开。

| 版本 | 数据源 | 导出 | OpenClaw/Hermes 地位 |
|---|---|---|---|
| **Public MVP** | Claude Code + Codex | CLAUDE/AGENTS/Skills | **不含**，OpenClaw/Hermes 进 V1.5 |
| **Private Dogfood** | Public + OpenClaw adapter | Public + OpenClaw workspace draft | **OpenClaw 一等**（Hermes 只读） |
| **V1.5** | + OpenClaw + Hermes 一等 | + workspace patch / profile distribution pack | **两者均一等** |

> 工程团队：OpenClaw dogfood adapter 与 Public MVP **平行开发但不进公开 MVP 验收**，防范围膨胀。

---

## Phase 1：Public MVP · Local Compiler（0–6 周）

### 目标

从 CC + Codex 历史提炼、审查、导出可用资产，证明「减少重复提示」核心价值。

### 执行顺序（见蓝图 §12.3 / §14.12）

1. **Octo 家族可复用性审计**（逐项判定 assistant-pack / audit-core / exportGate / propose-apply 哪些可直接复用）
2. **抽 `octoperson-core` 骨架**（Node/TS DI 库，仿 `audit-core`；注入 db / config / logger / modelProvider / packResolver / traceSink / clock / uuid / historyReader）
3. **定稿 schema**（`workflow-pack.yaml` / Event / Episode / Workflow Card / evidence，含反证字段）
4. 写 **CC + Codex 连接器**（宽容解析 + Episode Segmenter）
5. 写**脱敏层**（gitleaks/trufflehog/detect-secrets + 自定义 PII regex + tool_result_summary）
6. 在真实历史跑第一版抽取，产出 10 张卡做「这像不像我」校验
7. 做 **Review TUI** + 导出 + marker 写入 + diff/备份/回滚
8. 最小**回放评估**（2026-04 为切分点）

### 功能清单

| 功能 | 说明 |
|---|---|
| `octoperson scan` | 扫描 CC/Codex 历史；按项目/时间范围/任务类型筛选；扫描前预览（N session / 估算 token / 高风险文件数） |
| `octoperson index` | 建 SQLite + FTS5 索引；Episode 切分（§6.2 七条切分规则） |
| `octoperson distill --local` | 默认本地纯规则 + 可选本地模型（Ollama）；Host CLI / Cloud 均需显式 opt-in |
| `octoperson review` | TUI 审查：accept / edit / reject / 改作用域 / 改自动化等级 / 看证据 |
| `octoperson compile` | 编译策略选择器（§5.7）+ 上下文预算编译器（§5.8）+ 导出前 Linter |
| `octoperson apply --dry-run / --patch / --backup` | diff 预览 → 自动备份 → marker 写入（§8.6 三种写入模式） |
| `octoperson rollback --pack / --card` | 按 pack 或单张卡精确恢复 marker 区 |
| `octoperson eval replay --split <date>` | 时间切分回放评估 |
| 导出目标 | CLAUDE.md / AGENTS.md / 3–5 个 SKILL.md；marker 区隔离；不碰用户手写内容 |
| 版本能力（MVP 必备 8 项） | source_snapshot_id / card 版本状态 / export manifest / 行为 diff / 备份 / 回滚 / canary 通道 / 最小 eval |

> **实现状态（v0.1.0）**：`octoperson index` 的 SQLite + FTS5 索引已实现（better-sqlite3 + trigram FTS5，落盘持久化 `index.sqlite`，见 `packages/index/src/localIndex.ts`），不再是待办。

> **实现状态（v0.1.0）**：实际命令面为 `scan / index / distill / review / compile / apply / lint / rollback / eval / report / cold-start / export-vault / status / channel promote / doctor`（见 `packages/cli/src/index.ts`）。本表中的 `octoperson eval replay --split <date>` 在 v0.1.0 落地为顶层 `eval` 命令，**无 `replay` 子命令、无 `--split` 参数**（时间切分回放为 deferred，见 `docs/05_VERSIONING_EVAL.md` §5.1 标注）；另有本表未列的 `lint` / `doctor` / `export-vault` / `status`。

### OpenClaw 在 Phase 1 的地位

- **Private Dogfood**：OpenClaw adapter 与 Phase 1 并行开发，产出 OpenClaw workspace draft（MEMORY/USER/skills）
- **Public MVP**：不含 OpenClaw 导出；OpenClaw 不进公开验收

### Phase 1 验收标准

| 标准 | 量化目标 |
|---|---|
| 产出有价值的卡 | ≥ 10 张用户认可的 Workflow Card（accept 或 edit 后 accept） |
| 减少重复提示 | **Post-apply success（非 Phase 验收，单独度量）**：导出后 7 天真实使用中重复提示/纠错下降。Phase 验收只用 pre-merge 的 replay/shadow 指标（见 IMPLEMENTATION_PLAN §0 DoD）|
| 可审查可回滚 | 用户能看 diff、删改错误项、一键回滚，无数据损坏 |
| 导出文件质量 | CLAUDE.md/AGENTS.md 简短（≤200 行 / ≤32 KiB）、有用、通过 Linter |
| 脱敏合格 | 无 PII / secret 进入证据库或导出文件 |

---

## Phase 2：Portable Pack + Hermes（6–12 周）

### 目标

扩展输出到 Hermes；完整 git 版本治理；canary/回滚生产化；最小回放评估系统化。

### 功能清单

| 功能 | 说明 |
|---|---|
| **Hermes 读写** | 读 MEMORY.md/USER.md/state.db/skills/config.yaml；写回注意字符硬上限 + frozen snapshot（下个 session 生效）；Hermes distribution pack（§6.3 强制排除清单）|
| **Agent Skills 导出** | 导出 `.agents/skills/` 标准格式（description **尽量短**；`≤60 字符` 官方未证实，仅 `name ≤64` 有据，见 SOURCE_LEDGER）|
| **Hermes distribution pack** | 仿 `distribution.yaml`：include SOUL/config/skills，强制排除 auth.json/.env/memories/sessions/state.db/logs |
| **hooks/approval 降级** | 按能力矩阵（§6.7）：CC hook → Codex hook + approval → OpenClaw exec approvals + plugin → Hermes blocklist + approval；标注 enforcement_strength |
| **git 版本化** | 资产目录 git 管理；每次 compile/apply 自动 commit；diff/回滚天然可用 |
| **canary 通道** | draft → review → canary → active → stable；Install Matrix（§8.7）展示跨工具版本漂移 |
| **最小回放评估** | 时间切分回放 + 运行反馈闭环；核心指标：纠错次数 + 偏好遵循率 |
| **卡片生命周期状态机** | discovered → candidate → eval_pending → evaluating → review_pending → approved → active → superseded / rolled_back / muted / deprecated（§8.5）|

### OpenClaw/Hermes 在 Phase 2 的地位

- **Hermes**：进入正式导出目标（一等）
- **OpenClaw**：dogfood 已在 Phase 1 验证，Phase 2 做官方/自建 wiki 分两个 exporter 的生产化

### Phase 2 验收标准

- Hermes distribution pack 可迁移（另一台机器 import 后 agent 行为一致）
- canary 通道可用：单项目先启用、稳定后全局推
- Install Matrix 可展示：哪张卡在哪个 agent 是什么状态

---

## Phase 3：Continuous Distillation（3–6 月）

### 目标

从「周期体检」升级为「持续编译」；运行反馈闭环完整；可选 MCP server；扩展生态适配。

### 功能清单

| 功能 | 说明 |
|---|---|
| **watch / hooks 周期重扫** | 监控 CC/Codex session 新增；定期触发 distill/lint |
| **每周新规则报告** | 「本周新形成的偏好 / 规则 / 技能」摘要；staleness/contradiction lint |
| **运行反馈完整闭环** | 本地结构化事件（触发/取消/纠错/误触发）→ 自动调整置信度 / 自动化等级 |
| **触发路由器** | 多卡同时命中时组合触发；输出 suggest/plan/apply/block 模式 + 触发原因/未触发原因（§5.6）|
| **可选 Personal Workflow MCP Server** | 只读 MCP server，让所有 agent 读同一套 profile/workflow（§6.8）|
| **Cursor/Cline/OpenCode 适配** | 经 skillkit 做跨工具格式转换（OctoPerson 作为上游编译层）|
| **`octoperson skills mine`** | 从高频模式自动挖候选 Skill（`--min-frequency 3`）|

### OpenClaw/Hermes 在 Phase 3 的地位

- 两者均作为持续 watch 数据源
- OpenClaw wiki exporter 做生产化（`wiki-ingest.sh` 契约对齐）
- Hermes distribution 进持续更新流水线

---

## Phase 4：Team / Enterprise（6 月后）

### 目标

从个人工作方式升级为团队 AI 经验沉淀；商业化关键阶段。

### 功能清单

| 功能 | 说明 |
|---|---|
| **团队 profile** | 个人 vs 团队 pack merge；个人规则不污染团队全局 |
| **敏感策略 + 隔离** | 按团队成员/项目隔离命名空间；禁共享 embedding 索引 |
| **离线模型包** | 企业私有部署；zero network |
| **SSO/RBAC/审计** | 合规审计 + 权限分层 |
| **组织 Skill Library** | 团队 skill 共享与版本管理 |
| **新人 onboarding** | 从团队 AI 历史生成「项目 AI Handbook」；新人直接获得团队工作协议 |

### OpenClaw/Hermes 在 Phase 4 的地位

- 作为团队 agent 基础设施的数据源（OpenClaw 多 agent 流水线的历史）
- Hermes distribution 作为团队 skill 分发格式

---

## MVP 不做什么（明确范围边界）

> 见蓝图 §10.4。

- 云同步
- 完整 agent runtime
- 团队权限 / SSO
- 浏览器插件
- 把全部历史做 RAG 当唯一卖点
- 聊天 UI
- 自动写入用户现有配置（必须 diff 确认）
- OpenClaw / Hermes 导出（Public MVP，进 V1.5）
- 自动多 agent 交叉 review 编排（进 V2+）
- 一上来支持所有平台（先 CC + Codex）

---

## 关键技术决策备忘

| 决策 | 结论 | 依据 |
|---|---|---|
| 技术栈 | Node/TypeScript · pnpm monorepo | 复用 OctoAudit audit-core（Node），避免双栈；见蓝图 §6.9 |
| 核心包 | `octoperson-core`（DI 库，仿 audit-core） | 不绑 Electron / 平台；in-memory SQLite 可单测；见蓝图 §14.3 |
| canonical IR | `workflow-pack.yaml`（`profile.yaml` 是 pack 子文件） | 见蓝图 §7.2 |
| 审查核心单位 | Workflow Card | 见蓝图 §5.3 |
| LLM 后端默认值 | 本地纯规则 + 可选本地模型（Ollama），零网络 | Host CLI / Cloud 均显式 opt-in；见蓝图 §6.10 |
| 写入契约 | Marker 区隔离（`OCTOPERSON:BEGIN/END`），不碰用户手写内容 | 见蓝图 §8.6 |
| 成功指标 | 减少用户重复提示与纠错次数（非任务成功率） | VARS 约束；见蓝图 §4.2 |
| 连接器解析策略 | 宽容解析：未知字段进「未知桶」不报错；按 version 路由 | CC/Codex 官方零 schema 稳定性承诺；见蓝图 §6.3 |

---

## 附：执行起点（第 0 步）

> 见蓝图 §12.3 完整执行顺序。

```
第 1 步  Octo 家族可复用性审计（§14.13 逐项判定）
第 2 步  抽 octoperson-core 骨架 + 定稿 schema
第 3 步  写 CC + Codex 连接器 + 宽容解析器 + Episode Segmenter
         （OpenClaw 作 dogfood adapter，与 Public MVP 并行但分开验收）
第 4 步  写脱敏层
第 5 步  在真实历史跑第一版抽取，产出 10 张卡做校验
第 6 步  Review UI + 导出 + marker 写入 + diff/备份/回滚
第 7 步  最小回放评估（2026-04 切分点）+ 对标拆解 skill-optimizer / SpecStory
```

> 完整分步实施计划见 `docs/IMPLEMENTATION_PLAN.md`（Phase 0–14 实施分解，以该文件为实施依据）。
