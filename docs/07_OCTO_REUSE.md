# 07 Octo 家族资产复用规划（Octo Reuse）

> **适用版本**：OctoPerson · opus-1.0  
> **技术栈**：Node/TypeScript  
> **来源项目**：OctoAudit（Node）/ UPersona（TS/Cloudflare）/ OctoDesk（Electron）  
> **核验日期**：2026-06（见蓝图 §14 / §14.13）

---

## 1. 复用总判断

（见蓝图 §14 / §0.3 结论 7）

**OctoPerson 作为 Octo 家族一等成员，直接复用三个既有项目的生产级资产。**

读完 OctoAudit / UPersona / OctoDesk 三个项目后发现：Octo 家族**已经有一整套生产级、与 OctoPerson 几乎同构的基础设施**：

- **OctoAudit**：统一的 `assistant-pack` 格式、`audit-core` DI 范式（78 单测）、`ReportReadiness / exportGate / ValidationIssue` 三道门禁、`propose → diff → apply` 审查流、TraceSink 审计体系。
- **UPersona**：完整的卡片生命周期状态机、`evidence_strength / stability_layer / content_hash` 数据模型、append-only hash 链审计、CI Linter 门禁、Skill Improvement Proposal 机制。
- **OctoDesk**：`QuickCapture` 「先存原文异步派生」理念、真实 SKILL.md / CLAUDE.md（558 行）/ AGENTS.md（95 行）模板、`quality-gate` 分档（quick / standard / strict / full）、`exportGate L0–L3`。

**这层复用把 MVP 显著提速**：pack 格式、core DI 骨架、gate/linter/审计机制、propose→apply 审查流、SKILL/CLAUDE 模板**都已有现成实现可移植**，无需从零造。

**总原则**：

- **机制层**（pack loader / gate / linter / hash 链 / propose-apply / DI core / 审计约定）可复用度高且技术栈兼容，**直接复用**。
- **数据 schema 与领域逻辑**与原项目的业务域（能源审计 / persona 内容生成 / 桌面问答）不同，**需为 OctoPerson 重写**。
- **Electron IPC / 移动端 / License 强制细节**：域不同，**不复用**。

---

## 2. 可复用性审计表

（见蓝图 §14.13，逐项判定）

> ⚠️ 复用前必须核实：OctoPerson 走 Node/TS，与 OctoAudit（Node）兼容，与 UPersona（TS/Cloudflare）思路兼容；OctoDesk（Electron）取范式不取运行时。

| 资产 | 来源 | 许可/归属 | 核心依赖 | 可直接复用 | 需改造 | 风险/备注 |
|---|---|---|---|---|---|---|
| **assistant-pack 格式** + DI loader（manifest + agents + workflows + templates + knowledge + validators；`list/get/enable/disable/importLocal/remove`；三来源 builtin/local/remote） | OctoAudit | 自有 | Node | 大部分（格式 + loader 逻辑直接复用） | manifest 扩展 `provenance`（来自哪些 session/证据）+ `reviewState`（已审/待审） | ✅ 技术栈完全兼容 |
| **`audit-core` DI 范式**（deps 注入、in-memory SQLite、78 单测全用 stub 跑；注入 `db / config / logger / modelProvider / packResolver / traceSink / clock / uuid / historyReader`） | OctoAudit | 自有 | better-sqlite3 | 范式+接口直接复用 | 抽成 `octoperson-core` 包，换领域（去能源审计业务逻辑），去 Electron 耦合 | 需拆包；去 Electron 主进程 IPC；否则 ✅ |
| **`ReportReadinessResult` 三道门禁** + `ValidationIssue`（ready / missingTypes / blockingMessages / suggestions） | OctoAudit | 自有 | Node | 思路 + 部分代码直接复用 | 适配到 OctoPerson 导出就绪语义（卡片缺证据 → 阻断；低置信 → 降级草稿） | ✅ |
| **`proposePatch → preview+diff+validation → 确认 → applyPatch`** 审查流（三栏对比 UI；`never-auto-applied` 代码层强制） | OctoAudit | 自有 | Node | 思路直接复用；Node 逻辑可移植 | review UI 重写（OctoPerson 走 Ink TUI / 本地 web，非 Electron 渲染进程） | ✅ review-first 现成形态 |
| **TraceSink + `audit_activity`**（提炼/审查/导出/回滚活动日志） | OctoAudit | 自有 | Node | 直接复用事件格式 | 事件名重命名为 OctoPerson 领域（`workflow_card.accepted` / `export.applied` 等） | ✅ |
| **`AuditTypeProfile`**（可创建/版本化/导入的领域 profile + 版本快照 rollback） | OctoAudit | 自有 | Node | 建模为「工作方式领域」可扩展资源 | 领域逻辑替换 | ✅ |
| **Word → 模板导入 pipeline**（`headingHeuristics + aiSectionSplitter + 9 项 manifestValidator + ZIP-slip/.docm 安全`） | OctoAudit | 自有 | Node | 改造为「从已有 CLAUDE.md/AGENTS.md 反向导入」（cold-start 路径） | 输入格式从 .docx 改为 Markdown，解析逻辑重写 | ✅ 安全校验逻辑直接复用 |
| **`skill_pack` 生命周期状态机**（`draft → eval_pending → evaluating → review_pending → approved → published → superseded / rolled_back / rejected / muted / deprecated / archived`；`superseded_by_id`、`reviewer_id + reviewed_at`、`eval_run_id`） | UPersona | 自有 | Drizzle/D1（Cloudflare） | **思路直接复用**（状态机结构） | schema 重写为 OctoPerson 本地 SQLite；去 Cloudflare D1/Workers 绑定 | 存储层不照搬；状态转换逻辑可移植 |
| **Knowledge Item 数据模型**（`evidence_strength: source_backed/inferred/weak`、`stability_layer: stable/semi_stable/volatile`、`content_hash: SHA-256`、双时间轴、`supersedes`、`never-auto-applied`） | UPersona | 自有 | TS | 字段语义直接采纳（已并入 §7.1 MemoryCandidate） | 表结构重写为本项目 schema | ✅ 字段映射已明确 |
| **append-only `audit_logs` + SHA-256 hash 链 + 每日锚点**（防篡改证据 lineage；长留存） | UPersona + OctoDesk | 自有 | — | 机制直接复用（不依赖特定 DB） | 事件名格式对齐（`<resource>.<past_tense>[.modifier]`） | ✅ |
| **CI Linter（事件名/不可变性/scope/eval-threshold + 硬阻断）**（「无证据的卡不能发布」「越权的卡不能激活」「占位符未填不能 final」） | UPersona | 自有 | TS | 规则语义直接复用 | lint 规则重写为 OctoPerson 场景（workflow card 校验 / 导出前 scope 检查） | ✅ |
| **Skill Improvement Proposal**（`base_version + proposed + rationale + supporting_feedback`）+ storage-lifecycle（`stale / recompile_recommended`） | UPersona | 自有 | TS | 建模为「卡片改进提案」+ 「卡片存活/淘汰策略」 | 领域适配 | ✅ |
| **QuickCapture 「先存原文异步派生」**（`saveRaw` 强制 true；provenance: `generatedByAI / model / promptVersion / inputHash`；摄取规则结构化非自由 prompt，防注入） | OctoDesk | 自有 | Node | 摄取理念直接复用（已并入 §6.1 架构第二原则） | 输入从「问答卡片」改为「transcript event」 | ✅ |
| **真实 SKILL.md / CLAUDE.md（558 行）/ AGENTS.md（95 行）模板**（含冻结区域/明确不做/Key Design Decisions/审计体系段；CLAUDE 速查版引用不重复） | OctoDesk | 自有 | 无（纯文本） | **范式直接复用**，文案替换 | 去业务规则（能源/碳核查/OctoDesk 专有命令）；补充 OctoPerson 工作流段 | 不能照搬业务内容，机制结构可直接用 |
| **`quality-gate` 分档**（quick / standard / strict / full）+ `check:secrets` | OctoDesk | 自有 | Node | 分档策略直接复用（映射到 OctoPerson L0–L3 导出门禁） | 检查项替换为 OctoPerson 场景 | ✅ |
| **`exportGate L0–L3`**（L0 本地保存 / L1 MCP 导出 / L2 写回 CLAUDE/AGENTS / L3 分享/发布） | OctoDesk | 自有 | Node | 分级逻辑直接复用 | L2 扩展：加 hook 就绪检查；L3 加审批+QC+hash 链 | ✅ |
| **Electron 主进程 IPC** | OctoDesk | 自有 | Electron | ❌ 不复用 | — | 域不同；OctoPerson 走 CLI + TUI/本地 web |
| **移动端三端** | OctoDesk | 自有 | React Native / Capacitor | ❌ 不复用 | — | MVP 无移动端 |
| **各项目 License 强制细节**（能源审计国标、persona 内容生成合规） | 各项目 | 自有（业务域） | — | ❌ 不复用 | — | 业务规则不迁移 |

---

## 3. 逐项提取计划

### 3.1 OctoAudit 提取计划

（见蓝图 §14.2 / §14.3 / §14.6 / §14.7）

#### 3.1.1 assistant-pack 格式 + DI loader

**提取内容**：

- pack 格式结构（`manifest.yaml + agents/ + workflows/ + templates/ + knowledge/ + validators/rules.json`）
- DI loader（`AuditPackResolver`：`list / get / enable / disable / importLocal / remove`；三来源：builtin / local / remote；按 `manifest.version` `syncToRuntime` 到 userData；core 只读 runtime）

**OctoPerson 映射**：

| OctoAudit pack 字段 | OctoPerson 映射 |
|---|---|
| `agents/` | 提炼/校验 agent |
| `workflows/` | 提炼/导出流水线（`steps[].dependsOn / requiresConfirm / riskLevel`） |
| `templates/` | CLAUDE.md / AGENTS.md / SKILL.md 输出模板（带 `sections[].dataRequirements`） |
| `knowledge/` | 偏好/门禁知识库 |
| `validators/rules.json` | 导出 Linter 规则（completeness / format / logic） |

**扩展字段**（新增，不破坏原格式）：

```yaml
provenance:           # 新增：这条来自哪些 session/证据（session_id[]/evidence_id[]）
  session_ids: []
  evidence_ids: []
reviewState:          # 新增：已审/待审
  status: pending | accepted | edited | rejected | sensitive_hold
  reviewed_at: string | null
  reviewer: string | null
```

**执行步骤**：

1. 从 OctoAudit 复制 pack schema 定义（`manifest.schema.ts` / Zod schema）。
2. 扩展 `provenance + reviewState` 字段。
3. 复制 loader 实现，去 Electron 进程绑定，改为纯 Node 模块。
4. 替换 `builtin/` 内置 pack 内容为 OctoPerson 场景（workflow-compiler / policy-exporter 等）。

#### 3.1.2 audit-core DI 范式 → octoperson-core

**提取内容**：DI 容器构建方式、in-memory SQLite 测试模式、接口注入清单（`db / config / logger / modelProvider / packResolver / traceSink / clock / uuid / historyReader`）、78 单测框架。

**octoperson-core 骨架**（仿 audit-core，见蓝图 §14.3 / 附录 F）：

```
packages/core/
  schemas/     event · episode · candidate · workflow-card · evidence · pack · policy (Zod)
  extract/     rule-signals · llm-extractors · episode-segmenter
  consolidate/ dedupe · conflict · scoring · scope
  strategy/    usage-shape · carrier-router
  budget/      context-budget
  lifecycle/   state-machine · install-matrix
  versioning/  snapshot · packager · rollback
  eval/        replay · metrics
  di/          container · interfaces（db/config/logger/modelProvider/...）
```

**执行步骤**：

1. 在 `packages/core/` 创建 DI 容器（仿 `audit-core` 接口，但零业务逻辑依赖）。
2. 用 in-memory SQLite（better-sqlite3）跑所有 unit test（无需 Electron / 无 IO 副作用）。
3. 实现 `HistoryReader` 接口（由各 connector 实现，core 不依赖具体平台）。
4. 先跑通 stub 版本（全 mock 依赖）再接真实 connector。

#### 3.1.3 ReportReadiness / exportGate / ValidationIssue → 导出就绪门禁

**提取内容**：三道门禁逻辑（`ready / missingTypes / blockingMessages / suggestions`）、`ValidationIssue` 结构体、门禁在流程中的卡点位置。

**OctoPerson 导出门禁分级**（映射 OctoDesk exportGate L0–L3，见蓝图 §14.6）：

| 级别 | 触发时机 | 检查内容 | 来自 |
|---|---|---|---|
| **L0 本地保存** | 任何写入前 | schema 合法性 / 文件大小 / 格式 | OctoDesk exportGate L0 |
| **L1 MCP / 只读导出** | MCP resource 暴露前 | policy 合规性 / sensitivity 检查 | OctoDesk exportGate L1 |
| **L2 写回 CLAUDE/AGENTS** | apply 前 | hook 就绪检查 / marker conflict 检测 / 卡片置信度 ≥ 阈值 / 无阻断 ValidationIssue | OctoAudit ReportReadiness + OctoDesk L2 |
| **L3 分享/发布** | pack 分享前 | 审批 + QC（无 PII/secret）+ hash 链完整性 + 已审状态 | OctoDesk exportGate L3 + UPersona hash 链 |

**CI Linter 硬阻断规则**（UPersona 范式，直接复用）：

- 无证据的卡 → `blocked: insufficient_evidence` → 不能发布
- 越权的卡（单项目证据但 scope=global）→ `blocked: scope_violation` → 不能激活
- 占位符未填 → `blocked: incomplete_template` → 不能 final
- 证据 lineage 被改 → `blocked: immutability_violated` → 审计告警

#### 3.1.4 propose → diff → apply 审查流

**提取内容**：`proposePatch` 数据结构（`baseState + proposedChanges + diff + validationResult`）、三栏对比展示逻辑、`applyPatch` 回滚契约、`never-auto-applied` 约束。

**OctoPerson 适配**：

```typescript
interface WorkflowCardProposal {
  baseVersionId: string | null;      // null = 全新卡
  proposedCard: WorkflowCard;
  diff: CardDiff;                    // 文本 diff + 行为 diff（§8.3 六维度）
  validationResult: ValidationIssue[];
  rationale: string;                 // AI 生成理由（供审查）
  supportingEvidenceIds: string[];   // 证据引用
}
// never-auto-applied：AI 提炼/修订统一走 propose → 确认 → apply，AI 永不静默落库
```

**review UI 重写**：OctoAudit 用 Electron 三栏 UI；OctoPerson 改为 Ink TUI（终端）或本地 web（React），保留三栏对比逻辑。

---

### 3.2 UPersona 提取计划

（见蓝图 §14.4 / §14.5 / §8.5）

#### 3.2.1 卡片生命周期状态机

（见蓝图 §8.5）

**直接复用**的状态枚举和转换规则：

```
discovered
  → candidate(draft)
  → eval_pending
  → evaluating（Linter 自动校验）
  → review_pending
  → approved
  → active(published)
  → [canary → stable 灰度]
  → superseded / rolled_back / muted / deprecated / archived

分支：
  rejected（审查否决）
  project_only（降级到项目作用域）
  sensitive_hold（高敏内容挂起）
  stale（长期未触发，建议重新编译）
```

**关键字段**（从 UPersona `skill_pack_versions` 复用）：

```yaml
superseded_by_id: string | null      # 单向链，可追溯
reviewer_id: string | null
reviewed_at: datetime | null
eval_run_id: string | null           # 关联自动评估运行
base_version_id: string | null       # 改进提案基准版本
rationale: string                    # 改进理由
supporting_evidence_ids: string[]    # 支持证据
```

**storage-lifecycle 策略**（复用 UPersona 存活/淘汰策略）：

- 长期未触发的卡标 `stale → recompile_recommended`
- 证据 lineage 保留期比卡片本体更长（删卡不删证据）

#### 3.2.2 evidence + 反证模型

**直接采纳**的 Knowledge Item 字段（已并入蓝图 §7.1 MemoryCandidate）：

```yaml
evidence_strength: source_backed | inferred | weak
  # source_backed：有直接 session 证据
  # inferred：从模式推断
  # weak：仅弱信号（弱证据默认不导出）

stability_layer: stable | semi_stable | volatile
  # ≈ OctoPerson stability: stable | evolving | transient

content_hash: string  # SHA-256(source + text)，幂等去重，防同一模式反复提炼

# 反证模型（evidence_role 扩展）
evidence_role:
  supporting    # 支持此卡
  counter       # 反证（何时不适用）
  failure       # 失败样本（历史上失败过的情况）
  override      # 用户明确说「直接改」凌驾此卡
```

**执行步骤**：

1. 在 `packages/core/schemas/` 中定义 `EvidenceItem` Zod schema，直接采纳上述字段。
2. 补充 `evidence_role: 'counter' | 'failure' | 'override'` 类型（反证模型）。
3. 在 Linter 中加规则：`evidence_strength === 'weak'` 的卡默认 `status: sensitive_hold`，不自动进导出。

#### 3.2.3 append-only hash 链审计

**直接复用**的审计约定（三项目一致，见蓝图 §14.9）：

```typescript
interface AuditEnvelope {
  eventId: string;                              // UUID
  eventName: string;                           // <resource>.<past_tense>[.modifier]
  resourceId: string;
  resourceType: string;
  actorId: string;
  timestamp: Date;
  payload: Record<string, unknown>;
  prevHash: string;                            // 前一条的 row_hash（链式）
  rowHash: string;                             // SHA-256(eventId + eventName + ... + prevHash)
  dailyAnchorId?: string;                      // 每日锚点（长留存）
}
```

**OctoPerson 事件名规范**（仿家族约定）：

```
workflow_card.created
workflow_card.accepted        # 用户审查通过
workflow_card.edited          # 用户修改后通过
workflow_card.rejected
workflow_card.exported        # 导出到某平台
workflow_card.rolled_back
export_pack.applied           # apply 写入
export_pack.reverted          # rollback
evidence.ingested             # 原始证据入库
scan.started / scan.completed
distill.started / distill.completed
```

**CI Linter 守门**（直接复用 UPersona 的 CI 规则）：

- 事件名必须符合 `<resource>.<past_tense>` 格式，否则 lint 失败
- `prevHash` 不一致 → audit lineage 损坏 → **硬阻断**
- `rowHash` 不匹配 → 证据被篡改 → **硬阻断**

---

### 3.3 OctoDesk 提取计划

（见蓝图 §14.8 / §14.10 / §14.6）

#### 3.3.1 QuickCapture 「先存原文异步派生」摄取范式

**直接复用**的理念和约束（见蓝图 §6.1 架构第二原则）：

1. **摄取即落库**：解析后立即将脱敏原始证据写入 `evidence` 表（不可变、SHA-256 幂等去重）。
2. **派生结果单独存**：LLM 提炼结果存 `candidates` 表，标 `generatedByAI / model / promptVersion / inputHash`。
3. **摄取规则结构化**：不用自由 prompt 定义「摄取什么」，用结构化规则（`EventFilter` schema），防提示注入（`saveRaw: true` 强制）。
4. **派生失败不污染原始**：重跑 distill → 只重写 candidates 表，不动 evidence 表。

**实现映射**：

```typescript
// OctoDesk QuickCapture → OctoPerson 摄取层
interface EvidenceRecord {
  id: string;
  contentHash: string;        // SHA-256 幂等去重
  sourceSessionId: string;
  sourceEventId: string;
  sourceOffset: number;       // 指回原文件偏移（不复制原文）
  timestampEvent: Date;       // Zep 双时间轴：事件发生时间
  timestampIngested: Date;    // 入库时间
  excerptRedacted: string;    // 脱敏摘录（短）
  sensitivityLevel: 'low' | 'medium' | 'high' | 'secret';
  immutable: true;            // 入库后不可改
}

interface CandidateRecord {
  id: string;
  evidenceIds: string[];      // 来源证据
  generatedByAI: true;
  model: string;
  promptVersion: string;
  inputHash: string;
  generatedAt: Date;
  // ... 卡片内容
}
```

#### 3.3.2 SKILL.md / CLAUDE.md / AGENTS.md 模板

（见蓝图 §14.10 / `docs/06_EXPORT_TARGETS.md §6`）

**复用策略**：以 OctoDesk 真实文件为范本，**替换业务内容，保留结构/机制**。

需替换的内容：

- 能源/碳核查国标相关段落
- OctoDesk 专有 CLI 命令（`octo-desk create` 等）
- 业务域特定的「明确不做」清单

需保留的结构：

- **冻结区域**标注（`<!-- FROZEN: 核心理念不变 -->`）
- **明确不做**段（负面清单格式）
- **Key Design Decisions** 段（决策记录）
- **审计体系** / **版本治理** 段框架
- **更新日志带日期前缀**约定
- `Hard rules — do not violate` 段格式

#### 3.3.3 quality-gate 分档 + exportGate L0–L3

**分档映射**（直接复用 OctoDesk 四档，调整检查项）：

| 档位 | 原 OctoDesk | OctoPerson 映射 |
|---|---|---|
| `quick` | 格式 + schema 合法 | schema 合法 / 无明显 PII（gitleaks 快筛）|
| `standard` | 格式 + 主要字段完整 | + 证据引用有效 / 置信度 ≥ 0.6 / 无 sensitive_hold 卡 |
| `strict` | 格式 + 字段 + 逻辑一致 | + 无冲突卡 / scope 合法 / hook 通过 dry-run |
| `full` | 全检 + secrets + audit | + hash 链完整 / 审批通过 / 已审状态 / PII 深扫（trufflehog）|

**executionOrder**（改造自 OctoDesk 串行 gate）：

```
L0 (quick): schema + gitleaks 快筛
  → L1 (standard): evidence 完整性 + 置信度
    → L2 (strict): hook dry-run + conflict 检测 + scope 合法性
      → L3 (full): trufflehog 深扫 + hash 链 + 审批状态
```

任一级别不过 → 阻断（`BlockingValidationError`）或降级草稿（`DowngradeToRecommendation`）。

---

## 4. 不照搬清单

（见蓝图 §14.11）

| 资产 | 原因 | 替代方案 |
|---|---|---|
| **Electron 主进程 IPC**（`ipcMain / ipcRenderer`，OctoDesk 桌面通信层） | OctoPerson MVP 走 CLI + Ink TUI + 可选本地 web，无 Electron 进程模型 | Ink TUI 直接调用 core API；本地 web 走 HTTP localhost |
| **移动端三端**（OctoDesk React Native / Capacitor） | MVP 无移动端目标 | 暂不支持；Phase 4 视需要决策 |
| **License 强制细节**（各项目内嵌的能源/碳核查/国标合规规则） | 业务域完全不同 | OctoPerson 只有「个人工作方式」领域规则 |
| **业务特定规则**（能源 kWh/GHG 计算、persona 内容生成规则、OctoDesk 专有命令） | 业务语义无法迁移 | 从零写 OctoPerson 领域逻辑 |
| **UPersona D1/Drizzle Cloudflare Workers 绑定** | 架构层不同（OctoPerson 本地 SQLite） | better-sqlite3；状态机逻辑可移植，存储层重写 |
| **OctoAudit 审计报告 Word 导出逻辑**（`.docx` 生成、模板渲染） | 导出格式不同 | OctoPerson 导出 Markdown（CLAUDE.md / AGENTS.md / SKILL.md） |

---

## 5. 执行顺序

（见蓝图 §12.3 / §14.12，与 §14.13 统一）

```
Step 1：Octo 家族可复用性审计（本文 §2 表格逐项核实）
  → 判定哪些「可直接复用」、哪些「需改造」、哪些「不复用」
  → 产出：改造清单 + 风险标注

Step 2：抽 octoperson-core 骨架（仿 audit-core DI 库）
  → packages/core/ 目录创建，注入接口定义
  → in-memory SQLite 跑通 smoke test
  → stub 版本全接口可测

Step 3：这张审计表逐项落实
  → 按优先级：
    ① 复制 assistant-pack loader（直接复用，改造最少）
    ② 复制 propose → diff → apply 逻辑（核心 review-first 机制）
    ③ 复制 hash 链审计（append-only；事件名重命名）
    ④ 实现 exportGate L0–L3（基于 OctoDesk 改造）
    ⑤ 实现卡片生命周期状态机（基于 UPersona 重写 schema）
    ⑥ 实现 evidence + 反证模型（基于 UPersona 字段定义）
    ⑦ 替换 SKILL/CLAUDE/AGENTS 模板内容（OctoDesk 框架 + OctoPerson 内容）

Step 4：定稿 schema
  → workflow-pack.yaml canonical IR
  → Event / Episode / MemoryCandidate / WorkflowCard / Evidence (Zod)
  → 与 audit-core 接口对齐，保证 in-memory 可测

Step 5：写 CC + Codex connector（宽容解析器 + Episode Segmenter）
  → 不绑定具体字段名，用 version 路由
  → OpenClaw connector 作 dogfood adapter（Private Dogfood，非公开 MVP）

Step 6：在真实历史上跑第一版抽取
  → 产出 10 张卡做「这像不像我」校验
  → 验证 exportGate / Linter / propose-apply 全流程

Step 7：做 Review UI + 导出 CLAUDE/AGENTS/Skills + marker 写入 + diff/备份/回滚
```

**不做**（避免提前扩展）：先不写 connector，先不搭导出 UI，先把 `octoperson-core` 骨架 + 复用性审计逐项落实，再做 schema 定稿，再写 connector。不要从空白起步，也不要第一步就写 connector。

---

*本文档据蓝图 §14 全章（§14.1–14.13）起草，2026-06 核验。*
