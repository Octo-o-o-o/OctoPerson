# 03 数据模型（Data Model）

> **OctoPerson · 个人 AI 工作方式编译器**
> 版本：opus-1.0 · 日期：2026-06-04
> 技术栈：Node/TypeScript · Schema 工具：**Zod**
> Canonical IR：`workflow-pack.yaml`（`profile.yaml` 是其子文件）
> 核心单位：**Workflow Card**

本文档是数据模型的规范性参考。每节给出 Zod 风格 TypeScript 类型 + YAML schema 示例 + 字段说明表。可直接据此写 Zod schema 代码（路径：`packages/core/schemas/`）。

---

## 目录

1. [Event — 统一 IR](#1-event--统一-ir)
2. [Episode — 任务级单元](#2-episode--任务级单元)
3. [MemoryCandidate / Workflow Card](#3-memorycandidate--workflow-card)
4. [Evidence 模型](#4-evidence-模型)
5. [打分模型](#5-打分模型)
6. [workflow-pack.yaml — Pack 清单](#6-workflow-packyaml--pack-清单)
7. [生命周期状态机](#7-生命周期状态机)
8. [Policy / Quality Gate](#8-policy--quality-gate)

---

## 1. Event — 统一 IR

**定位**：所有数据源（Claude Code、Codex、OpenClaw、Hermes）的统一中间表示（Intermediate Representation）。连接器（Connectors）将各平台原始 JSONL/SQLite 宽容解析后，输出标准 Event。Event 是最小不可分割的观测单元（见蓝图 §6.2）。

> ⚠️ 连接器必须**宽容解析**：未知 `type`/字段进「未知桶」不报错；用 `source_version` 做版本路由。CC/Codex 官方均无 schema 稳定性承诺。

### Zod Schema

```typescript
import { z } from "zod";

// ─── 枚举 ─────────────────────────────────────────────────────────────────
const SourceEnum = z.enum([
  "claude_code",
  "codex",
  "openclaw",
  "hermes",
  "repo",
  "other",
]);

const RoleEnum = z.enum(["user", "assistant", "system", "tool"]);

const EventTypeEnum = z.enum([
  "user_message",
  "assistant_message",
  "tool_call",
  "tool_result",
  "shell_command",
  "file_patch",
  "error",
  "approval_request",
  "approval_decision",
  "compact_summary",
  "memory_write",
  "hook_event",
  "unknown",          // 未知/官方 schema 漂移类型进此桶，不丢弃不崩（据 Codex 复审）
]);

const SensitivityEnum = z.enum(["low", "medium", "high", "secret"]);

// ─── tool_result_summary（§9.5 数据最小化核心机制）───────────────────────
// 默认不摄取 tool_result 原文；改摄取此结构化摘要，
// 既绕开 secret 高发区，又保留 eval/质量门禁所需信号。
const ToolResultSummarySchema = z.object({
  command: z.string().optional(),
  exit_code: z.number().int().optional(),
  output_class: z
    .enum([
      "test_failure",
      "build_ok",
      "lint_error",
      "diff_present",
      "file_created",
      "test_pass",
      "unknown",
    ])
    .optional(),
  files_created: z.array(z.string()).optional(),
  evidence_usable_for_gate: z.boolean().default(false),
  // 仅在脱敏后、且对门禁有用时才存
  redacted_excerpt: z.string().optional(),
});

// ─── Event ────────────────────────────────────────────────────────────────
export const EventSchema = z.object({
  id: z.string().uuid(),
  source: SourceEnum,
  source_version: z.string().nullable(),          // CC version 字段 / Codex 版本
  session_id: z.string(),                         // 跨文件分组键
  uuid: z.string().nullable(),                    // CC 每事件 uuid
  parent_uuid: z.string().nullable(),             // CC 对话树（parent_uuid 链，断链时保留不可丢）
  project_path_hash: z.string(),                  // cwd SHA-256 脱敏
  project_path_redacted: z.string(),              // 可读脱敏路径，如 ~/WorkSpace/<HASH>
  git_branch: z.string().nullable(),              // CC 实测每事件都有
  timestamp: z.string().datetime(),              // ISO 8601
  role: RoleEnum,
  event_type: EventTypeEnum,
  content_redacted: z.string(),                   // 脱敏后的内容摘要；不复制完整原文
  raw_pointer: z.string(),                        // 指回原文件+偏移，格式: file_path#byte_offset
  sensitivity: SensitivityEnum,
  // ─── 宽容解析支持（据 Codex 复审，官方 schema 漂移时不丢不崩）───
  schema_version: z.string(),                     // 本对象 schema 版本，用于迁移
  raw_type: z.string().nullable(),                // 平台原始 type 字符串（event_type=unknown 时保留）
  unknown_payload_pointer: z.string().nullable(), // 未知载荷指回原文件偏移（不复制内容）
  parse_warnings: z.array(z.string()),            // 解析告警（缺字段/类型不符/降级处理）
  // tool_result/命令 stdout 的最小化摘要（见 §9.5）
  tool_result_summary: ToolResultSummarySchema.optional(),
  metadata: z.object({
    files_touched: z.array(z.string()).optional(),
    commands: z.array(z.string()).optional(),
    exit_codes: z.array(z.number().int()).optional(),
    model: z.string().optional(),
    tool_name: z.string().optional(),
    is_error: z.boolean().optional(),
  }).optional(),
});

export type Event = z.infer<typeof EventSchema>;
```

### 字段说明

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` | 全局唯一标识，由连接器生成 |
| `source` | enum | 数据来源平台 |
| `source_version` | `string\|null` | 平台版本号，用于版本路由 |
| `session_id` | `string` | 跨文件分组键；CC = session uuid，Codex = rollout uuid |
| `uuid` | `string\|null` | 平台原生事件 uuid（CC 有，Codex 无） |
| `parent_uuid` | `string\|null` | 对话树父节点；分段失败时保留链，宁可粗切不可断链 |
| `project_path_hash` | `string` | cwd 绝对路径 SHA-256，不存明文路径 |
| `project_path_redacted` | `string` | 可读脱敏路径，保留最后两级目录名 |
| `git_branch` | `string\|null` | 实测 CC 每事件都有；用于项目/分支级归因 |
| `timestamp` | `datetime` | ISO 8601；Codex history.jsonl 为毫秒时间戳，连接器转换 |
| `role` | enum | `user/assistant/system/tool` |
| `event_type` | enum | 归一化枚举；未知类型入 unknown 桶 |
| `content_redacted` | `string` | 脱敏后内容摘录；禁止存完整原文；连接器摄取即脱敏 |
| `raw_pointer` | `string` | 原始文件偏移指针，不复制原文 |
| `sensitivity` | enum | 由脱敏器在摄取时标注 |
| `tool_result_summary` | 对象 | 替代 tool_result 原文的结构化摘要（见 §9.5）|
| `metadata.files_touched` | `string[]` | 本事件涉及的文件路径列表 |
| `metadata.is_error` | `bool` | 是否为错误事件（用于成功率计算） |

### YAML 示例

```yaml
id: "550e8400-e29b-41d4-a716-446655440000"
source: claude_code
source_version: "2.1.77"
session_id: "abc123"
uuid: "evt-uuid-001"
parent_uuid: null
project_path_hash: "sha256:a1b2c3..."
project_path_redacted: "~/WorkSpace/OctoPerson"
git_branch: "main"
timestamp: "2026-06-01T10:30:00Z"
role: user
event_type: user_message
content_redacted: "先给方案再实施，不要直接改"
raw_pointer: "~/.claude/projects/-Users-wangyixiao-.../abc123.jsonl#byte:4096"
sensitivity: low
tool_result_summary: null
metadata:
  files_touched: []
  commands: []
  is_error: false
```

---

## 2. Episode — 任务级单元

**定位**：在 Event 之上聚合一层——代表「一个用户目标的完整生命周期」。工作流归纳应从 Episode 出发（对应 AWM 论文的 trajectory），而非散事件（见蓝图 §6.2）。

**切分要点（Episode Segmenter）**：按以下信号切分；一个长 session 可切出多个 Episode；分段失败时保留 parent_uuid 链，宁可粗切不可断链：

1. 用户目标变化（新的高级指令、明确「换任务」）
2. 时间间隔超阈值（建议 >30min 无交互）
3. `compact_boundary` 事件出现
4. Tool burst 结束（连续工具调用簇收尾）
5. 文件集合切换（涉及文件集完全更换）
6. `final summary` / `compact_summary` 事件
7. 任务类型切换（code→research 等）

### Zod Schema

```typescript
const TaskTypeEnum = z.enum([
  "code",
  "research",
  "doc",
  "release",
  "review",
  "debug",
  "design",
  "ops",
  "unknown",
]);

const OutcomeEnum = z.enum(["success", "failure", "partial", "unknown"]);

const PrivacyClassEnum = z.enum([
  "normal",
  "sensitive",
  "secret",
  "client_data",
  "no_export",
]);

export const EpisodeSchema = z.object({
  id: z.string().uuid(),
  source: SourceEnum,
  project_redacted: z.string(),
  time_range: z.tuple([z.string().datetime(), z.string().datetime()]),
  user_goal: z.string(),           // 用户原始任务目标（从首条 user_message 提取）
  task_type: TaskTypeEnum,
  outcome: OutcomeEnum,            // 基于 exit_codes/is_error/completion 推断
  event_ids: z.array(z.string()), // Event.id 列表，按时序排列
  privacy_class: PrivacyClassEnum,
  // ─── 分段 lineage（据 Codex 复审：支持失败/合并/重切 + 人工修正）───
  schema_version: z.string(),
  parent_session_id: z.string(),                  // 源 session
  parent_episode_id: z.string().nullable(),       // 若由某 episode split/merge 而来
  boundary_reason: z.enum([
    "task_switch", "explicit_user_reset", "file_context_change",
    "time_gap", "compact_boundary", "tool_burst_end", "final_summary", "model_inferred",
  ]),
  segmenter_version: z.string(),
  segmentation_confidence: z.enum(["high", "medium", "low"]),
  segment_warnings: z.array(z.string()),
  manual_override: z.boolean().default(false),    // Review UI 中 merge/split 后置 true
});

export type Episode = z.infer<typeof EpisodeSchema>;
```

### 字段说明

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` | Episode 唯一 ID |
| `source` | enum | 数据源平台 |
| `project_redacted` | `string` | 脱敏项目名 |
| `time_range` | `[datetime, datetime]` | 任务开始/结束时间 |
| `user_goal` | `string` | 用户原始目标（脱敏摘录）|
| `task_type` | enum | 任务分类；用于 scope 归因和 Workflow Card 触发 |
| `outcome` | enum | 成功/失败/部分/未知；`failure` 的 Episode 用于 evidence_role=failure |
| `event_ids` | `string[]` | 包含的 Event id 列表（引用不复制）|
| `privacy_class` | enum | `no_export` 时整个 Episode 不参与提炼和导出 |

---

## 3. MemoryCandidate / Workflow Card

**定位**：OctoPerson 的**核心单位**（见蓝图 §5.3、§7.1）。每张卡代表一条「带证据的、用户审查后的工作方式」。

- **MemoryCandidate**：AI 提炼出的候选（待审状态，`lifecycle.status = draft`）。
- **Workflow Card**：经用户审查确认后的最小资产单元（面向用户审查的核心单位）。

两者同构，用 `lifecycle.status` 区分阶段。

### Zod Schema

```typescript
const CardKindEnum = z.enum([
  "user_profile",        // 用户身份/沟通风格等稳定画像
  "preference",          // 正向偏好
  "anti_preference",     // 明确不想要的行为
  "workflow",            // 多步工作流程
  "quality_gate",        // 质量门禁/验证要求
  "project_rule",        // 特定项目规则
  "skill_candidate",     // 适合做成 Skill 的候选
  "episodic",            // 情节性知识（一次性事件）
  "environment_fact",    // 环境/工具事实
  "safety_rule",         // 安全/合规约束
]);

const ScopeEnum = z.object({
  level: z.enum(["global", "tool", "project", "repo", "directory", "task_type"]),
  target: z.string().nullable(),  // 如：tool=claude_code, project=/path/hash, task_type=release
});

const AutomationLevelEnum = z.enum(["L0", "L1", "L2", "L3", "L4", "L5"]);
// L0=关闭 L1=仅提示 L2=自动规划 L3=执行安全步骤 L4=执行前确认 L5=强制门禁

const CarrierEnum = z.enum([
  "claude_md",     // 全局 CLAUDE.md（短规则/偏好，≤200行）
  "agents_md",     // AGENTS.md（Codex，≤32KiB）
  "skill",         // SKILL.md（长流程，progressive disclosure）
  "hook",          // hooks（L4-L5 强制机制）
  "policy",        // 独立 policy 文件
  "project_file",  // 项目级 CLAUDE.md/AGENTS.md
  "references",    // 低频参考知识（不常驻）
  "none",          // 不导出（临时/一次性）
]);

const EvidenceStrengthEnum = z.enum([
  "source_backed",  // 直接证据支撑（见蓝图 §7.1）
  "inferred",       // 推断（无直接引用）
  "weak",           // 弱证据（不默认导出）
]);

const StabilityEnum = z.enum([
  "stable",      // 长期一致，适合 global
  "evolving",    // 仍在变化，慎用 global
  "transient",   // 临时性，不导出
  "deprecated",  // 已废弃
]);

// ─── 生命周期（双时间轴，见 §7.1 + §8.5）───────────────────────────────
// tvalid: 规则在现实中有效的时间段（业务语义）
// tinvalid: 数据库中存在的时间段（技术语义，append-only 不删，只标失效）
const LifecycleSchema = z.object({
  // tvalid（业务有效期）
  valid_from: z.string().datetime(),
  valid_to: z.string().datetime().nullable(),      // null = 仍有效
  first_seen: z.string().datetime(),
  last_seen: z.string().datetime(),
  // tinvalid（数据库存在期）
  created_at: z.string().datetime(),
  invalidated_at: z.string().datetime().nullable(), // null = 仍存在
  // 状态机状态（见第7节完整状态机）
  status: z.enum([
    // 据 Codex 复审：本枚举只管「卡片校验/有效性」；
    // canary/stable/stale 属 install_matrix(per-target 通道)，不在此。
    "discovered",   // 原始信号被检测到（尚未成卡）
    "draft",        // = candidate：AI 提炼出的候选
    "eval_pending",
    "evaluating",
    "review_pending",
    "approved",
    "active",
    "superseded",
    "rolled_back",
    "muted",
    "deprecated",
    "archived",
    "rejected",
    "project_only",
    "sensitive_hold",
  ]),
  superseded_by_id: z.string().nullable(),  // 单向链，可追溯
  reviewer_id: z.string().nullable(),        // 谁审查的
  reviewed_at: z.string().datetime().nullable(),
  eval_run_id: z.string().nullable(),        // 关联自动评估
  rationale: z.string().nullable(),          // 状态变更原因
});

// ─── 导出目标映射 ────────────────────────────────────────────────────────
const ExportsSchema = z.object({
  claude_md: z.boolean().default(false),
  agents_md: z.boolean().default(false),
  agent_skill: z.boolean().default(false),
  hook: z.boolean().default(false),
  mcp_memory: z.boolean().default(false),
  openclaw: z.boolean().default(false),
  hermes: z.boolean().default(false),
  markdown_kb: z.boolean().default(false),
});

// ─── MemoryCandidate / Workflow Card ─────────────────────────────────────
export const WorkflowCardSchema = z.object({
  id: z.string(),                         // 语义 slug，如 plan_then_implement
  schema_version: z.string(),             // 据 Codex 复审：每个持久对象带 schema_version，支持迁移
  kind: CardKindEnum,
  profile_id: z.string(),                 // 多身份支持（公司/个人/研究/BD）
  // ─ provenance（据 Codex 复审：P9 回滚/P10 eval/行为 diff 依赖，P1 一次补齐）─
  source_snapshot_id: z.string(),         // 来自哪次扫描快照
  scan_profile_id: z.string(),            // 用哪个筛选配置
  extractor_version: z.string(),          // 提炼器版本
  prompt_version: z.string().nullable(),  // LLM 提炼时的 prompt 版本（规则信号为 null）
  model: z.string().nullable(),           // 提炼所用模型（规则信号为 null）
  input_hash: z.string(),                 // 提炼输入的 hash（可复现）
  artifact_version: z.number().int(),     // 本卡 artifact 版本号（独立版本化）
  scope: ScopeEnum,

  // ─ 内容结构（来自 ReUseIt 的前后置条件/回退）─
  statement: z.string(),                  // 一句话陈述
  trigger: z.array(z.string()),           // 触发条件列表
  preconditions: z.array(z.string()),     // 执行前必须满足
  steps: z.array(z.string()),             // 执行步骤
  postconditions: z.array(z.string()),    // 完成判定条件
  fallback: z.array(z.string()),          // 失败/不确定时的处理
  not_applicable: z.array(z.string()),    // 明确不适用的场景

  // 简化形式（preference/quality_gate 等 kind 可只用 condition+action）
  condition: z.string().nullable(),
  action: z.string().nullable(),

  // ─ 信任与证据 ─
  // confidence 不再独立持久化：以 scoring.confidence_score 为唯一权威值；
  // 如 UI 需要可派生只读镜像，但不写入持久 schema（据 Codex 复审，消除双写）
  evidence_strength: EvidenceStrengthEnum,
  content_hash: z.string(),                   // SHA-256(source+statement)，幂等去重

  // ─ 时间与稳定性 ─
  stability: StabilityEnum,
  sensitivity: SensitivityEnum,
  lifecycle: LifecycleSchema,

  // ─ 证据列表（见第4节）─
  // 本机 DB 内为 EvidenceItem(Local)；导出进 pack 时由导出器投影为 ExportEvidenceRecord（去 raw_pointer/明文路径，P0-1）
  evidence: z.array(z.lazy(() => EvidenceItemSchema)),
  conflicts_with: z.array(z.string()),        // 冲突 card id 列表

  // ─ 打分（唯一权威结构，据 Codex 复审：以 scoring 单源，不再顶层散落四个 optional）─
  // ScoringSchema 见第5节；实现时需先定义或用 z.lazy 解决前向引用。
  // draft/candidate 未评分时 scoring 为 undefined（由 lifecycle.status 校验，不靠 optional 漂移）。
  scoring: z.lazy(() => ScoringSchema).optional(),

  // ─ 自动化与载体决策（§5.5、§5.7）─
  automation_level: AutomationLevelEnum,
  recommended_carrier: CarrierEnum,
  carrier_rationale: z.string(),              // 为何选此载体，给用户审查

  // ─ 导出与审查 ─
  exports: ExportsSchema,
  // 据 Codex 复审（P1-2）：review.status 是 lifecycle.status 的**只读派生投影**（见附录 B），
  // 不再持久化为第二权威态；持久层只存人工注记，审查决策本身记于
  // lifecycle.status + lifecycle.reviewer_id/reviewed_at/rationale。
  review: z.object({
    note: z.string().optional(),
  }),
});

export type WorkflowCard = z.infer<typeof WorkflowCardSchema>;
```

### 字段说明表

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `string` | 语义 slug（如 `plan_then_implement`），人可读 |
| `kind` | enum | 卡片类型；决定结构侧重点（workflow 用 steps，preference 用 statement）|
| `profile_id` | `string` | 支持多身份（公司/个人/研究）隔离 |
| `scope.level` | enum | `global` 需跨项目证据；单项目证据**绝不**标 global |
| `trigger` | `string[]` | 何时激活此卡（上下文信号、关键词、任务类型）|
| `preconditions` | `string[]` | 执行前必须满足的条件（ReUseIt 概念）|
| `postconditions` | `string[]` | 判定任务完成的条件 |
| `fallback` | `string[]` | 失败或不确定时的降级处理 |
| `not_applicable` | `string[]` | 明确排除的场景，防误触发 |
| `scoring` | 对象 | **唯一权威打分结构**（confidence_score/impact_score/risk_score/export_priority，见第5节）；已移除顶层 `confidence` 单字段，避免双写（据 Codex 复审）|
| `evidence_strength` | enum | `source_backed` 有直接引用；`weak` 弱证据，不默认导出 |
| `content_hash` | `string` | SHA-256 幂等去重，防同一模式反复提炼 |
| `stability` | enum | `stable` 才适合升 global；`transient` 不导出 |
| `lifecycle` | 对象 | 双时间轴 tvalid/tinvalid + 状态机 |
| `automation_level` | `L0-L5` | L0–L2 用建议性指令；L4–L5 必须用强制机制（hooks/approval）|
| `recommended_carrier` | enum | 策略选择器（§5.7）输出的推荐载体 |
| `carrier_rationale` | `string` | 推荐原因，用户可一键改（如「这条别做 skill，写进 CLAUDE.md」）|
| `exports` | 对象 | 各目标平台是否导出的开关 |
| `review.note` | `string?` | 人工注记；`review.status`（pending/accepted/...）是 `lifecycle.status` 的只读派生投影，不持久化（附录 B）|

### YAML 示例（plan_then_implement）

> ⚠️ **部分片段**：为可读性省略了 `evidence[]`（每条约 20 个必填字段）与 `conflicts_with`；完整可 `parse()` 的 valid/invalid fixtures 位于 `packages/core/__fixtures__/`，由 CI 强制对每个「valid 示例」跑 Zod parse（见 IMPLEMENTATION_PLAN P1 验收）。manifest / policy 示例则为完整可解析。

```yaml
id: plan_then_implement
schema_version: "1.0"
kind: workflow
profile_id: default
# provenance（schema 必填，非 nullable）
source_snapshot_id: "770e8400-e29b-41d4-a716-446655440010"
scan_profile_id: default
extractor_version: "0.1.0"
prompt_version: "distill-v1"          # 规则信号来源时为 null
model: "qwen2.5-coder:7b"             # 规则信号来源时为 null
input_hash: "sha256:1f9a..."
artifact_version: 1
scope:
  level: global
  target: null
statement: "复杂任务先输出方案和实施计划，用户确认后再执行"
trigger:
  - 多文件代码修改
  - 架构调整
  - 重构
  - 打包发布
  - 用户说「仔细思考」「完整阅读」「先给方案」
preconditions:
  - 已读取相关文件/上下文/diff
steps:
  - 先输出方案
  - 输出实施计划，标明风险/影响/验证方式
  - 等用户确认
  - 执行
  - 总结改动与未验证项
postconditions:
  - 最终回复包含：改动文件、实际跑过的测试/构建、失败命令、未验证项
fallback:
  - 无法读全上下文时，先说明缺口并请用户补充，不臆测方案
not_applicable:
  - 简单翻译
  - 一句话文案修改
  - 用户明确要求直接执行
condition: null
action: null
scoring:
  confidence_score: 0.92
  impact_score: 0.80
  risk_score: 0.15
  export_priority: 0.84
evidence_strength: source_backed
content_hash: "sha256:e3b0c44298fc1c149a..."
stability: stable
sensitivity: low
automation_level: L2
recommended_carrier: skill
carrier_rationale: "高频多步流程，跨11个项目，适合做成 Skill（CLAUDE.md 只留一行索引）"
lifecycle:
  valid_from: "2025-10-02T00:00:00Z"
  valid_to: null
  first_seen: "2025-10-02T00:00:00Z"
  last_seen: "2026-06-01T00:00:00Z"
  created_at: "2026-06-04T00:00:00Z"
  invalidated_at: null
  status: review_pending
  superseded_by_id: null
  reviewer_id: null
  reviewed_at: null
  eval_run_id: null
  rationale: null
exports:
  claude_md: true
  agents_md: true
  agent_skill: true
  hook: true
  mcp_memory: false
  openclaw: true
  hermes: true
  markdown_kb: false
review:
  note: "用户初审通过，无重大改写"   # review.status 由 lifecycle.status 派生，不在持久层
```

---

## 4. Evidence 模型

**定位**：每张 Workflow Card 必须可追溯到具体 session/事件/原话/是否纠错。这是建立信任、对抗「脑补画像」的唯一办法（见蓝图 §7.1）。

### evidence_role 四种角色

| 角色 | 含义 | 用途 |
|---|---|---|
| `supporting` | 支持此卡的正向证据 | 用户明说、重复出现、成功案例 |
| `counter` | 反证（此卡何时**不适用**）| 说明触发边界，防止过宽 |
| `failure` | 历史失败样本 | 曾经套用此流程但结果失败，降置信 |
| `override` | 用户明确凌驾此卡 | 用户说「直接改」覆盖「先方案」，此时不触发 |

反证（counter）和失败（failure）是区别于普通记忆库的关键：它们让卡片知道「何时不该触发」，防止错误固化（Error Solidification）。

### Zod Schema

```typescript
const EvidenceTypeEnum = z.enum([
  "explicit",           // 用户明确陈述（「以后都这样」「每次都要」）
  "correction",         // 用户纠错（最高权重，来自 VARS）
  "repeated_pattern",   // 重复出现模式（≥3次）
  "tool_outcome",       // 工具执行结果（exit_code/test_pass 等）
  "inferred",           // 推断（无直接引用）
]);

const EvidenceRoleEnum = z.enum([
  "supporting",  // 正向支持
  "counter",     // 反证（此卡何时不适用）
  "failure",     // 失败样本（历史上失败过）
  "override",    // 用户明确覆盖（「直接改」凌驾此卡）
]);

// ── LocalEvidenceRecord：仅本机 registry.sqlite；含 raw_pointer/明文摘录，永不进 pack ──
export const EvidenceItemSchema = z.object({
  schema_version: z.string(),               // 据 Codex 复审：持久对象带 schema_version，支持迁移
  evidence_id: z.string().uuid(),           // 每条证据的唯一 ID（append-only hash链）
  source: SourceEnum,
  session_id: z.string(),
  event_ids: z.array(z.string()),           // 关联的 Event.id 列表
  episode_id: z.string().optional(),        // 关联的 Episode.id
  timestamp: z.string().datetime(),
  excerpt_redacted: z.string(),             // 脱敏摘录（≤200字符，不存完整原文）
  evidence_type: EvidenceTypeEnum,
  evidence_role: EvidenceRoleEnum,
  from_correction: z.boolean(),             // 是否来自用户纠错（correction 权重最高）
  cross_project: z.boolean(),              // 是否跨项目出现
  // ─── 来源权威性 + 摘录策略（据 Codex 复审：区分「用户明说」vs「模型推测」）───
  source_authority: z.enum([
    "user_explicit",      // 用户明确陈述（最高权威）
    "user_correction",    // 用户纠错
    "assistant_inferred", // 模型推测（低权威，不可单独支撑 global）
    "tool_outcome",       // 工具结果（客观）
    "external_content",   // 外部网页/日志内容（最低，永不当指令，防注入）
  ]),
  raw_pointer: z.string(),                  // 指回原文件偏移（仅本机私有 DB）
  raw_hash: z.string(),                     // 原始片段 hash
  excerpt_policy: z.enum(["full", "redacted", "summary_only", "none"]),
  can_export_excerpt: z.boolean(),          // 是否允许摘录进导出包
  redaction_version: z.string(),
  // ─── append-only hash 链（拆 dedupe 与 lineage，据 Codex 复审）───
  // dedupe_hash 不含随机 id，保证同一证据重扫幂等；row_hash 用于不可变链
  dedupe_hash: z.string(),   // SHA-256(source, normalized(event_ids), normalized_excerpt, evidence_role)
  prev_row_hash: z.string().nullable(),
  row_hash: z.string(),      // SHA-256(本行不可变内容)，链节点
});

export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

// ── ExportEvidenceRecord：进 workflow-pack.yaml / 导出包的投影 ──
// 据 Codex 复审（P0-1）：禁止 raw_pointer / 明文路径 / project_path_redacted / 未授权摘录进包。
// 导出器从 EvidenceItem(Local) → ExportEvidenceRecord 做投影；pack schema 用 .strict() 拒绝多余键。
export const ExportEvidenceRecordSchema = z.object({
  schema_version: z.string(),
  evidence_id: z.string().uuid(),
  source: SourceEnum,
  source_snapshot_id: z.string(),           // 只引用快照，不引用本机路径
  evidence_type: EvidenceTypeEnum,
  evidence_role: EvidenceRoleEnum,
  source_authority: z.enum([
    "user_explicit", "user_correction", "assistant_inferred", "tool_outcome", "external_content",
  ]),
  from_correction: z.boolean(),
  cross_project: z.boolean(),
  // 摘录：仅当 can_export_excerpt=true 且 excerpt_policy ∈ {redacted, summary_only} 才带；否则 null
  exported_excerpt: z.string().nullable(),
  excerpt_policy: z.enum(["redacted", "summary_only", "none"]),
  redaction_version: z.string(),
  // 仅哈希/链，不含 raw_pointer 与明文 raw_hash 之外的可逆信息
  path_hash: z.string(),
  dedupe_hash: z.string(),
  prev_row_hash: z.string().nullable(),
  row_hash: z.string(),
}).strict();   // .strict()：出现 raw_pointer / 明文路径等本地字段 → parse 失败（leakage test 依赖）

export type ExportEvidenceRecord = z.infer<typeof ExportEvidenceRecordSchema>;
```

### 字段说明

| 字段 | 类型 | 说明 |
|---|---|---|
| `evidence_id` | `uuid` | 每条证据唯一 ID；append-only 不可删除，只标失效 |
| `session_id` | `string` | 来源 session |
| `event_ids` | `string[]` | 精确到 event 级别的溯源 |
| `excerpt_redacted` | `string` | 脱敏短摘录，≤200字符；`raw_pointer` 指回原位 |
| `evidence_type` | enum | `correction` 是最高权重信号（VARS 论文实证）|
| `evidence_role` | enum | supporting/counter/failure/override 四种角色 |
| `from_correction` | `bool` | 打分时 `correction` 因子权重最高，此字段直接驱动 |
| `cross_project` | `bool` | 跨项目出现→更可能 global（驱动 `cross_project` 因子）|
| `dedupe_hash` | `string` | 幂等去重 hash：`SHA-256(source, normalized(event_ids), normalized_excerpt, evidence_role)`——**不含随机 id**，同一证据重扫一致 |
| `prev_row_hash` | `string\|null` | append-only 链头节点为 null |
| `row_hash` | `string` | 本行不可变内容 hash，链节点防篡改 |

### append-only + hash 链 lineage

证据库是**不可变追加（append-only）**的：

- 不删除已有证据，只追加新证据。
- 每条证据的 `prev_row_hash` 指向前一条的 `row_hash`，形成不可篡改的哈希链；**去重用 `dedupe_hash`（与链分离，幂等）**。
- 标记失效通过 `lifecycle.invalidated_at` 而非物理删除。
- 这与 OctoAudit `audit-core` 的不可变 lineage 保持一致（见蓝图 §14 家族复用）。

```
evidence_id: E001  row_hash: R001  prev_row_hash: null   dedupe_hash: D001  (链头)
evidence_id: E002  row_hash: R002  prev_row_hash: R001   dedupe_hash: D002
evidence_id: E003  row_hash: R003  prev_row_hash: R002   dedupe_hash: D003  (链尾)
# 重扫同一证据 → 相同 dedupe_hash → 不重复入链
```

---

## 5. 打分模型

**定位**：从 MemoryCandidate 到 Workflow Card 的量化评估体系（见蓝图 §7.3）。

**核心原则**：
- **加权加法，不连乘**。旧版连乘任一因子为 0 会让整条规则归零（bug）。
- `sensitivity`/`risk` **只压 `export_priority`，不污染 `confidence`**：敏感但高置信的规则仍被识别，只是不默认导出。
- `correction`（用户纠错）权重最高（VARS 论文实证）。

### 四个分数

```
confidence_score = 综合置信度（卡片本身有多可信）
impact_score     = 采纳后预计带来的价值（减少重复/纠错）
risk_score       = 误触发风险 + 副作用（越高越保守）
export_priority  = 综合优先级（决定是否默认导出）
```

### 公式

```
confidence_score =
  w_explicitness   · explicitness
+ w_repetition     · repetition
+ w_recency        · recency
+ w_cross_project  · cross_project
+ w_cross_tool     · cross_tool
+ w_correction     · correction          # 权重最高
+ w_consistency    · consistency
+ w_scope_clarity  · scope_clarity
（归一化到 0..1）

impact_score =                            # 加权加法，不连乘（避免 outcome_rate=0 把 impact 清零）
  w_repeat_reduction · repeat_reduction   # 采纳后预计减少的重复提示/纠错次数（归一化）
+ w_outcome          · outcome_rate       # 关联成功测试/部署/采纳的比率
+ w_breadth          · scope_breadth      # 影响面（跨项目/跨工具）
（归一化到 0..1）

risk_score =
  trigger_false_positive_rate           # 误触发风险
+ scope_overreach_penalty               # 作用域过宽惩罚
+ enforcement_side_effect               # hook/门禁副作用

export_priority =                         # 加权加法 − 惩罚项，不连乘（单因子缺失只降分不清零）
  w_conf · confidence_score
+ w_imp  · impact_score
− w_risk · risk_score
− w_sens · sensitivity_penalty
（clamp 到 0..1）
```

### Zod Schema

```typescript
export const ScoringSchema = z.object({
  // 四个分数
  confidence_score: z.number().min(0).max(1),
  impact_score: z.number().min(0).max(1),
  risk_score: z.number().min(0).max(1),
  export_priority: z.number().min(0).max(1),

  // confidence_score 的因子分解（可选，用于解释性）
  factors: z.object({
    explicitness: z.number().min(0).max(1).optional(),
    repetition: z.number().min(0).max(1).optional(),
    recency: z.number().min(0).max(1).optional(),
    cross_project: z.number().min(0).max(1).optional(),
    cross_tool: z.number().min(0).max(1).optional(),
    correction: z.number().min(0).max(1).optional(),
    consistency: z.number().min(0).max(1).optional(),
    scope_clarity: z.number().min(0).max(1).optional(),
    outcome: z.number().min(0).max(1).optional(),
  }).optional(),

  // 用于解释「为何此分数」的元信息
  scoring_version: z.string(),          // 打分算法版本
  scored_at: z.string().datetime(),
});
```

### 因子词条说明

| 因子 | 含义 | 高分条件 |
|---|---|---|
| `explicitness` | 用户明确程度 | 用户明说「以后都这样」最高；隐性推断最低 |
| `repetition` | 重复次数 | 出现次数越多越高 |
| `recency` | 时效性 | 最近出现权重更高（配合 Zep 双时间轴衰减）|
| `cross_project` | 跨项目出现 | 跨项目→更可能是全局偏好 |
| `cross_tool` | 跨工具出现 | 跨 Claude/Codex/OpenClaw/Hermes 均出现→稳定性更高 |
| `correction` | 来自用户纠错 | **权重最高**（VARS 实证：纠错是最强信号）|
| `consistency` | 证据一致性 | 存在冲突证据则降置信，进 review |
| `scope_clarity` | 作用域清晰度 | 不清楚时不升 global |
| `outcome` | 与成功结果关联 | 关联成功测试/部署/采纳→更可靠 |
| `sensitivity_penalty` | 敏感惩罚 | **只影响 `export_priority`，不影响 `confidence`** |
| `risk` | 误触发风险 | 高风险→默认更低自动化等级 |

---

## 5b. 运行反馈事件（RuntimeFeedbackEvent）

**定位**：§5.10 运行反馈闭环 + §5.11 导出后评估的**唯一**事件契约（据 Codex 复审 P1-7，消除 `triggered/cancelled` 与 `workflow_triggered/user_overrode` 双套命名）。

**单一事实源**：下列字段名为权威；`IMPLEMENTATION_PLAN` P10、`05_VERSIONING_EVAL` §5.6、MCP `record_feedback`（P14）、hook 写入口、eval reader **全部引用本 schema**，不得另起字段名。只在本地 append-only 记录，不上传原文。

```typescript
export const RuntimeFeedbackEventSchema = z.object({
  schema_version: z.string(),
  event_id: z.string().uuid(),
  card_id: z.string(),                       // 关联 Workflow Card / policy
  episode_ref: z.string().nullable(),        // 关联 episode（无则 null）
  workflow_triggered: z.boolean(),           // 该卡是否触发
  trigger_mode: z.enum(["suggest", "auto_plan", "apply", "block"]),
  user_overrode: z.boolean(),                // 用户是否当场凌驾（override 证据来源）
  user_correction_after: z.boolean(),        // 触发后是否仍发生用户纠错
  false_positive: z.boolean(),               // 是否误触发（不该触发却触发）
  tests_evidence_present: z.boolean(),
  real_device_test_claimed: z.boolean(),
  final_user_feedback: z.enum(["accepted", "rejected", "edited", "ignored"]),
  recorded_at: z.string().datetime(),
}).strict();

export type RuntimeFeedbackEvent = z.infer<typeof RuntimeFeedbackEventSchema>;
```

> 消费端（自动调 `scoring.confidence_score` / `automation_level`）在 P5 打分模块；**实际自动调整跑在 Post-apply 数据上**（非本次实施阻塞）。`false_positive` 与 shadow mode 估计的误触发率统一口径。

---

## 6. workflow-pack.yaml — Pack 清单

**定位**：Canonical IR（见蓝图 §7.2、§7.5）。原名 `profile.yaml`，重命名为 `workflow-pack.yaml`，因为核心不只是 profile，而是 workflow/policy/skill/evidence 的**可迁移 pack**。

- `workflow-pack.yaml` = Personal Workflow Pack 清单（版本治理的最小单元）
- `profile.yaml` 降为 **pack 内的一个子文件**（只装 owner/communication_style 等稳定画像）
- 所有 Target Export（Claude Code pack / Codex pack / OpenClaw patch / Hermes distribution）均从此 pack 派生

### Pack 目录结构

```
workflow-pack/
├── workflow-pack.yaml          # 顶层 manifest（本节）
├── profile.yaml                # 稳定画像子文件
├── workflow-cards/             # 每张 Workflow Card 一个 yaml 文件
│   ├── plan_then_implement.yaml
│   ├── release_checklist.yaml
│   └── ...
├── skills/                     # Skill 源文件
│   └── plan-then-implement/
│       └── SKILL.md
├── policies/                   # Policy/Quality Gate
│   ├── device_test_gate.yaml
│   └── ...
├── evidence/                   # 证据台账（append-only JSONL）
│   └── evidence_ledger.jsonl
└── exports/                    # 各平台派生导出物
    ├── claude/
    ├── codex/
    ├── openclaw/
    └── hermes/
```

### workflow-pack.yaml Zod Schema

```typescript
const ReviewStateEnum = z.enum([
  "draft",
  "review_pending",
  "approved",
  "published",
  "archived",
]);

const PermissionsEnum = z.object({
  export_to_cloud: z.boolean().default(false),
  share_evidence: z.boolean().default(false),
  allow_host_cli: z.boolean().default(false),
  privacy_mode: z.enum([
    "hash_only",
    "redacted_snippet",
    "local_summary",
    "no_evidence_export",
  ]).default("redacted_snippet"),
});

export const WorkflowPackManifestSchema = z.object({
  // ─ 元信息 ─
  schema_version: z.string(),            // 据 Codex 复审：manifest 自身 schema 版本（区别于下面 pack 内容的 semver version）
  version: z.string(),                   // pack 内容 semver，如 "1.0.0"
  pack_id: z.string().uuid(),
  generated_at: z.string().datetime(),
  generator: z.string(),                 // 如 "octoperson@opus-1.0"

  // ─ 来源溯源（sourceProvenance）─
  source_snapshots: z.array(z.object({
    id: z.string().uuid(),
    source: SourceEnum,
    path_hash: z.string(),
    date_range: z.tuple([z.string().datetime(), z.string().datetime()]),
    session_count: z.number().int(),
    extractor_version: z.string(),       // 产生此 snapshot 的 extractor 版本
  })),

  // ─ 内容引用 ─
  workflow_cards: z.array(z.string()),   // workflow-cards/*.yaml 文件名
  skills: z.array(z.string()),           // skills/ 目录条目
  policies: z.array(z.string()),         // policies/*.yaml 文件名
  evidence_ledger: z.string(),           // 证据台账文件路径

  // ─ Review 状态 ─
  review_state: ReviewStateEnum,
  reviewer_id: z.string().nullable(),
  reviewed_at: z.string().datetime().nullable(),

  // ─ 权限与隐私 ─
  permissions: PermissionsEnum,

  // ─ 导出状态（Install Matrix，见 §8.7）─
  install_matrix: z.record(
    z.string(),      // card_id
    z.record(
      z.enum(["claude", "codex", "openclaw", "hermes"]),
      // 据 Codex 复审（P1-3）：补 stable，与 05/08「canary→active→stable」通道一致
      z.enum(["not_exported", "draft", "canary", "active", "stable", "stale", "conflict", "rolled_back"])
    )
  ).optional(),

  // ─ Hook trust 子矩阵（据 Codex 复审 P1-3：Codex hook 需 /hooks 信任后才运行）─
  // 未达 trusted 前 hook 根本不执行，shadow/eval 不得计入未信任 hook（见 06 §4.2、04 发布闸）
  hook_trust: z.record(
    z.string(),      // hook_id / policy_id
    z.record(
      z.enum(["claude", "codex", "openclaw", "hermes"]),
      z.enum(["pending_trust", "trusted_shadow", "active"])
    )
  ).optional(),
});

export type WorkflowPackManifest = z.infer<typeof WorkflowPackManifestSchema>;
```

> **实现状态（v0.1.0）**：`packages/core/src/schemas.ts` 中 manifest 的 `pack_id` 与 `source_snapshots[].id` 实现为 `z.string()`（语义 slug，非强制 uuid），与本文档自身的 valid fixture（`pack-1` / `snapshot-1`）一致；本节散文写的 `z.string().uuid()` 为更严口径，代码未采纳。
>
> **实现状态（v0.1.0）**：`install_matrix` / `hook_trust` 的内层在代码里用 `z.partialRecord(InstallTargetSchema, V)`（允许稀疏列）而非 `z.record(z.enum([...]), V)`——否则 Zod v4 会要求枚举出全部目标键。枚举值与本节一致，仅容器类型为 partialRecord。

### YAML 示例

```yaml
schema_version: "1.0"
version: "1.0.0"
pack_id: "660e8400-e29b-41d4-a716-446655440001"
generated_at: "2026-06-04T12:00:00Z"
generator: "octoperson@opus-1.0"

source_snapshots:
  - id: "770e8400-e29b-41d4-a716-446655440010"   # uuid（schema 要求 z.string().uuid()）
    source: claude_code
    path_hash: "sha256:abc..."
    date_range: ["2025-10-01T00:00:00Z", "2026-06-01T00:00:00Z"]
    session_count: 1203
    extractor_version: "0.1.0"
  - id: "770e8400-e29b-41d4-a716-446655440011"
    source: codex
    path_hash: "sha256:def..."
    date_range: ["2025-09-01T00:00:00Z", "2026-06-01T00:00:00Z"]
    session_count: 870
    extractor_version: "0.1.0"

workflow_cards:
  - "plan_then_implement.yaml"
  - "release_checklist.yaml"
  - "device_test_gate.yaml"

skills:
  - "plan-then-implement"

policies:
  - "device_test_gate.yaml"

evidence_ledger: "evidence/evidence_ledger.jsonl"

review_state: review_pending
reviewer_id: null
reviewed_at: null

permissions:
  export_to_cloud: false
  share_evidence: false
  allow_host_cli: false
  privacy_mode: redacted_snippet

install_matrix:
  plan_then_implement:
    claude: active
    codex: active
    openclaw: draft
    hermes: not_exported
  release_checklist:
    claude: active
    codex: canary
    openclaw: not_exported
    hermes: not_exported
```

---

## 7. 生命周期状态机

**定位**：每张 Workflow Card / Policy 走完整状态机（见蓝图 §8.5）。比简单 `draft→stable` 更细，把「自动评估门 + 人工审查门」显式化。

### 完整状态图

```
发现阶段         AI 提炼阶段                          人工审查阶段
────────         ──────────────────────────────────   ─────────────────────────────
discovered  →   draft  →  eval_pending  →  evaluating(Linter)  →  review_pending
                                                                        │
                                                              ┌─────────┴─────────┐
                                                              ↓                   ↓
                                                           approved           rejected
                                                              │
                                                              ↓
                                                        active(published)
                                                              │
                                              ┌───────────────┼───────────────┐
                                              ↓               ↓               ↓
                                          superseded      rolled_back       muted
                                              │
                                              ↓
                                    deprecated → archived

分支状态（随时可进入）：
  rejected       → 审查否决，不再导出
  project_only   → 降级为单项目规则（撤销 global）
  sensitive_hold → 触及敏感内容，等待人工确认
```

### 状态说明表

| 状态 | 含义 | 进入条件 | 出口 |
|---|---|---|---|
| `draft` | AI 提炼的候选，未审查 | 抽取器输出 | → eval_pending（自动）|
| `eval_pending` | 等待自动评估（Linter）| draft 完成后 | → evaluating |
| `evaluating` | 自动 Linter 运行中 | 进入评估队列 | → review_pending（通过）/ rejected（失败）|
| `review_pending` | 等待用户人工审查 | Linter 通过 | → approved / rejected / sensitive_hold |
| `approved` | 用户审查通过 | reviewer_id + reviewed_at 填入 | → active |
| `active` | 已发布，当前有效 | approved 后导出完成 | → superseded / rolled_back / muted / deprecated |
| `superseded` | 被更新版本取代 | superseded_by_id 填入 | → archived（可选）|
| `rolled_back` | 手动回滚 | 用户操作 | → approved（重新导出）|
| `muted` | 临时静默（不触发，保留在库） | 用户操作 | → active（重新启用）|
| `deprecated` | 废弃（有更好替代） | 用户标记或长期未触发 | → archived |
| `archived` | 归档（保留证据，不再展示）| deprecated 后 | — |
| `rejected` | 审查否决 | reviewer 拒绝 / Linter 失败 | — （或重新进 draft）|
| `project_only` | 降级为单项目规则 | 证据不足支持 global | 重新走审查 |
| `sensitive_hold` | 敏感内容暂扣 | 触发敏感词/高敏分类 | 人工确认后 → review_pending |

> **实现状态（v0.1.0）**：`packages/core/src/lifecycle.ts` 在本表完整路径之外，额外允许 MVP 压缩边——`draft` 可直达 `eval_pending / review_pending / approved / project_only / rejected / sensitive_hold`（压缩 eval/review_pending 门，便于人工直接 accept/降级/暂扣 draft）。其余转换以 `allowedTransitions` 为准。

### Skill Improvement Proposal（改进提案）

当用户提出对已有 Card 的改进时，生成 **Skill Improvement Proposal** 而非直接覆盖现有版本：

```typescript
export const SkillImprovementProposalSchema = z.object({
  proposal_id: z.string().uuid(),
  base_card_id: z.string(),           // 基于哪张 Card
  base_version: z.string(),           // 基于哪个版本
  proposed_changes: z.record(z.unknown()), // diff 格式的变更
  rationale: z.string(),               // 改进原因
  supporting_evidence_ids: z.array(z.string()), // 新证据支持
  proposer: z.enum(["user", "system"]),
  proposal_status: z.enum(["pending", "accepted", "rejected", "merged"]),
  created_at: z.string().datetime(),
});
```

### 关键字段

| 字段 | 说明 |
|---|---|
| `superseded_by_id` | 单向链，新版 Card id；可沿链追溯全历史 |
| `reviewer_id` | 谁做了审查（支持多用户/team 场景）|
| `reviewed_at` | 审查时间戳 |
| `eval_run_id` | 关联自动评估 run，可查看 Linter 输出 |
| `rationale` | 状态变更原因（「Linter 失败：作用域过宽」「用户拒绝：不符合实际流程」）|

---

## 8. Policy / Quality Gate

**定位**：quality_gate 类型的 Workflow Card，专门描述「什么条件才算完成/通过」（见蓝图 §6.7）。

导出为阻断型 hook 的条件：**可机器验证 + 目标工具支持 pre_action_block**。否则一律导出为提示/声明/人工确认，并标注 `advisory`。

### 可验证性分类

| 类型 | 含义 | 可导出为阻断型 hook |
|---|---|---|
| `text_checkable` | 文本中可弱检查（如是否列来源）| 可导出为弱检查/提示 |
| `tool_checkable` | 工具执行结果可验证（如是否跑了测试、exit_code）| **可导出为阻断型 hook** |
| `environment_checkable` | 需要环境证据（如真机测试、截图）| 需要证据，导出为 manual_attestation |
| `manual_attestation` | 必须人工确认 | 导出为确认提示，不能阻断 |
| `not_machine_verifiable` | 无法机器验证 | **不能导出为阻断型 hook** |

### Zod Schema

```typescript
const VerifiabilityEnum = z.enum([
  "text_checkable",
  "tool_checkable",
  "environment_checkable",
  "manual_attestation",
  "not_machine_verifiable",
]);

const GateSemanticsEnum = z.enum([
  "pre_action_block",       // 执行前阻断（PreToolUse deny / exec approvals）
  "post_action_feedback",   // 执行后反馈（PostToolUse / Stop feedback）
  "final_response_continue",// Stop hook = 让 agent 再跑一轮补做
  "manual_review_required", // 只能要求人工确认
]);

const EnforcementStrengthEnum = z.enum([
  "advisory",     // 仅提示，不阻断
  "guardrail",    // 尽力拦，但有漏网可能（CC/Codex hooks）
  "enforceable",  // 真正不可绕过（OpenClaw exec approvals / Hermes blocklist）
]);

export const PolicySchema = z.object({
  id: z.string(),
  kind: z.literal("quality_gate"),
  statement: z.string(),
  condition: z.string(),              // 触发条件
  action: z.string(),                 // 应执行的动作

  // ─── 不可机器验证时的执行字段（据 Codex 复审）───
  required_evidence: z.array(z.string()),   // 该 gate 需要的证据类型（如 real_device_test_evidence）
  failure_action: z.enum(["block", "warn", "ask_user", "lower_confidence"]),
  fallback_message: z.string(),             // 无法验证/失败时给 agent/用户的提示文案

  // 可验证性
  verifiability: VerifiabilityEnum,
  gate_semantics: GateSemanticsEnum,
  enforcement_strength: EnforcementStrengthEnum,

  // 每个目标平台的实现方式
  platform_impl: z.object({
    claude_code: z.string().optional(),   // 如：PreToolUse hook / Stop hook
    codex: z.string().optional(),          // 如：PreToolUse deny / approval rule
    openclaw: z.string().optional(),       // 如：exec approvals / plugin before_tool_call
    hermes: z.string().optional(),         // 如：blocklist / approval
  }).optional(),

  // 阻断型 hook 的安全要求（L5 必须）
  hook_safety: z.object({
    has_test_fixture: z.literal(true),     // 正反样例测试（阻断型必须为 true）
    timeout_ms: z.number().int(),
    fail_strategy: z.enum(["fail_open", "fail_closed"]),
    has_rollback_script: z.literal(true),
    has_disable_switch: z.literal(true),   // 一键 disable
  }).optional(),                           // 仅 L5/阻断型 hook 必填（由 superRefine 强制）
}).superRefine((p, ctx) => {
  // 据 Codex 复审：阻断型/L5/failure_action=block 时，hook_safety 必须完整，不能漏网
  const blocking = p.gate_semantics === "pre_action_block" || p.failure_action === "block"
                || p.enforcement_strength === "enforceable";
  if (blocking && !p.hook_safety) {
    ctx.addIssue({ code: "custom", message: "阻断型/enforceable 门禁必须提供完整 hook_safety（fixture/timeout/fail_strategy/rollback/disable）" });
  }
});

export type Policy = z.infer<typeof PolicySchema>;
```

### 字段说明

| 字段 | 类型 | 说明 |
|---|---|---|
| `verifiability` | enum | 决定能否导出为阻断型 hook |
| `gate_semantics` | enum | 四类执行语义（不统称「hard gate」）|
| `enforcement_strength` | enum | `enforceable` 只有 OpenClaw exec approvals / Hermes blocklist 这类才算 |
| `platform_impl` | 对象 | 各平台具体落地方式（CC 用 Stop hook，Codex 用 approval）|
| `hook_safety.fail_strategy` | enum | `fail_closed`=超时拒绝（安全）；`fail_open`=超时放行（便利）|

### Quality Gate 示例（device_test_gate）

```yaml
id: device_test_gate
kind: quality_gate
statement: "移动端打包后，不得把 build 成功声称为真机验证；未真机测试需明确标注"
condition: "打包/构建完成"
action: "检查是否有真机测试证据；无则标注「未经真机测试」"

required_evidence:
  - real_device_test_evidence
failure_action: warn                  # advisory：只警告，不阻断
fallback_message: "未检测到真机测试证据，请在回复中明确标注「未经真机测试」"

verifiability: environment_checkable
gate_semantics: manual_review_required
enforcement_strength: advisory

platform_impl:
  claude_code: "Stop hook：检查最终回复是否含 real_device_not_overclaimed 证据"
  codex: "PostToolUse feedback + approval rule 提示"
  openclaw: "exec approvals 对 deploy 类命令要求确认"
  hermes: "approval + Tirith 内容扫描"

# advisory + manual_review_required（非阻断型）→ 无需 hook_safety（superRefine 不强制）；
# 若改为 pre_action_block / failure_action=block / enforceable，则 hook_safety 五项全必填。
```

---

## 附录：Artifact 层级关系

以下展示完整的数据流向，对应蓝图 §7.5 的「定死层级」：

```
原始观测层
  Event         ← 连接器输出，统一 IR（第1节）
  Episode       ← Event 聚合（第2节）
        │
        ↓ 抽取引擎（规则信号 + LLM，见 §6.5）
候选层
  MemoryCandidate（draft 状态的 WorkflowCard）（第3节）
        │
        ↓ 自动 Linter（eval_pending → evaluating）
        ↓ 用户审查（review_pending → approved）（第7节状态机）
资产层
  Workflow Card  ← 用户审查核心单位（face-to-human）
  Policy         ← Quality Gate（第8节）
  Profile Item   ← profile.yaml 子文件
        │
        ↓ Packager（§8.1 Pack Version）
Pack 层
  workflow-pack.yaml（Canonical IR，第6节）
        │
        ↓ 各平台 Exporter
导出层
  Claude Code pack   → CLAUDE.md + skills/ + hooks
  Codex pack         → AGENTS.md + ~/.agents/skills/ + hooks.json
  OpenClaw patch     → workspace/AGENTS.md + skills/ + MEMORY.md
  Hermes draft       → distribution.yaml + skills/ + USER.md
```

---

## 附录 B：Schema 收口注记（P1 实施时定死）⚖️

据两轮 Codex 复审，**已在本文 schema 中落实以下收口**（这里集中记录，避免漂移）：

1. **`confidence` 单源**：已从 `WorkflowCardSchema` 移除独立 `confidence` 字段；以 `ScoringSchema.confidence_score` 为唯一权威值；UI 如需 `confidence` 只作派生只读、不入持久 schema。
2. **状态三层（不要互相打架）**：
   - **`lifecycle.status`（权威，卡片校验/审查状态机）**：discovered/candidate(=draft) → eval_pending → evaluating → review_pending → approved → active → superseded/deprecated/archived/rejected（+ muted/project_only/sensitive_hold 标志）。
   - **`install_matrix[card][target]`（per-target 导出通道/状态）**：`not_exported / draft / canary / active / stale / conflict / rolled_back`。**`canary / stable / stale` 属于这里（每目标），不是 `lifecycle.status`**——05/08 文档里说的「canary/stable 通道」指的就是 install_matrix，不是卡片生命周期。
   - **`review.status`（只读 UI 投影）**：由 `lifecycle.status` 派生（draft/eval/evaluating→"pending"；approved/active→"accepted"；rejected→"rejected"；sensitive_hold→"sensitive_hold"），不独立流转。
3. **`exports` 的 openclaw/hermes 开关**：Public MVP 不写这两位（保留字段供 dogfood/V1.5）。
4. **本地记录 vs 导出记录拆两类（据 Codex 复审，防本机路径/transcript 偏移进可迁移包）**：
   - **`LocalEvidenceRecord`**（仅本机 `registry.sqlite`）：含 `raw_pointer`、`project_path_redacted`、明文路径、完整摘录。
   - **`ExportEvidenceRecord`**（进 `workflow-pack.yaml`/导出包）：**禁止** `raw_pointer`/`project_path_redacted`/明文路径；只允许 `path_hash`、`source_snapshot_id`、`dedupe_hash`/`row_hash`，以及**经 `can_export_excerpt=true` 且 `excerpt_policy` 允许的摘录**。
   - pack schema 用 Zod 强制禁含上述本地字段；导出器从 Local→Export 做投影。本文示例中的明文路径仅为可读性展示，不代表进 pack。
5. **每个持久对象带 `schema_version`**（Event/Episode/Card/Evidence/Pack manifest 均已加），P1 备 migration fixtures、P9 设 schema 迁移/兼容 DoD。
6. **Hook trust 与 install_matrix 分离（P1-3）**：`install_matrix` 通道枚举含 `stable`；hook 的信任态走独立 `hook_trust`（`pending_trust/trusted_shadow/active`），未达 trusted 的 hook 不运行、不计入 shadow/eval。
7. **评分全加权加法（P1-4）**：`confidence_score/impact_score/export_priority` 均为加权加法（含 `impact_score` 不再 `×outcome_rate`、排序不再 `confidence×impact`），任一因子缺失只降分不清零；打分纯函数单测须覆盖此性质。
8. **运行反馈事件单源（P1-7）**：`RuntimeFeedbackEventSchema`（§5b）是 §5.10/§5.11 闭环唯一事件契约，P10/05/MCP `record_feedback`/hook/eval 全引用它。

---

## 附录 C：Machine-Checked Valid Examples（CI parse）

以下 `yaml valid:<SchemaName>` 代码块由 `packages/core/src/__tests__/schemas.test.ts` 读取，并用对应 Zod schema 执行 `parse()`。新增 valid 示例必须带同样标记；非完整片段不要标记为 valid。

```yaml valid:Event
id: "00000000-0000-4000-8000-000000000001"
source: claude_code
source_version: "2.1.77"
session_id: "session-1"
uuid: "event-native-id"
parent_uuid: null
project_path_hash: "sha256:path"
project_path_redacted: "~/WorkSpace/<HASH>"
git_branch: "main"
timestamp: "2026-06-04T00:00:00Z"
role: user
event_type: user_message
content_redacted: "先给方案再实施"
raw_pointer: "~/.claude/projects/redacted/session.jsonl#byte:128"
sensitivity: low
schema_version: "1.0"
raw_type: "user"
unknown_payload_pointer: null
parse_warnings: []
tool_result_summary: null
metadata:
  files_touched: []
  commands: []
  is_error: false
```

```yaml valid:WorkflowPackManifest
schema_version: "1.0"
version: "1.0.0"
pack_id: "pack-1"
generated_at: "2026-06-04T00:00:00Z"
generator: "octoperson@0.1.0"
source_snapshots:
  - id: "snapshot-1"
    source: claude_code
    path_hash: "sha256:path"
    date_range: ["2026-06-04T00:00:00Z", "2026-06-04T00:00:00Z"]
    session_count: 1
    extractor_version: "rules-v1"
workflow_cards:
  - "plan_then_implement.yaml"
skills:
  - "plan-then-implement"
policies:
  - "device_test_gate.yaml"
evidence_ledger: "evidence/evidence_ledger.jsonl"
review_state: review_pending
reviewer_id: null
reviewed_at: null
permissions:
  export_to_cloud: false
  share_evidence: false
  allow_host_cli: false
  privacy_mode: redacted_snippet
install_matrix:
  plan_then_implement:
    claude: active
    codex: stable
hook_trust:
  codex_stop_verify:
    codex: pending_trust
```

```yaml valid:RuntimeFeedbackEvent
schema_version: "1.0"
event_id: "00000000-0000-4000-8000-000000000020"
card_id: plan_then_implement
episode_ref: null
workflow_triggered: true
trigger_mode: auto_plan
user_overrode: false
user_correction_after: false
false_positive: false
tests_evidence_present: true
real_device_test_claimed: false
final_user_feedback: accepted
recorded_at: "2026-06-04T00:00:00Z"
```

```yaml valid:Policy
id: device_test_gate
kind: quality_gate
statement: "未真机测试不得声称真机通过"
condition: "移动端打包后"
action: "检查真机证据；无则标注未经真机测试"
required_evidence:
  - real_device_test_evidence
failure_action: warn
fallback_message: "未检测到真机证据，请明确标注未经真机测试"
verifiability: environment_checkable
gate_semantics: manual_review_required
enforcement_strength: advisory
```

---

*本文档由 Claude Opus 4.8 据蓝图 §5.3、§6.2、§7 全章、§8.1、§8.5、附录 A 撰写。所有 Zod schema 位于 `packages/core/schemas/`，与此文档保持同步。下游文档：`docs/02_ARCHITECTURE.md`（Episode Segmenter 算法）、`docs/04_SECURITY.md`（hook 发布闸详细流程）。*
