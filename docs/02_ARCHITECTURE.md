# OctoPerson 架构文档

> **版本**：MVP 草案 v0.1（2026-06）  
> **蓝图来源**：`OctoPerson.opus.md`（Claude Opus 4.8 撰写，融合 9 轮对话、本机实测、4 路联网核验）  
> **阅读前提**：本文是工程实施参考，定位/产品设计/数据模型的完整说明见蓝图原文。

---

## 目录

1. [技术选型与理由](#1-技术选型与理由)
2. [Monorepo 结构](#2-monorepo-结构)
3. [`octoperson-core` DI 设计](#3-octoperson-core-di-设计)
4. [总体 Pipeline](#4-总体-pipeline)
5. [统一 IR：Event / Episode Schema](#5-统一-irevent--episode-schema)
6. [连接器](#6-连接器)
7. [Model Provider 抽象](#7-model-provider-抽象)
8. [编译策略选择器与上下文预算编译器](#8-编译策略选择器与上下文预算编译器)

---

## 1. 技术选型与理由

### 1.1 核心决策：Node/TypeScript

**结论**：OctoPerson 统一走 **Node/TypeScript**，消除蓝图早期 Python vs Node 的矛盾（见蓝图 §6.9、§14）。

#### 为何选 Node/TS

| 理由 | 说明 |
|---|---|
| **Octo 家族复用** | OctoAudit（`audit-core`、`assistant-pack`、proposePatch 流程）、UPersona（evidence 模型、hash 链审计）、OctoDesk（exportGate、Linter、SKILL/CLAUDE 模板）全在 Node/TS——直接抽包复用，避免双栈维护（见蓝图 §14） |
| **技术栈一致性** | CLI(clipanion/commander) + TUI(Ink/React) + SQLite(better-sqlite3) + schema(Zod) 都是 Node 生态一等公民 |
| **DI 骨架现成** | `audit-core` 的 DI 范式（deps 注入、in-memory SQLite、78 单测全用 stub 跑）可直接移植为 `octoperson-core`（见蓝图 §14.3） |
| **无 IO 副作用可单测** | 核心逻辑封装成纯 DI 库，不绑 Electron / 平台，能被 CLI / review-ui / 未来 OctoDesk 内嵌共用 |

#### 为何不选 Python

仅当**完全不复用家族资产**时，Python + Typer + Textual 才是合理备选——但这会丢掉第 14 章所有的复用红利（pack 格式、core DI 骨架、gate/linter/hash 链/propose-apply/审计约定），不推荐（见蓝图 §6.9 末尾）。

### 1.2 关键库清单

| 层 | 库 | 理由 |
|---|---|---|
| **数据存储** | `better-sqlite3` + FTS5 | 同步 API、WASM 不依赖、全文检索内置；OctoAudit 已验证（见蓝图 §6.9） |
| **Schema 校验** | `zod` | 类型推导 + runtime 校验 + 宽容 parse（`.passthrough()` 处理未知字段）；connector 宽容解析必备 |
| **CLI 框架** | `clipanion` 或 `commander` | clipanion 支持类型安全命令树；commander 更轻量——按团队偏好选一 |
| **TUI / Review UI** | `ink` (React) | 终端 React 渲染，MVP 阶段 TUI 优先，后可升本地 web（见蓝图 §5.12） |
| **Secret 扫描** | `gitleaks`、`trufflehog` | 作为子进程调用（语言无关）；gitleaks 快筛 + trufflehog 深扫（800+ 凭证类型、熵分析）（见蓝图 §6.4） |
| **本地模型** | Ollama HTTP API（Node 直连） | MLX 后端，Apple Silicon 加速，OpenAI 兼容 API + 结构化 JSON 输出（见蓝图 §6.5） |
| **PII 检测** | `detect-secrets`（Python 子进程）或等价 Node 实现 | 27 检测器 + 基线白名单，自定义 regex 覆盖邮箱/手机/JWT/Bearer/DB URI |
| **流式处理** | 原生 Node streams + JSONL 行解析 | transcript 文件均为 JSONL，避免一次性 JSON.parse 大文件 |
| **模板渲染** | `nunjucks` 或类 Jinja 实现 | SKILL.md / CLAUDE.md / AGENTS.md 输出模板（见蓝图 §14.10） |

> **实现状态（v0.1.0）**：SQLite + FTS5 持久索引已落地（better-sqlite3 + trigram FTS5，external-content 虚表 + 同步触发器，见 `packages/index/src/localIndex.ts`）；`runIndex` 把 `index.sqlite` 落盘持久化到 work 目录（已 gitignored）。残留 secret 仍隔离（拒索引），benign 二次脱敏的语义保留。

---

## 2. Monorepo 结构

采用 **pnpm workspaces** monorepo（见蓝图附录 F）。

```
octoperson/                          # pnpm monorepo · Node/TypeScript
  packages/
    core/                            # octoperson-core：纯逻辑 DI 库
      schemas/                       #   Zod schema: event · episode · candidate · workflow-card
      extract/                       #   规则信号 + LLM 提炼器 + episode-segmenter
      consolidate/                   #   去重 · 冲突 · 打分 · 作用域
      strategy/                      #   usage-shape · carrier-router (§5.7)
      budget/                        #   context-budget (§5.8)
      lifecycle/                     #   状态机 · install-matrix (§8.7)
      versioning/                    #   snapshot · packager · rollback (git-backed)
      eval/                          #   replay · metrics
    connectors/                      # 平台连接器（宽容解析）
    redaction/                       # 脱敏：secrets · PII · path · tool-result-summary
    index/                           # SQLite+FTS5 索引层（+ 可选向量）
    providers/                       # Model Provider 抽象
    exporters/                       # 各平台导出器
    linter/                          # 导出前 Linter / Safety Checker
    cli/                             # octoperson CLI 入口
    review-ui/                       # TUI(Ink) 或本地 web(React)
  templates/                         # CLAUDE.md / AGENTS.md / SKILL.md 输出模板
  tests/
    fixtures/                        # sample-claude.jsonl · sample-codex.jsonl
  docs/
  examples/
```

### 2.1 各包职责（一句话）

| 包 | 职责 |
|---|---|
| `core` | 纯逻辑 DI 库：读历史→提炼→校验→编译→导出的核心算法，无 IO 副作用，可 100% 单测 |
| `connectors` | 读各平台 transcript/memory 文件，输出统一 IR Event；宽容解析，未知字段进「未知桶」不报错 |
| `redaction` | Secret 扫描（gitleaks/trufflehog 子进程）+ PII 检测 + 路径脱敏 + tool_result 摘要压缩 |
| `index` | better-sqlite3 + FTS5 全文索引，提供 Event/Episode/Candidate 的读写与搜索接口 |
| `providers` | Model Provider 抽象层：local(Ollama)、host-cli(experimental)、byok 三后端统一接口 |
| `exporters` | 按目标平台（CC/Codex/OpenClaw-官方/OpenClaw-自建wiki/Hermes/agent-skill/mcp-memory）生成 diff/patch |
| `linter` | 导出前 Safety Checker：矛盾检测、长度超限、敏感信息残留、作用域错误、危险表达、hook 误伤 |
| `cli` | `octoperson` 主命令入口，解析参数、编排各包、处理用户交互 |
| `review-ui` | MVP=TUI(Ink)；后期可升本地 React web，呈现发现报告/Workflow Card/导出中心/版本页 |

> **关键约束**：`core` 包禁止直接 `import fs`、`import sqlite3` 等 IO——全部通过注入接口访问，保证 in-memory 单测可行。

---

## 3. `octoperson-core` DI 设计

仿 OctoAudit `audit-core`（78 单测全用 stub 跑），核心逻辑做成**纯 Node DI 库**（见蓝图 §14.3）。

### 3.1 注入接口定义

```typescript
// packages/core/src/types/deps.ts

export interface OctoPersonDeps {
  /** SQLite 数据库访问（可注入 in-memory 实例用于单测） */
  db: DbAdapter;

  /** 全局配置（隐私模式、后端选择、include/exclude 路径等） */
  config: Config;

  /** 结构化日志（可注入 mock 用于单测） */
  logger: Logger;

  /** Model Provider：local / host-cli / byok（见 §7） */
  modelProvider: ModelProvider;

  /** Pack 解析器：读/写 workflow-pack.yaml + 版本同步 */
  packResolver: PackResolver;

  /** 审计追踪（仿 OctoAudit TraceSink，append-only + hash 链） */
  traceSink: TraceSink;

  /** 时钟（可注入 fake clock 用于单测） */
  clock: Clock;

  /** UUID 生成器（可注入确定性 UUID 用于单测） */
  uuid: UuidFactory;

  /** 历史读取器：返回指定平台/路径的 JSONL 行 AsyncIterable */
  historyReader: HistoryReader;
}
```

### 3.2 核心服务示例（以 EpisodeSegmenter 为例）

```typescript
// packages/core/src/extract/episode-segmenter.ts

export class EpisodeSegmenter {
  constructor(private deps: Pick<OctoPersonDeps, 'db' | 'logger' | 'clock'>) {}

  async segment(events: Event[]): Promise<Episode[]> {
    // 切分算法见 §5
    // 注意：不直接读文件，events 由外层 connector 注入
  }
}

// 单测：
const segmenter = new EpisodeSegmenter({
  db: createInMemoryDb(),
  logger: mockLogger,
  clock: { now: () => new Date('2026-01-01') },
});
```

### 3.3 为何使用 DI

| 目的 | 说明 |
|---|---|
| **可测** | 全部 IO 可用 stub/mock 替换，in-memory SQLite 可直接单测，目标是 ≥80% core 覆盖率（见蓝图 §14.13） |
| **不绑平台** | CLI / TUI / 未来 Electron 桌面版 / OctoDesk 内嵌，都注入不同的 `db`/`historyReader` 实现 |
| **可被 OctoDesk 内嵌** | OctoDesk 只需提供自己的 `db` 和 `historyReader`，即可复用整个提炼/导出流水线 |
| **家族一致性** | 与 OctoAudit `audit-core` 同一范式，团队认知统一，测试基础设施可复用（见蓝图 §14） |

---

## 4. 总体 Pipeline

```
┌─ Inputs ──────────────────────────────────────────────────────────┐
│  CC:       ~/.claude/projects/**/*.jsonl, history.jsonl,           │
│            CLAUDE.md, projects/<p>/memory/MEMORY.md, skills        │
│  Codex:    ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl,           │
│            history.jsonl, AGENTS.md, config.toml, *.sqlite         │
│  OpenClaw: workspace-*/{MEMORY,USER,memory/*}.md, wiki,            │
│            memory/*.sqlite, skills  [dogfood]                       │
│  Hermes:   ~/.hermes/.../memories/{MEMORY,USER}.md,                │
│            state.db(FTS5), skills  [V1.5]                          │
│  Repo:     AGENTS.md / CLAUDE.md / .agents/skills                  │
└────────────────────────────────────────────────────────────────────┘
    │
    ▼ 1. Discovery + 授权
    │     估算规模（session 数 / 体积），用户选 include/exclude
    │     connector 版本嗅探，标平台+版本
    │
    ▼ 2. Parse + Normalize + 连接器最小脱敏  →  统一 IR (Event，落库前已脱敏)
    │     宽容解析：未知字段进「未知桶」，不报错
    │     RawEvent **仅内存、永不持久化**：源头排除(.env/credentials/auth.json) +
    │       最小 secret 脱敏 + tool_result_summary（只取结构化摘要，不留原文）
    │       → Event（content_redacted 已填，raw transcript 不落库）
    │     每条 Event 挂 session_id / uuid / cwd / gitBranch / timestamp
    │
    ▼ 3. Episode 切分  (EpisodeSegmenter，见 §5.2)
    │     在**已脱敏 Event** 上切分；按用户目标 / 时间间隔 / compact 边界 /
    │     tool burst / 文件集 / final summary / 任务类型；一 session 可切多 Episode
    │
    ▼ 4. Deep Scan + Sensitivity 分级（在已脱敏数据上加深扫，**非首次脱敏**）
    │     gitleaks + trufflehog + detect-secrets 深扫连接器漏网的 secret/PII
    │     自定义 regex：API key / JWT / 邮箱 / 手机 / DB URI ...
    │     标 sensitivity: low|medium|high|secret
    │     secret/sensitive Episode → 强制本地模型，禁止外发
    │
    ▼ 5. Index  (SQLite + FTS5)
    │     只落**脱敏后**的 Event / Episode / Evidence（不复制原始 transcript）
    │     dedupe_hash 幂等去重；append-only + provenance；仅存指针/path_hash
    │
    ▼ 6. Candidate Extraction
    │     6a. 规则信号（可解释、便宜、先行）：
    │         重复用户指令 / 纠错 / 重复 tool 调用 /
    │         重复 shell 命令 / approval 拒绝 / compact summary
    │     6b. LLM 提炼（schema 约束、强制 JSON、附 evidence_id）：
    │         分批蒸馏 Phase 1–4（项目→跨项目→全局→冲突检测）
    │         每批 session 数按上下文窗口自动调整
    │
    ▼ 7. Consolidation  (去重 / 冲突 / 作用域 / 打分)
    │     confidence_score = 加权加法（修正乘法归零 bug）
    │     impact_score / risk_score / export_priority
    │     correction 权重最高（VARS 实证）
    │     冲突→标 superseded_by 或保留两者 + 请人工审查
    │
    ▼ 8. Human Review  (propose → diff → 确认 → apply)
    │     发现报告页：使用形态总览 + 推荐输出策略（§5.7）
    │     每条卡：accept / edit / reject / scope / automation_level
    │     AI 永不静默落库（UPersona never-auto-applied）
    │
    ▼ 9. Strategy + Compile  +  Linter
    │     9a. 编译策略选择器（§5.7）：usage-shape → carrier-router
    │         每条 → 推荐载体（claude_md|skill|hook|policy|...）+ 理由
    │     9b. 上下文预算编译器（§5.8）：
    │         短规则→CLAUDE.md；长流程→Skill；门禁→hook；低频→references
    │     9c. 导出前 Linter（§5.9）：
    │         矛盾 / 超长 / 敏感残留 / 作用域错误 / hook 误伤
    │
    ▼ 10. Export / Apply  (marker 写入，见 §8.6)
    │     diff 预览 → 备份 → patch（可选 git branch）→ 可回滚
    │     各平台 exporter 降级适配（见 §6.7 能力矩阵）
    │
    ▼ 11. Runtime Feedback + Replay / Eval
          本地结构化事件记录（不上传原文）
          7 天后评估：重复提示 / 纠错次数是否下降
          历史回放：新旧规则对比，看是否提前避免纠错
```

> **实现状态（v0.1.0）**：步骤 5 的 Index（SQLite + FTS5）已落地——`packages/index/src/localIndex.ts` 用 better-sqlite3 + trigram FTS5 存脱敏后的 Event/Episode/Evidence，`runIndex` 落盘持久化 `index.sqlite`（仅指针/path_hash，不复制原始 transcript）。

**架构第一原则**：先转统一 IR，再适配各平台。绝不把数据模型写死成 `claude_memory` / `codex_agents_md`（见蓝图 §6.1）。

**架构第二原则**：先存原文证据，再异步派生卡片。步骤 5 解析后立即把脱敏后的原始证据落库（不可变、带 `content_hash` 幂等去重），步骤 6 的 LLM 派生结果单独存储并标 `generatedByAI/model/promptVersion/inputHash`——派生失败或重做都不污染原始证据（见蓝图 §6.1，来自 OctoDesk QuickCapture 范式）。

---

## 5. 统一 IR：Event / Episode Schema

（见蓝图 §6.2）

### 5.1 Event Schema

```yaml
Event:
  id:                    string          # 全局唯一
  source:                claude_code | codex | openclaw | hermes | repo | other
  source_version:        string | null   # CC version 字段 / Codex 版本
  session_id:            string          # 跨文件分组键
  uuid:                  string | null   # CC 每事件 uuid
  parent_uuid:           string | null   # CC 对话树（宽容，失败不断链）
  project_path_hash:     string          # cwd 脱敏后 SHA-256
  project_path_redacted: string          # 脱敏路径（去用户名/项目名）
  git_branch:            string | null   # CC 实测每事件都有
  timestamp:             datetime        # ISO 8601
  role:                  user | assistant | system | tool
  event_type:                            # 归一化枚举
    user_message | assistant_message | tool_call | tool_result |
    shell_command | file_patch | error | approval_request |
    approval_decision | compact_summary | memory_write | hook_event
  content_redacted:      string          # 脱敏后内容
  raw_pointer:           string          # 指回原文件+偏移，不复制原文
  sensitivity:           low | medium | high | secret
  metadata:
    files_touched:       [string]
    commands:            [string]
    exit_codes:          [number]
    model:               string | null
    tool_name:           string | null
    is_error:            boolean
```

### 5.2 Episode Schema

```yaml
Episode:
  id:               string
  source:           claude_code | codex | openclaw | hermes
  project_redacted: string
  time_range:       [start: datetime, end: datetime]
  user_goal:        string                   # 用户原始任务目标
  task_type:        code | research | doc | release | review | debug | design | ops
  outcome:          success | failure | partial | unknown
  events:           [Event.id]               # 有序，包含全部相关事件
  privacy_class:    normal | sensitive | secret | client_data | no_export
  parent_episode_id: string | null           # 切分失败时保留上下文链
```

### 5.3 Episode Segmenter 算法

> 蓝图 §6.2 定义的切分规则，一个长 session 可切出多个 Episode；**宁可粗切不可断链**。

```
输入：一个 session 的有序 Event 列表
输出：Episode 列表

算法（优先级从高到低，任一触发即切割边界）：

1. compact_boundary
   - 触发：event_type = compact_summary
   - 语义：LLM 强制压缩，前后上下文不连续
   - 动作：compact 事件作为前 episode 的 final_summary，后续开新 episode

2. user_goal_change
   - 触发：相邻两条 user_message 的语义相似度 < threshold（规则信号：
           topic 关键词集合 Jaccard < 0.2 OR 存在明确任务切换词）
   - 动作：从新 user_message 开新 episode

3. time_gap
   - 触发：相邻事件时间间隔 > 30 分钟（可配置）
   - 动作：时间断点处切割

4. tool_burst_boundary
   - 触发：连续 tool_call 数量 > N（默认 20）后回到 user_message
   - 语义：一个「工具执行密集区」完成
   - 动作：工具簇结束后切割

5. file_set_switch
   - 触发：metadata.files_touched 集合与前 K 个事件的 files_touched 集合
           交集 < 20%（表明切换了工作文件集）
   - 动作：文件集切换处切割

6. final_summary
   - 触发：assistant_message 包含「总结/完成/done/summary」语义 pattern
           且后接 user_message（非 tool_result）
   - 动作：summary 后切割

7. task_type_switch
   - 触发：task_type 分类器输出与上一 episode 不同（如 code → research）
   - 动作：切割

失败保护：
  - 任何切分异常 → 整个 session 保留为单 Episode，标 outcome=unknown
  - 切分后 episode 事件数 < 3 → 合并到相邻 episode（避免碎片）
  - 所有 episode 保留 parent_uuid 链（Event.parent_uuid），不断链
```

### 5.4 Artifact 层级（防 schema 漂移）

```
Evidence / Event / Episode            （原始观测，§5.1-5.3）
  → Candidate                          （AI 提炼、待审，§7.1）
  → Reviewed Artifact                  （用户确认后）
       · Profile Item
       · Workflow Card   ← 用户审查核心单位
       · Skill
       · Policy
       · Quality Gate
  → Personal Workflow Pack (workflow-pack.yaml)   （跨工具开放格式）
  → Target Export                      （各平台落地）
       · Claude Code pack
       · Codex pack
       · OpenClaw workspace patch
       · Hermes distribution draft
```

---

## 6. 连接器

> **全部连接器必须宽容解析**：未知 `type`/字段进「未知桶」不报错；用 `version` 做版本路由；CC/Codex 均无 schema 稳定性承诺（见蓝图 §6.3）。

### 6.1 Claude Code 连接器（高置信，官方+实测双核验）

**文件路径**：
```
transcript:     ~/.claude/projects/{encoded-cwd}/{session-uuid}.jsonl
                encoded-cwd = 绝对路径 '/' → '-'
prompt 历史:    ~/.claude/history.jsonl
auto memory:    ~/.claude/projects/<p>/memory/MEMORY.md（加载前 200 行 / 25KB）
skills:         ~/.claude/skills/*/SKILL.md
settings:       ~/.claude/settings.json
```

**顶层 type 枚举**：
```
user | assistant | system | attachment | queue-operation |
last-prompt | permission-mode | file-history-snapshot |
agent-name | custom-title
```
- `system.subtype` 含 `compact_boundary / stop_hook_summary / ...`
- `user.message.content` 可为 string 或 array（含 `tool_result`）
- `assistant.message.content` 为 array（`thinking / tool_use / text`）

**核心字段（作用域归因金矿）**：
```
cwd / gitBranch / sessionId / uuid / parentUuid /
timestamp(ISO) / version / entrypoint / userType
```

**已知陷阱**：
- `CLAUDE_CODE_SKIP_PROMPT_HISTORY` 在 v2.1.77+ 有 bug，会连带关掉全部 transcript（Issue #36091，已 Closed as not planned，视为预期行为）——不要当隐私开关，改用文件清理 / `cleanupPeriodDays`（默认 30 天，连接器要在窗口内读完）
- `cleanupPeriodDays` 到期删除 transcript，连接器必须定期运行

**写回限制**：无官方写回 API；注入 JSONL 行有破坏 session 风险——写回只动 `CLAUDE.md / skills / hooks / settings`，先备份（见蓝图 §6.3）。

### 6.2 Codex 连接器（中-高置信）

**文件路径**：
```
sessions:       ~/.codex/sessions/YYYY/MM/DD/rollout-{ts}-{uuid}.jsonl
history:        ~/.codex/history.jsonl（history.max_bytes 控制）
config:         ~/.codex/config.toml
user skills:    ~/.agents/skills/（注意：不是 ~/.codex/skills/）
global AGENTS:  ~/.codex/AGENTS.override.md → ~/.codex/AGENTS.md
新结构(2026-06): memories_1.sqlite / goals_1.sqlite / logs_2.sqlite /
                 ambient-suggestions / archived_sessions
CODEX_HOME 可自定义根路径
```

**rollout 顶层 5 类**：
```
ResponseItem | EventMsg | SessionMeta | TurnContext | Compacted
```
- `function_call` 与 `function_call_output` 通过 `call_id` **平行关联**（非嵌套）→ 解析器需维护 call_id 缓冲

**解析陷阱（重要）**：
```
① 同一条回复会同时以 event_msg/agent_message（纯文本）和
   response_item/message（结构化 blocks）出现——需去重
② token_count 是累计值，要算 per-turn 增量
③ 用户消息可能含 IDE 上下文污染，需提取 "## My request for Codex:" 之后内容
④ session_meta 在文件首行
⑤ Codex 历史有过 breaking change（如 v0.32）——parser 要多版本兼容 + 格式嗅探
⑥ session_index.jsonl 会话名索引可利用
```

**config.toml 关键字段**：
```toml
[approval_policy]   # untrusted / on-request / never + granular
[sandbox_mode]      # read-only / workspace-write / danger-full-access
trust_level         # per-project
sqlite_home         # SQLite 根目录
```

**Hooks（2026-06 官方核验）**：
- 10 个事件：`SessionStart / SubagentStart / UserPromptSubmit / PreToolUse / PermissionRequest / PostToolUse / PreCompact / PostCompact / SubagentStop / Stop`
- 配置位置：`~/.codex/hooks.json` 或 `config.toml [hooks]` 表（含 repo 级 `.codex/`）
- `PreToolUse` 可 `permissionDecision:'deny'` 或 `allow + updatedInput`（改写命令）
- **目前仅 `type:'command'` handler 生效**（`prompt`/`agent` 解析但跳过）
- **enforcement_strength: guardrail**（不拦非 shell/非 MCP 工具如 WebSearch，多 hook 可并发）

> **实现状态（v0.1.0）**：`packages/connectors/src/codex.ts` 把 `function_call`（→ `tool_call` event）与 `function_call_output`（→ `tool_result` event）各自独立映射成 Event，**尚未维护 `call_id` 缓冲做配对**。配对产物应落到哪个字段、被谁消费目前未定（当前 `extraction.ts` 只消费 `user_message`），故 call_id 平行关联为 deferred。

### 6.3 OpenClaw 连接器（dogfood，非公开 MVP 一等）

**文件路径**：
```
MEMORY.md:     workspace-*/MEMORY.md
daily memory:  memory/YYYY-MM-DD-HHMM.md（带时间戳，同日可多个）
USER.md:       workspace-*/USER.md
IDENTITY.md:   workspace-*/IDENTITY.md
wiki:          wiki/{concepts,decisions,lessons,projects}/*.md（frontmatter 带 confidence/sources/status）
wiki 索引:     wiki/_index.json
session DB:    memory/*.sqlite
skills:        skills/*/SKILL.md（6 级优先级：workspace > .agents/skills > ~/.agents/skills > ~/.openclaw/skills > 内置 > 额外目录&插件）
```

**注意（重要区分）**：
```
官方 memory-wiki 插件：.openclaw-wiki/（agent-digest.json / claims.jsonl）
自建 wiki：            ~/.openclaw/wiki/（本机用的是自建版，两套不同！）
```

**写回规则**：
- MEMORY.md：追加，带日期
- wiki：**必须经 `wiki-ingest.sh` CLI**（否则 `_index.json` 不同步）
- skill frontmatter `metadata` **必须单行 JSON**
- **硬门禁**：exec approvals（仅作用于 exec 工具）+ Plugin SDK `before_tool_call`（可真正阻断任意工具，需写插件）

**Exporter 分两个（见蓝图 §10.1 dogfood 闭环）**：
- `openclaw-official`：官方 memory-wiki 插件格式（`.openclaw-wiki/`）
- `openclaw-custom-wiki`：自建 wiki 格式（经 `wiki-ingest.sh`）

### 6.4 Hermes 连接器（V1.5，非公开 MVP 一等）

**文件路径**：
```
memories:  profiles/<name>/memories/{MEMORY.md(~2200字符), USER.md(~1375字符)}
SOUL.md:   profiles/<name>/SOUL.md
state.db:  SQLite+FTS5（session_search）
skills:    skills/<category>/<name>/SKILL.md（description 尽量短）
config:    config.yaml
```

**写回限制**：
- MEMORY.md/USER.md 注意字符硬上限（超限触发 agent 自动整合）
- **frozen snapshot**：写入对当前 session 无效，下个 session 生效
- 不要把 `SOUL.md / AGENTS.md` 内容写进 `MEMORY.md`（官方禁止）

**Distribution（可迁移 pack 范式，见蓝图 §6.3）**：
```
包含：distribution.yaml + SOUL.md + config.yaml + skills/ + cron/ + mcp.json
强制排除：auth.json / .env / memories/ / sessions/ / state.db* /
          logs/ / workspace/ / plans/ / home/*_cache / local/
```
OctoPerson 导出 pack 应直接借鉴这套 include/exclude 契约。

---

## 7. Model Provider 抽象

（见蓝图 §6.10）

### 7.1 Provider 接口

```typescript
// packages/providers/src/types.ts

export interface ModelProvider {
  /**
   * 纯补全调用：禁工具、egress allowlist（仅打配置的模型端点）、无副作用、JSON-only 输出
   * contract: no tools / egress allowlist(仅模型端点) / no side effects / JSON-only / timeout / audit log / 能力检测失败则禁用
   * （据 Codex 复审：早期 no_network 不可执行，Ollama/Host CLI/BYOK 必然外发到模型端点）
   */
  complete(prompt: string, schema: ZodSchema, opts?: CompleteOpts): Promise<unknown>;

  /** 能力检测：检查当前后端是否满足 contract */
  checkCapabilities(): Promise<CapabilityReport>;

  /** 后端名称（用于日志/审计/用户告知） */
  readonly name: string;
}

export interface CompleteOpts {
  maxTokens?: number;
  timeoutMs?: number;
  batchHint?: 'small' | 'medium' | 'large'; // 供 rate limit 策略用
}
```

### 7.2 三后端实现

| 后端 | 实现 | 要 API key？ | 数据去向 | 默认用于 |
|---|---|---|---|---|
| **local**（Ollama） | `OllamaProvider` | ❌ | 不出本机 | **默认**；secret/sensitive **强制** |
| **host-cli**（experimental） | `HostCliProvider` | ❌（用已有鉴权） | 经厂商，按其数据政策 | 显式 `--host-cli` opt-in（仅发脱敏片段） |
| **byok** | `ByokProvider` | ✅ | 用户自控端点 | 显式 `--byok` opt-in |

**默认值保守**：默认 = 本地纯规则 + 可选本地模型，零网络；Host CLI 与 Cloud/BYOK 都是显式 opt-in（见蓝图 §6.10）。

### 7.3 OllamaProvider（默认）

```typescript
// packages/providers/src/local/ollama-provider.ts

export class OllamaProvider implements ModelProvider {
  readonly name = 'local/ollama';

  constructor(private config: { baseUrl: string; model: string }) {}

  async complete(prompt: string, schema: ZodSchema, opts?: CompleteOpts) {
    // POST http://localhost:11434/api/generate
    // format: 'json'（结构化输出）
    // stream: false
    // options: { num_predict: maxTokens }
    // 超时处理：AbortController + opts.timeoutMs
    // 失败降级：写 audit log + 抛 LocalModelUnavailableError
    //           调用方可降级到纯规则模式（不阻断 scan/review）
  }

  async checkCapabilities(): Promise<CapabilityReport> {
    // GET /api/tags 确认 model 存在
    // 发一条 test prompt 验证 JSON 输出稳定性
  }
}
```

**降级策略**：用户无 Ollama / 模型弱 / JSON 不稳 → 纯规则模式仍产出「重复指令候选」，高级提炼延后到 opt-in（不阻断 scan/review，见蓝图 §6.10）。

### 7.4 HostCliProvider（experimental）

```typescript
// packages/providers/src/host-cli/host-cli-provider.ts

export class HostCliProvider implements ModelProvider {
  readonly name = 'host-cli/experimental';

  // 仅当检测到当前 CLI 版本可验证支持以下条件时才启用：
  //   - read-only（禁工具执行）
  //   - egress allowlist（仅打模型端点，无其它网络副作用）
  //   - JSON-only 输出
  // 否则降级为「手动导出后的外部评审步骤」

  async checkCapabilities(): Promise<CapabilityReport> {
    // 版本嗅探：claude --version / codex --version
    // 发送测试 prompt，验证 --output-format json 稳定性
    // 失败 → capable: false（调用方不得使用此 provider）
  }

  // 发送前：展示 redacted sample 供用户确认
  // 只发脱敏+最小化片段
  // secret/sensitive episode 强制禁用此 provider
}
```

> **实现状态（v0.1.0）**：`packages/providers/src/providers.ts` 只实现了 `RulesOnlyProvider` 与 `HostCliProvider`；`HostCliProvider.checkCapabilities()` 恒返回 `capable:false`（两种诚实的禁用态：sandbox runner 证明缺失 / runner 未实现），是占位禁用。**尚无 `OllamaProvider` / `ByokProvider`**。此外接口实际签名为 `complete(prompt, schemaName: string, opts?)`（见 `packages/core/src/deps.ts` 的 `ModelProvider`），与本节文档写的 `complete(prompt, schema: ZodSchema, opts)` 不一致——这是需未来对齐的硬伤；Ollama/BYOK 后端与签名统一均为 deferred。

### 7.5 分批蒸馏策略

解决「不能把上千 session 一次塞给模型」（对应 LoCoMo 约束，见蓝图 §6.5）：

```
Phase 1  按项目分批：每项目 session → 单次 LLM → 项目级候选
Phase 2  跨项目聚合：所有项目级候选 → LLM → 跨项目模式
Phase 3  全局总结：  跨项目模式 + 高置信项目候选 → LLM → 全局候选
Phase 4  冲突检测：  所有候选 → LLM → 矛盾 / 过期 / 冲突

每批 session 数（随上下文窗口动态调整）：
  本地 8K    ≈  3–5 个 session
  本地 32K   ≈ 10–15 个 session
  云 128K+   ≈ 30–50 个 session
```

**Provider Contract（所有后端必须满足）**：
- 无工具（no tools）
- **egress allowlist：仅允许连接配置的模型端点**（Ollama/Host CLI/BYOK 均外发到模型端点，故非「零网络」），无其它网络副作用、无文件写入副作用
- 仅 JSON 输出（JSON schema 约束）
- 超时（configurable timeout）
- 能力检测失败则禁用该 provider
- 写 audit log（every call）

> **实现状态（v0.1.0）**：`packages/core/src/extraction.ts` 的提炼是**纯规则信号**——固定 `patterns[]` 正则命中 + 显式指令挖掘 `extractExplicitInstructionCandidates`（含 mint gate），**零 LLM 调用**（完全不调用 `deps.modelProvider`）。本节描述的分批蒸馏（Phase 1–4）与 LLM 提炼为 deferred，依赖 Provider（Ollama）先落地；附录 D 的 extractor 目前仅为「思路」，需补成可照抄的 prompt + 每阶段输出 schema 才能实现。

---

## 8. 编译策略选择器与上下文预算编译器

（见蓝图 §5.7 / §5.8）

### 8.1 编译策略选择器（Usage Shape → Carrier Router）

**核心理念**：输出成什么形态，由 AI 分析决定，而非固定套路。同一条规则对不同用户最佳载体不同（见蓝图 §5.7）。

**防反向风险**：最小够用（Minimal Viable Output）——能用三行全局规则解决，就不做 skill；可以不导出的临时项，就不导出。

#### 8.1.1 用户原型 → 默认策略

| 原型 | 特征 | 默认输出策略 |
|---|---|---|
| 专才 Specialist | 场景集中、基本就干一件事 | 极简全局 CLAUDE.md/AGENTS.md + 少量规则，几乎不做 skill |
| 通才 Generalist | 场景分散、多项目多任务 | Skill 库 + 薄索引 CLAUDE.md + 项目级规则 |
| 编排者 Orchestrator | 多 agent / 多工具 | 跨工具 pack + policies + 触发路由 + skill 库 |
| 守门人 Gatekeeper | 质量强迫、反复纠错 | 偏重 hooks / 质量门禁 + 短规则 |

#### 8.1.2 载体决策表（信号 → 主载体）

| 信号 | 推荐主载体 |
|---|---|
| 跨项目、稳定、短的偏好 | 全局 CLAUDE.md / AGENTS.md / USER.md |
| 高频、多步、场景多样的流程 | Skill（CLAUDE.md 只留一行索引） |
| 反复纠错的硬性要求 | hook / policy / 质量门禁 |
| 只在某 repo 出现 | 项目级 CLAUDE.md / AGENTS.md |
| 低频 / 参考性知识 | references / memory-wiki / 可检索层（不常驻） |
| 一次性 / 临时 | 不导出，或临时 scope |
| 同时命中多条 | 主载体 + 交叉引用（CLAUDE.md 一行索引 → skill 正文 → stop hook 兜底） |

#### 8.1.3 决策流程（两步）

```
Step 1: 路由（哪类载体）
  输入：
    ① 使用形态画像（内容量 / 场景多样性 / 跨项目 / 偏好稳定性 / 工具分散度 / 确定性需求）
    ② 每条卡的（频率 / 跨项目 / 稳定性 / 确定性需求 / 长度）
    ③ 目标工具能力矩阵（见 §6.7 蓝图）
    ④ 常驻上下文预算（Step 2）
  输出：每条 → 推荐载体 + carrier_rationale（可一键改）

Step 2: 装箱（载体内如何排布控长）
  → 上下文预算编译器（§8.2）
```

#### 8.1.4 Review-First

发现报告页顶部先给「使用形态总览 + 推荐输出策略」，再列卡片；每条卡的推荐载体用户可一键改（「别做 skill，写进全局 CLAUDE.md」/「升级成 hook」/「先不导出」）。

### 8.2 上下文预算编译器（Context Budget Compiler）

（见蓝图 §5.8）

不能把所有东西塞进常驻文件。按内容类型分流，严格遵守各平台实测预算：

| 内容 | 载体 | 预算依据（实测/核验） |
|---|---|---|
| 短规则 / 偏好 | CLAUDE.md / AGENTS.md / USER.md | CLAUDE.md 建议 ≤200 行；Codex AGENTS.md ≤32 KiB；Hermes USER.md ~1375 字符 / MEMORY.md ~2200 字符 |
| 长流程 | Skills（progressive disclosure） | CC 技能描述+when_to_use ≤1536 字符，skillListingBudgetFraction 默认 0.01（约 2% 上下文）；Codex 列表约 8000 字符 |
| 强制门禁 | hooks / approval / policy | — |
| 低频知识 | references / memory-wiki / 证据库 | 进可检索层，不常驻 |
| 项目命令 | 项目级 CLAUDE.md / AGENTS.md | — |

**编译器伪代码**：

```
function compileBudget(cards: ReviewedArtifact[], target: TargetPlatform):
  budget = getPlatformBudget(target)  // CLAUDE.md 200行 / AGENTS.md 32KiB / ...
  
  // 按 carrier 分组
  groups = groupBy(cards, c => c.recommended_carrier)
  
  // 优先级排序：export_priority DESC（加权加法分，非 confidence×impact 连乘，避免单因子清零）
  for group in groups:
    sorted = sortByPriority(group.items)
    allocated = []
    remaining = budget[group.carrier]
    
    for item in sorted:
      cost = estimateCost(item, group.carrier)  // 行数 / 字符数
      if cost <= remaining:
        allocated.append(item)
        remaining -= cost
      else:
        // 超预算：降级到 references 层或截断并加 "详见 skill/xxx"
        item.carrier = 'references'
        allocated.append(item_truncated)
  
  return allocated
```

### 8.3 hooks 能力矩阵与 enforcement_strength

所有 hooks 均为 **best-effort guardrail，不是完整 enforcement boundary**（见蓝图 §6.3、§6.7）。

| 目标 | hooks 能力 | enforcement_strength | 降级路径 |
|---|---|---|---|
| Claude Code | ~29+ 事件（PreToolUse 可阻断+改输入，Stop 等） | **guardrail**（不拦所有路径，hook 可并发） | 优先 hook |
| Codex | 10 事件（PreToolUse deny/updatedInput，仅 command handler） | **guardrail**（不拦 WebSearch 等非 shell/非 MCP 工具） | hook + approval 兜底 |
| OpenClaw | exec approvals + plugin `before_tool_call`（需写插件） | exec approvals=**enforceable(仅 exec)** / plugin=guardrail | exec approvals + plugin |
| Hermes | blocklist + approval + Tirith；无可编程 PreToolUse hook | blocklist=**enforceable(仅黑名单)** / 其余 advisory | blocklist + approval + 提醒 |

**质量门禁的四类执行语义**（见蓝图 §6.7）：

| 语义 | 描述 | 真正 enforceable？ |
|---|---|---|
| `pre_action_block` | 执行前阻断（PreToolUse deny / exec approvals / blocklist） | ✅ 唯一 enforceable 子集 |
| `post_action_feedback` | 执行后反馈（PostToolUse） | ❌ 事后 |
| `final_response_continue` | Stop hook = 让 agent **再跑一轮补做**，非「拒绝最终输出」 | ❌ 非阻断 |
| `manual_review_required` | 只能要求人工确认（如真机测试） | ❌ 人工 |

**导出原则**：只有「可机器验证 AND 目标支持 `pre_action_block`」的门禁，才导出为阻断型 hook；其余一律导出为提示/声明/人工确认，并标注 `enforcement_strength: advisory`（见蓝图 §6.7）。

---

## 附：MVP 双轨快查

（见蓝图 §10.1）

| 版本 | 数据源 | 导出 | 成功标准 |
|---|---|---|---|
| **Public MVP** | Claude Code + Codex | CLAUDE/AGENTS/Skills | 减少重复提示与纠错；用户能审查/回滚 |
| **Private Dogfood MVP** | CC + Codex + OpenClaw（Hermes 只读） | + OpenClaw workspace draft | 产出 10 张认可的卡，可证减少重复提示 |
| **V1.5** | OpenClaw / Hermes 一等 | workspace patch / profile distribution | profile pack 可迁移 |

执行顺序（见蓝图 §12.3 / §14.12）：**先 `octoperson-core` 骨架 + 复用性审计（§14.13）→ 定 schema → 写 CC/Codex connector**，不从空白起步。

---

*本文档由 Claude Sonnet 4.6 根据蓝图 §5.7–§5.12、§6、§14 及附录 F 起草。与蓝图有出入处以蓝图为准。*
