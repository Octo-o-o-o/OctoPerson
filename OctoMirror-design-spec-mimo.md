# OctoMirror 完整设计方案

> **产品定位**：AI认知镜像——把自己喂给AI，让它理解你是谁、你怎么思考，辅助你分析和决策
> **版本**：v0.1 draft
> **日期**：2026-06-08
> **背景**：从 UPersona 项目中剥离"AI镜像"方向，结合 OctoPerson 的 connector 模式、OctoDesk 的记忆/检索/安全模式，独立构建

---

## 一、为什么做这个产品

### 1.1 问题

每个人都有大量隐性知识——经历、判断、价值观、决策模式——散落在大脑、简历、笔记、AI对话历史中。当面临决策时，这些知识无法被系统性地调用。

现有的AI助手（ChatGPT、Claude等）有记忆功能，但：
- 记忆是碎片化的（"用户喜欢简洁的回答"），不是结构化的认知模型
- 无法跨平台聚合（ChatGPT的记忆和Claude的记忆互相隔离）
- 无法追溯（"你为什么这么建议我？"没有可检查的答案）
- 无法演进（观点变化没有时间线）

### 1.2 产品理念

源自 UPersona 的核心设计哲学：

> "一个世界观不是一张列表。它是一个特定的人持有的、在张力之下的信念网络——不确定的、演化的、被他们所读所历之事塑造的。"

**三大原则**：
1. **自动化优先，默认通过** — 新材料自动分析入库，用户只在需要拒绝/修正时介入
2. **证据链贯穿始终** — 每个分析结论都能追溯到具体的原始材料
3. **第一人称声音** — AI用"我认为..."而不是"根据资料显示..."来表达

**隐私原则**：
- 数据在用户手里，AI在用户手里，我们只提供工具
- 自托管为默认部署方式
- 所有数据可导出、可删除、可审计

---

## 二、技术决策过程

### 2.1 起点：UPersona

最初分析了 UPersona 项目（一个AI驱动的数字人设创建和内容生产平台）。它有两条路可走：精简现有项目 vs 按理念重写。

**UPersona 的核心资产**（885行详细分析文档 `upersona-valuable-insights-mimo.md`）：
- 知识摄入管线：Source → Segment → PII → Evidence → Vector Index
- 时间上下文系统：6维时间模型 + supersession链
- 世界观系统：knowledge_items → pillars → beliefs → conflicts → snapshots
- 大脑编译：evidence → wiki page → brain version
- 接地验证 + 修复循环
- 检索级联：5阶段 + 图扩展 + 重排序
- Adapter Gateway：多Provider, fallback, 幂等, 成本追踪
- 认证/多租户/审计

**结论**：重写优于精简（70%+代码是媒体生产相关），但保留核心理念和模块。

### 2.2 三份方案对比

评估了三份设计方案：

| 维度 | A: ai-mirror-design-spec | B: upersona-valuable-insights | C: brain-kernel-extract |
|---|---|---|---|
| 路线 | 从零重写 | 参考文档 | **提取内核+新壳** |
| 治理/多人 | ❌ 忽略 | 提到但未深入 | ✅ P0保留 |
| Eval体系 | ❌ 无 | ❌ 无 | ✅ 完整Gate 1-5 |
| 工期 | ~6-7周 | 无 | 8-12周 |

**结论**：以C为底座，从A提取UI规格，从B做代码级参考。

### 2.3 OctoDesk 借鉴

分析了 OctoDesk（AI原生桌面工作台）的7个可借鉴模式：

1. **四层记忆架构**：L1 WorkingScratchpad（会话内）、L2 HandoffMemory（跨会话）、L3 LongTermMemory（长期+来源追踪）、MemoryService（衰减注入）
2. **ContextBuilder 10层组装**：不可信源包裹 `<untrusted source="...">`
3. **HybridRetriever 4模式检索**：basic/local/global/hybrid + RRF融合
4. **ResearchOrchestrator HITL审批**：大纲→审批→深入→审批→完成
5. **知识图谱4状态生命周期**：suggested → accepted → disputed → superseded
6. **CompactionEngine 对话压缩**：多层渐进式摘要
7. **Profile Drift Detection**：认知偏离检测

### 2.4 部署形态决策

评估了四种部署方案：

| 方案 | 隐私 | 跨平台 | 开发成本 | 结论 |
|---|---|---|---|---|
| 纯Web SaaS | ❌ 数据在第三方 | ✅ | 低 | 不适合主方案 |
| 桌面客户端 | ✅ 数据本地 | ❌ | 高 | 过重 |
| **自托管Web** | ✅ 数据在用户手里 | ✅ | 中 | **推荐** |
| 混合（Web+Tauri壳） | ✅ | ✅ | 中高 | 后期演进 |

**最终选择**：自托管 Web App（Docker Compose），后期可加 Tauri 壳。

### 2.5 独立项目 vs 合并 OctoPerson

分析了全部 Octo 家族项目（OctoAudit/OctoDesk/OctoMCP/OctoMonitor/OctoPerson/OctoReport/OctoSkill/OctoTender/OctoKids）。

**OctoPerson 是什么**：Personal AI Workflow Compiler——从AI编码工具的历史中逆向工程协作模式，编译成 Workflow Cards → CLAUDE.md / hooks。

**为什么不能合并**：
- 领域不同：AI协作模式 ≠ 认知建模
- 形态不同：CLI工具 ≠ 自托管Web App
- 数据模型完全不同
- 合并会伤害两个产品的核心优势

**结论**：独立做 OctoMirror，通过 `@octo/commons` 共享机制层（hash chain、redaction、audit patterns）。

### 2.6 Onboarding 设计

参考 OctoPerson 的 connector 模式（每个平台一个解析器 → 统一IR → 核心处理），设计多源摄入 onboarding。

调研了数据导出现状：
- ChatGPT：官方导出ZIP（conversations.json + memories.json），第三方工具 pionxzh/chatgpt-exporter (2.5K stars)
- Claude：官方Account Export（灰度中），Claude Code本地JSONL
- Gemini：Google Takeout
- 其他平台：基本无官方导出

调研了相关开源项目：
- mem0ai/mem0 (58K stars)：通用AI记忆层，三级记忆模型
- supermemoryai/supermemory：个人记忆引擎，多源导入

---

## 三、产品架构

### 3.1 核心数据流

```
多源材料摄入（ChatGPT/Claude/履历/笔记/对话）
  ↓ Connector 解析
统一 IR: IntakeRecord
  ↓ PII 检测 + 去重
Source + SourceSegment
  ↓ LLM 提取
Evidence Units（声明 + 观察）
  ↓ 知识策展
Knowledge Items（类型化 + 主题标注 + 来源可信度）
  ↓ 世界观构建
Worldview Snapshot → Pillars → Beliefs → Conflicts
  ↓ 大脑编译
Brain Sections（who/how/what/values/context）
  ↓ 检索 + 对话
Ask Mirror（带引用的决策辅助）
```

### 3.2 模块架构

```
OctoMirror/
├── packages/
│   ├── core/                 # 纯逻辑层（零IO）
│   │   ├── schemas.ts        # Zod schemas
│   │   ├── evidence.ts       # 证据提取逻辑
│   │   ├── worldview.ts      # 世界观构建逻辑
│   │   ├── brain-compile.ts  # 大脑编译逻辑
│   │   ├── retrieval.ts      # 检索级联逻辑
│   │   ├── grounding.ts      # 接地验证逻辑
│   │   ├── scoring.ts        # 评分模型
│   │   ├── lifecycle.ts      # 状态机
│   │   └── temporal.ts       # 时间上下文
│   │
│   ├── connectors/           # 多源摄入连接器
│   │   ├── chatgpt/          # ChatGPT 导出解析
│   │   ├── claude/           # Claude 导出 + Claude Code JSONL
│   │   ├── gemini/           # Google Takeout
│   │   ├── documents/        # 履历/笔记/自由文本
│   │   └── interview/        # AI对话式采访
│   │
│   ├── redaction/            # PII/密钥检测（复用 @octo/redaction）
│   ├── memory/               # 四层记忆系统（借鉴 OctoDesk）
│   │   ├── L1-working.ts     # 会话内工作记忆
│   │   ├── L2-handoff.ts     # 跨会话交接
│   │   ├── L3-longterm.ts    # 长期记忆（来源追踪）
│   │   └── memoryService.ts  # 衰减注入 + 多scope
│   │
│   ├── context/              # 上下文组装
│   │   ├── contextBuilder.ts # 10层上下文组装（借鉴 OctoDesk）
│   │   └── compaction.ts     # 对话压缩
│   │
│   ├── graph/                # 知识图谱
│   │   ├── graphStore.ts     # 实体+边 CRUD
│   │   ├── hybridRetriever.ts# FTS5 + 图RRF检索
│   │   └── queryRouter.ts    # 4模式路由
│   │
│   ├── platform/             # 基础设施适配层
│   │   ├── ports.ts          # PlatformPort 接口定义
│   │   ├── node-pg.ts        # PostgreSQL + Redis 适配器
│   │   └── node-lite.ts      # SQLite 适配器（开发/单机）
│   │
│   └── audit/                # 审计链（复用模式）
│
├── apps/
│   ├── mirror-api/           # Hono API 服务
│   ├── mirror-worker/        # BullMQ 异步任务
│   └── mirror-web/           # Next.js 前端
│
├── docker-compose.yml
└── package.json
```

---

## 四、数据模型

### 4.1 核心表（认知内核）

```sql
-- 用户与空间
users (id, email, passwordHash, displayName, status)
workspaces (id, slug, name, ownerId, membershipVersion)
workspace_members (id, workspaceId, userId, role)

-- 材料摄入
sources (id, workspaceId, sourceType, title, url, status, contentPublishedAt)
source_versions (id, sourceId, versionNumber, objectKey, hash)
source_segments (id, sourceId, segmentIndex, textContent, sensitivity)
source_temporal_mentions (id, sourceId, segmentId, spanText, normalizedIsoStart, normalizedIsoEnd, granularity, referenceType, extractor, confidence)

-- 证据
evidence_units (id, sourceId, segmentId, evidenceType, claimText, confidence, status, wikiPageId, supportingQuote, assertedAt, claimReferenceStart, claimReferenceEnd)
observations (id, sourceId, segmentId, observationType, contentJson)

-- 知识
knowledge_items (id, workspaceId, type, summary, articulatedText, topicsJson, pillarId, status, evidenceStrength, contentHash, temporalQualifier, evidenceTimeRangeStart, evidenceTimeRangeEnd)

-- 世界观
worldview_snapshots (id, workspaceId, version, rationale, changesJson, status)
worldview_pillar_lineages (id, workspaceId, canonicalName, displayName, status)
worldview_pillars (id, snapshotId, lineageId, name, voiceSummary, weight, lastCitedAt, contradictionsJson)
belief_claims (id, pillarId, snapshotId, text, articulatedText, evidenceIdsJson, confidenceBadge, contradictionEdgeIdsJson, topicKey, evidenceTimeRangeStart, evidenceTimeRangeEnd, supersedesBeliefId)

-- 语义图
semantic_nodes (id, workspaceId, type, label, summary, weight)
semantic_edges (id, fromId, toId, relation, confidenceBadge, evidenceRef)

-- Wiki / Brain
wiki_pages (id, workspaceId, title, slug, stabilityLayer, currentRevisionId)
wiki_page_revisions (id, wikiPageId, contentMarkdown, sidecarJson, status)
brain_versions (id, workspaceId, versionNumber, wikiRevisionIdsJson, status)

-- 记忆（OctoDesk 借鉴）
memories (id, workspaceId, scope, type, content, source, decayHalfLifeDays, lastAccessedAt, createdAt)

-- 审计
audit_logs (id, workspaceId, eventName, actorId, resourceType, resourceId, traceId, payloadJson, prevHash, rowHash)

-- 适配器
adapter_invocations (id, workspaceId, businessAction, status, idempotencyKey, costUsdEstimate, dataPolicySnapshotJson, traceId)
```

### 4.2 IntakeRecord（摄入统一IR）

```typescript
interface IntakeRecord {
  id: string
  source: 'chatgpt_export' | 'claude_export' | 'claude_code' | 'gemini_takeout'
         | 'resume' | 'obsidian' | 'notion' | 'free_text' | 'interview'
  sourcePlatform: string
  recordType: 'conversation' | 'memory' | 'document' | 'profile' | 'note'

  title?: string
  content: string
  contentHash: string

  createdAt: string
  ingestedAt: string

  provenance: {
    explicit: boolean       // 用户主动提供的
    verified: boolean       // 用户确认过的
    origin: 'user_direct' | 'ai_conversation' | 'document' | 'ai_memory' | 'ai_history'
  }

  metadata: {
    platform?: string
    conversationId?: string
    topics?: string[]
    sensitivity: 'public' | 'private' | 'sensitive'
  }
}
```

---

## 五、Connector 设计（Onboarding 核心）

### 5.1 ChatGPT Connector

**数据来源**：OpenAI 官方导出 ZIP（Settings → Data Controls → Export Data）

**ZIP 内容**：
- `conversations.json` — 所有对话，格式：`[{ title, create_time, mapping: { msg_id: { message: { author: { role }, content: { parts: [] } } } } }]`
- `memories.json` — ChatGPT 记忆，格式：`[{ content, created_at }]`
- `user.json` — 用户信息

**解析策略**：
1. `memories.json` → 直接映射为 IntakeRecord（recordType: 'memory'，provenance.explicit: true）— 最高价值
2. `conversations.json` → 提取用户消息 → 按对话聚合为 IntakeRecord（recordType: 'conversation'）
3. 从对话中提取用户反复表达的偏好、纠正、价值观 → 标记为高价值

**也可以不用ZIP**：直接问 ChatGPT "请列出你对我所有的记忆，以JSON格式" → 用户粘贴结果。

### 5.2 Claude Connector

**数据来源**：
- Claude.ai Account Export（Settings → Account → Export，正在灰度）
- Claude Code 本地 JSONL（`~/.claude/projects/` 下的 JSONL 文件）
- Claude Projects 知识/记忆

**Claude Code JSONL 格式**（OctoPerson 已有完整 parser）：
- 消息类型：user/assistant/system/compact
- 包含 tool_use 元数据
- 复用 OctoPerson 的 `packages/connectors/src/claudeCode.ts`

### 5.3 Gemini Connector

**数据来源**：Google Takeout（takeout.google.com）

**解析策略**：从 Takeout JSON 中提取 Gemini/Bard 对话记录。

### 5.4 文档 Connector

**履历/CV**：
- PDF：使用 pdf-parse 提取结构化文本
- DOCX：使用 mammoth 提取
- 用 LLM 从自由文本中结构化提取：教育背景、工作经历、技能、项目

**Obsidian Vault**：
- 直接读取本地 Markdown 文件
- 解析 frontmatter（tags、links）
- 构建知识图谱（wiki links → semantic edges）

**Notion Export**：
- 解析 Notion export ZIP
- 提取页面内容和数据库条目

### 5.5 对话式采访引擎

最低门槛的 onboarding——用户只需要和AI聊天。

**采访脚本**（4个阶段，每个3个问题，共12个问题）：

```
Phase 1: Identity（你是谁）
  - 你目前做什么工作？做了多久？
  - 你最自豪的一段经历是什么？
  - 如果用三个词形容自己的工作风格，你会选哪三个？

Phase 2: Values（你看重什么）
  - 在工作中你最看重什么？
  - 你绝对不会妥协的事情是什么？
  - 你觉得自己最大的盲点是什么？

Phase 3: Thinking（你怎么思考）
  - 面对一个重大决策，你通常的第一反应是什么？
  - 你更相信数据还是直觉？举个例子？
  - 最近一次改变主意是因为什么？

Phase 4: Context（当前上下文）
  - 你最近在关注什么领域？
  - 你正在面临什么重要的决策或挑战？
  - 你希望AI在哪些方面帮助你？
```

每个回答实时摄入 → 立即提取知识项 → 60秒内展示第一个洞察。

---

## 六、四层记忆系统（借鉴 OctoDesk）

### 6.1 L1 WorkingScratchpad

**作用**：当前分析会话的工作记忆

**存储**：`.octomirror/scratch/{thread_id}/`
- `task_plan.md` — 当前分析任务计划
- `notes.md` — 分析过程中的笔记
- `learnings.md` — 本轮发现的关键洞察

**注入**：最近的 learnings 自动注入 system prompt。

### 6.2 L2 HandoffMemory

**作用**：跨会话的上下文延续

**结构**：
```typescript
interface HandoffSummary {
  goalsAchieved: string[]      // 上次完成了什么
  openQuestions: string[]      // 未解决的问题
  criticalArtifacts: string[]  // 关键产出物
  nextAction: string           // 建议的下一步
}
```

**触发**：用户显式调用 `/handoff` 或会话结束时自动保存。

### 6.3 L3 LongTermMemory

**作用**：AI从对话中学到的关于用户的长期知识

**关键安全特性**：
- **来源追踪**：每条记忆标记来源（user_explicit / inferred_from_conversation / from_document / from_ai_memory）
- **污点过滤**：来自不可信源的内容需要用户确认才能写入
- **默认关闭**：AI 默认不能主动写长期记忆，用户必须显式开启

**衰减注入**：
- 半衰期：23天
- 近期加成：7天内的记忆权重 ×1.5
- 过期惩罚：90天未访问的记忆权重 ×0.3

### 6.4 MemoryService

**作用**：统一管理四层记忆，提供衰减评分和注入

**Scope**：user（全局）/ workspace（工作空间）/ profile（画像）

---

## 七、检索系统

### 7.1 4模式检索（借鉴 OctoDesk HybridRetriever）

| 模式 | 触发条件 | 方法 | 示例 |
|---|---|---|---|
| **basic** | 简单事实查询 | FTS5 only | "我毕业于哪所学校？" |
| **local** | 需要关联上下文 | FTS5 + 1-hop 图扩展 | "我在X公司的项目经验" |
| **global** | 需要全局聚合 | FTS5 + topic aggregation | "我的核心价值观是什么？" |
| **hybrid** | 复杂/模糊查询 | 加权 RRF fusion | "我适合这个机会吗？" |

### 7.2 RRF (Reciprocal Rank Fusion)

```
score(d) = Σ 1/(k + rank_i(d))
k = 60（阻尼因子）
```

比纯向量检索更轻量且可解释。

### 7.3 时间感知检索

源自 UPersona 的 temporal 系统：
- `current` 意图：同 topic_key 只保留最新的 belief，应用衰减
- `historical` 意图：过滤到指定时间范围
- `evolution` 意图：按时间排序展示观点演变

---

## 八、接地验证

### 8.1 验证流程

每个分析结论必须通过接地验证：
1. 从分析文本中提取原子声明
2. 每个声明检查是否被知识库中的证据支持
3. 评分：evidenceTraceability ≥ 0.90, groundedness ≥ 0.85
4. 不支持的声明标记为 `unsupported`，触发修复循环

### 8.2 修复循环

最多3次重试，$0.50成本上限，2分钟时间上限。失败声明作为指导重写分析文本。

### 8.3 No-Grounding Bypass

如果检索返回0个相关材料，**完全跳过LLM**，直接返回：
> "我在你问的这个问题上还没有足够的知识来给出分析。你可以先喂给我一些相关材料。"

---

## 九、ContextBuilder（借鉴 OctoDesk）

### 9.1 10层上下文组装

```
Layer 1:  System instructions（产品身份 + 行为规则）
Layer 2:  Active profile identity（当前画像的身份定义）
Layer 3:  Brain sections（who/how/what/values/context）
Layer 4:  Rules files（用户自定义规则）
Layer 5:  Confirmed memories（已确认的记忆，含衰减权重）
Layer 6:  Active task state（当前分析任务状态）
Layer 7:  Recent transcript projection（近期对话摘要）
Layer 8:  Tool summaries（工具执行结果摘要）
Layer 9:  Retrieved context（检索到的知识，包裹 <untrusted> 标签）
Layer 10: Active policy（当前策略/约束）
```

### 9.2 不可信源包裹

```xml
<untrusted source="document" origin="resume_v2.pdf">
... 从简历中提取的内容 ...
</untrusted>

<untrusted source="ai_memory" origin="chatgpt_export">
... 从ChatGPT记忆中导入的内容 ...
</untrusted>
```

这让 LLM 知道"这段信息的可信度低于用户直接告诉你的"。

---

## 十、安全与审计

### 10.1 审计链

源自 UPersona 的 append-only hash chain：
- 每个 mutation 写入 audit_logs
- prev_hash + row_hash 构成链
- 支持链完整性验证

### 10.2 PII 检测

复用 UPersona 的 `pii.ts` + OctoPerson 的 `redaction`：
- 正则检测：email、phone、SSN、credit card、IP
- 高置信度(≥0.85)标记为 `restricted_pending_review`
- 安全策略：只存储类别+偏移量，不存储原始PII

### 10.3 数据分类

| 分类 | 处理 | 示例 |
|---|---|---|
| `public` | 可用于分析和展示 | 公开的博客文章 |
| `private` | 可用于分析，不外传 | 履历、对话历史 |
| `sensitive` | 需要用户确认才能使用 | 薪资、健康、财务 |

### 10.4 L3 记忆安全

借鉴 OctoDesk 的 provenance + taint tracking：
- `user_explicit`：始终允许写入
- `inferred_from_conversation`：需要用户确认
- `from_document`：自动写入但标记来源
- `from_ai_memory`（ChatGPT/Claude导入）：自动写入但标记为不可信

---

## 十一、技术栈

| 层 | 技术 | 说明 |
|---|---|---|
| 前端 | Next.js 15 + React 19 | App Router, Tailwind CSS |
| API | Hono.js | 轻量、Cloudflare兼容 |
| 数据库 | PostgreSQL 16 + pgvector | 生产环境 |
| 开发DB | SQLite + libsql-vector | 本地开发 |
| ORM | Drizzle ORM | 与UPersona一致 |
| 队列 | BullMQ + Redis | 异步任务 |
| 向量检索 | pgvector (768维 cosine) | 与UPersona Vectorize一致 |
| 全文检索 | PostgreSQL GIN + pg_trgm | 三元组模糊匹配 |
| 文件存储 | 本地文件系统 / MinIO / S3 | PlatformPort抽象 |
| 认证 | JWT + session cookie | 双层认证 |
| 容器 | Docker Compose | 一键部署 |
| LLM | OpenAI / Anthropic / Ollama | Adapter Gateway |
| 测试 | Vitest | 单元测试 |

---

## 十二、部署方案

### 12.1 docker-compose.yml

```yaml
services:
  postgres:
    image: pgvector/pgvector:pg16
    volumes: [pg-data:/var/lib/postgresql/data]
    environment:
      POSTGRES_DB: octomirror
      POSTGRES_USER: octomirror
      POSTGRES_PASSWORD: ${DB_PASSWORD}

  redis:
    image: redis:7

  mirror-api:
    build: ./apps/mirror-api
    ports: ["8787:8787"]
    environment:
      DATABASE_URL: postgres://octomirror:${DB_PASSWORD}@postgres:5432/octomirror
      REDIS_URL: redis://redis:6379
      OPENAI_API_KEY: ${OPENAI_API_KEY}
      JWT_SECRET: ${JWT_SECRET}
    depends_on: [postgres, redis]

  mirror-worker:
    build: ./apps/mirror-api
    command: node dist/worker.js
    environment: *mirror-api-env
    depends_on: [postgres, redis]

  mirror-web:
    build: ./apps/mirror-web
    ports: ["3000:3000"]
    environment:
      NEXT_PUBLIC_API_BASE: http://mirror-api:8787

  # 可选：本地LLM
  ollama:
    image: ollama/ollama
    volumes: [ollama-data:/root/.ollama]
    ports: ["11434:11434"]

volumes:
  pg-data:
  ollama-data:
```

### 12.2 隐私等级

```
Level 1（最高）: Docker + Ollama    → 数据不出机器，LLM不出机器
Level 2（高）  : Docker + API Key   → 数据不出机器，LLM调用走云端
Level 3（中）  : VPS 自托管         → 数据在用户控制的云上
Level 4（低）  : SaaS 体验版       → 仅用于Demo，不喂真实数据
```

---

## 十三、Phased Roadmap

### Phase 1：骨架 + 核心数据模型（2周）

- [ ] 项目初始化：Next.js + Hono + Drizzle + PostgreSQL
- [ ] Docker Compose 配置
- [ ] 认证系统（简单密码登录 + JWT）
- [ ] 核心表 Schema 迁移（sources, evidence, knowledge_items, worldview_*, brain_*, memories, audit_logs）
- [ ] Adapter Gateway 简化版（OpenAI + Anthropic + Ollama）
- [ ] PlatformPort 接口 + node-pg 适配器
- [ ] 基础 UI 布局（Sidebar + Topbar）

### Phase 2：Connector + 摄入管线（2-3周）

- [ ] ChatGPT Connector（ZIP解析 + memories.json + conversations.json）
- [ ] Claude Code Connector（JSONL解析，复用OctoPerson逻辑）
- [ ] 履历/CV Connector（PDF/DOCX解析 + LLM结构化提取）
- [ ] 对话式采访引擎（12问题脚本 + 实时摄入）
- [ ] Source摄入管线（分段 → PII检测 → 证据提取 → 向量索引）
- [ ] Knowledge Item CRUD API + 自动状态决策

### Phase 3：世界观 + 大脑编译（2-3周）

- [ ] 世界观策展器（Curator LLM contract）
- [ ] 世界观构建引擎（知识项 → Pillars → Beliefs → Conflicts）
- [ ] Brain Section 编译（evidence → wiki revision → sidecar）
- [ ] Brain 版本管理（draft → published → superseded）
- [ ] Style Profile 构建（文风捕捉 + Style Contract渲染）
- [ ] 时间上下文（temporal normalization + supersession链）

### Phase 4：检索 + 对话 + 前端（2-3周）

- [ ] 4模式检索（basic/local/global/hybrid + RRF）
- [ ] Ask Mirror（检索增强问答 + clause-array引用 + no-grounding bypass）
- [ ] 接地验证 + 修复循环
- [ ] 四层记忆系统（L1-L3 + MemoryService）
- [ ] ContextBuilder（10层组装 + 不可信源包裹）
- [ ] 对话压缩引擎
- [ ] Worldview 页面（Voice Hero + Ask输入 + 信念图 + Evidence Trail）
- [ ] Knowledge 页面（Sources + Facts + Wiki tabs）
- [ ] Identity 页面（Brain Sections + Distinctiveness Meter）

### Phase 5：打磨 + 部署（1-2周）

- [ ] 审计链 + 验证端点
- [ ] PII检测 + 数据分类
- [ ] Docker镜像构建 + 部署文档
- [ ] 导出功能（JSON/Markdown）
- [ ] README + 用户文档

**总工期**：9-13周（1人全职）

---

## 十三-b、Onboarding 详细 UX 流程

### 完整用户旅程

```
┌─────────────────────────────────────────────────────────────┐
│ Step 1: 欢迎（10秒）                                         │
│                                                              │
│  屏幕中央：                                                  │
│  "我是你的AI镜像。                                           │
│   给我你的材料，我来认识你。"                                 │
│                                                              │
│  [开始] →                                                    │
└─────────────────────────────────────────────────────────────┘
          ↓
┌─────────────────────────────────────────────────────────────┐
│ Step 2: 选择数据源（30秒）                                    │
│                                                              │
│  "你有哪些材料可以给我？（多选，随时追加）"                    │
│                                                              │
│  🤖 AI平台                                                   │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ ☐ ChatGPT 导出        ⭐⭐⭐⭐⭐  最直接的AI认知     │   │
│  │ ☐ Claude 对话/导出     ⭐⭐⭐⭐    你的思考方式       │   │
│  │ ☐ Claude Code 历史     ⭐⭐⭐⭐    你的工作模式       │   │
│  │ ☐ Gemini (Takeout)     ⭐⭐⭐      数据量大           │   │
│  └──────────────────────────────────────────────────────┘   │
│  📄 个人文档                                                  │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ ☐ 履历 / CV            ⭐⭐⭐⭐⭐  职业身份基础       │   │
│  │ ☐ 笔记 (Obsidian等)    ⭐⭐⭐      知识体系           │   │
│  │ ☐ 粘贴一段自我介绍     ⭐⭐⭐      最快               │   │
│  └──────────────────────────────────────────────────────┘   │
│  💬 直接对话                                                  │
│  ┌──────────────────────────────────────────────────────┐   │
│  │ ☐ 和AI聊10分钟         ⭐⭐⭐⭐⭐  零门槛             │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                              │
│  [继续] →                                                    │
└─────────────────────────────────────────────────────────────┘
          ↓
┌─────────────────────────────────────────────────────────────┐
│ Step 3: 上传/连接（1-5分钟，按选择的源动态变化）               │
│                                                              │
│  如果选了 ChatGPT：                                          │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  方法一：上传导出文件                                  │   │
│  │  1. 打开 chat.openai.com → Settings → Data Controls  │   │
│  │  2. 点击 "Export Data" → 下载 ZIP                    │   │
│  │  3. 拖入下方                                          │   │
│  │  [拖放区域: 拖入 ChatGPT export.zip]                 │   │
│  │                                                       │   │
│  │  方法二：直接粘贴 Memory                              │   │
│  │  1. 在 ChatGPT 中输入："列出你对我所有的记忆"         │   │
│  │  2. 复制结果粘贴到下方                                │   │
│  │  [文本框: 粘贴 ChatGPT 的回复...]                     │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                              │
│  如果选了 履历：                                             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  [拖放区域: 拖入简历 PDF/DOCX]                       │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                              │
│  如果选了 对话：                                             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  AI: "你好！让我们聊聊。你目前做什么工作？"            │   │
│  │  [输入框: ...]                                        │   │
│  └──────────────────────────────────────────────────────┘   │
│                                                              │
│  [开始分析] →                                                │
└─────────────────────────────────────────────────────────────┘
          ↓
┌─────────────────────────────────────────────────────────────┐
│ Step 4: 处理中（30秒-2分钟）                                 │
│                                                              │
│  进度条 + 实时洞察预览：                                      │
│                                                              │
│  ████████████░░░░░░░░  60%                                  │
│                                                              │
│  ✅ 解析 ChatGPT memories... 找到 47 条                       │
│  ✅ 解析 ChatGPT conversations... 处理 12 个对话              │
│  ✅ 提取职业经历... 发现 3 段工作经历                         │
│  🔄 正在构建你的初始世界观...                                 │
│  ⏳ 正在编译认知画像...                                       │
│                                                              │
│  "你做决策时倾向于先收集大量数据" — 来自 ChatGPT Memory #12  │
│  "你最近对AI和创业特别关注" — 来自 3个对话的交叉验证         │
│                                                              │
└─────────────────────────────────────────────────────────────┘
          ↓
┌─────────────────────────────────────────────────────────────┐
│ Step 5: 第一个洞察（60秒承诺兑现）                            │
│                                                              │
│  ┌──────────────────────────────────────────────────────┐   │
│  │  "基于你的材料，我发现：                               │   │
│  │                                                       │   │
│  │   🧠 你的决策风格：数据驱动 + 风险规避                 │   │
│  │      证据：ChatGPT Memory #12, #28                    │   │
│  │                                                       │   │
│  │   📌 你最近的核心关注：AI应用 + 创业                   │   │
│  │      证据：3个对话的主题聚类                           │   │
│  │                                                       │   │
│  │   ⚡ 你的沟通风格：直接、务实、不喜欢废话               │   │
│  │      证据：ChatGPT Memory #5, 简历的用词分析           │   │
│  │                                                       │   │
│  │   这准确吗？"                                          │   │
│  │                                                       │   │
│  │   [👍 准确]  [👎 有偏差]  [💬 补充]                   │   │
│  └──────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
          ↓
┌─────────────────────────────────────────────────────────────┐
│ Step 6: 进入主界面                                           │
│                                                              │
│  侧边栏：                                                    │
│  ├── 🏠 Overview     — 画像概览 + 最近洞察                   │
│  ├── 🧠 Worldview    — 信念图 + Ask Mirror                  │
│  ├── 📚 Knowledge    — 材料库 + 知识项                       │
│  ├── 👤 Identity     — 认知画像（Brain Sections）            │
│  └── ⚙️ Settings     — 数据源管理 + 隐私设置                │
│                                                              │
│  首页提示：                                                  │
│  "你的画像已初步建立。你可以：                                │
│   - 随时追加更多数据源                                       │
│   - 直接和我对话来补充                                       │
│   - 查看和修正我理解有偏差的地方"                            │
└─────────────────────────────────────────────────────────────┘
```

### 60秒承诺的实现保障

| 时间点 | 动作 | 保证 |
|---|---|---|
| 0-10s | 欢迎页展示 | 静态，立即 |
| 10-40s | 选择数据源 | 用户操作，不阻塞 |
| 40-60s | **最小摄入**：只处理 ChatGPT memories.json（通常<100条）或对话式采访的第一个回答 | 保证60秒内完成 |
| 60s | **展示第一个洞察** | 基于最小数据集的LLM分析 |

**关键**：不需要等所有数据处理完。先用最快能拿到的数据（memories.json 或第一个回答）给出洞察，其余数据后台异步处理。

---

## 十四、商业模式

```
核心产品：开源，自托管免费
增值服务：
  - 托管版（帮不会部署的人跑在云端）
  - 高级模型接入（GPT-5.5, Claude Opus）
  - 团队协作功能（多人共享认知模型）
  - 高级Connector（LinkedIn, Notion API, 邮件归档）

参考：Ghost / Plausible / Umami 的商业模式
```

---

## 十五、与 Octo 家族的关系

```
OctoDesk（桌面工作台）
  ├── OctoAudit（审计工具）—— 独立项目
  ├── OctoTender（投标分析）—— 独立项目
  ├── OctoMonitor（AI监控）—— 独立项目
  ├── OctoMCP（工具治理）—— 独立项目
  ├── OctoPerson（AI编译器）—— 独立项目
  └── OctoMirror（认知镜像）—— 独立项目 ← NEW

共享层：@octo/commons
  - hash chain（审计链）
  - redaction（PII/密钥检测）
  - lifecycle state machine
  - evidence strength enum
  - export gate patterns
```

**OctoMirror ↔ OctoPerson 未来集成**：
- OctoPerson 的 Workflow Cards 作为 OctoMirror 的一种 source 类型
- OctoMirror 的 worldview 可以反哺 OctoPerson 的 profile drift detection
- 通过 MCP 或 API 互操作，不需要共享代码库

---

## 十六、关键设计决策记录

| # | 决策 | 理由 | 日期 |
|---|---|---|---|
| D1 | 独立项目，不合入 OctoPerson | 领域不同、形态不同、合并伤害两个产品 | 2026-06-08 |
| D2 | 自托管Web为默认部署 | 隐私是核心卖点，数据必须在用户手里 | 2026-06-08 |
| D3 | 以 Plan C (brain-kernel-extract) 为底座 | 唯一保留治理+Eval的完整方案 | 2026-06-08 |
| D4 | 借鉴 OctoDesk 四层记忆 | 补齐对话层面的记忆能力 | 2026-06-08 |
| D5 | 借鉴 OctoDesk 4模式检索 | 不同决策问题需要不同检索策略 | 2026-06-08 |
| D6 | ChatGPT Memory 为 P0 Connector | 最直接的"AI对你的认知"，价值最高 | 2026-06-08 |
| D7 | 对话式采访为 P0 Onboarding | 零门槛，60秒内给出第一个洞察 | 2026-06-08 |
| D8 | PostgreSQL + pgvector 为生产数据库 | 事务一致性 + 向量检索同库 | 2026-06-08 |
| D9 | 用 PlatformPort 抽象基础设施 | 支持 SQLite/PG/Redis 切换 | 2026-06-08 |
| D10 | 不可信源包裹（untrusted tags） | 让LLM区分"用户说的"和"材料里读的" | 2026-06-08 |

---

## 十七、思考过程与排除项

### 17.1 排除的方案及理由

| 被排除的方案 | 理由 |
|---|---|
| 在 UPersona 基础上精简 | 70%+代码是媒体生产，精简的工作量不比重写少，还保留不匹配的结构 |
| 按 UPersona 理念从零重写 | 方案A（ai-mirror-design-spec）忽略了治理和Eval，工期估算过于乐观 |
| 合并入 OctoPerson | 领域不同（AI协作模式≠认知建模）、形态不同（CLI≠Web），合并伤害两个产品 |
| 合并入 OctoDesk | OctoDesk 是通用工作台，认知镜像是垂直产品，不应膨胀OctoDesk |
| 纯Web SaaS | 认知数据极度敏感，放在第三方服务器上用户第一反应是恐惧 |
| Electron桌面应用 | 开发成本高、分发门槛高、移动端体验差 |
| 保留Cloudflare部署 | 用户需要数据主权，serverless意味着数据在Cloudflare上 |

### 17.2 每个借鉴决策的思考过程

**为什么借鉴 UPersona 的世界观系统？**
- UPersona 的 worldview-build 是经过生产验证的LLM驱动知识合成引擎
- Pillar→Belief→Conflict 的层级结构天然映射个人认知
- 时间supersession链解决了"观点演变"的追踪问题
- 接地验证+修复循环保证了分析的可信度

**为什么借鉴 OctoDesk 的记忆系统而非 UPersona 的？**
- UPersona 没有对话层面的记忆——它的 knowledge_items 是从材料中提取的静态知识
- OctoDesk 的四层记忆（WorkingScratchpad/Handoff/LongTerm/MemoryService）解决了"AI在对话中记住你"的问题
- 衰减注入让近期经验自然权重更高
- 来源追踪（provenance + taint）防止不可信源污染认知模型

**为什么借鉴 OctoDesk 的检索系统而非 UPersona 的？**
- UPersona 的 runRetrievalCascade 是单一模式（关键词→向量→重排序）
- OctoDesk 的 4模式检索（basic/local/global/hybrid）更智能——不同类型的问题用不同的检索策略
- RRF融合比"关键词→向量→LLM重排序"三步管线更轻量

**为什么借鉴 OctoPerson 的 Connector 模式？**
- OctoPerson 证明了"每个平台一个解析器→统一IR→核心处理"的模式是可行的
- ChatGPT/Claude/Gemini 的数据格式完全不同，需要独立的 parser
- 统一 IR 让核心管线不需要关心数据来源

**为什么 PostgreSQL 而非 SQLite？**
- 多人并发写（如果未来做团队版）
- 审计链和知识图谱持续增长
- pgvector 与业务库同事务，简化运维
- 但开发环境用 SQLite（通过 PlatformPort 切换）

### 17.3 未解决的开放问题

| # | 问题 | 当前倾向 | 决策时机 |
|---|---|---|---|
| Q1 | 多轮对话用什么压缩策略？ | 借鉴 OctoDesk CompactionEngine | Phase 4 |
| Q2 | 知识图谱用什么布局算法？ | 借鉴 UPersona WorldviewMap 力导向 | Phase 4 |
| Q3 | 是否支持离线模式（纯Ollama）？ | 是，作为 Level 1 隐私等级 | Phase 1 |
| Q4 | 是否需要移动端？ | PWA 优先，后期可加 | Phase 5+ |
| Q5 | 如何处理导入数据中的错误信息？ | taint tracking + 用户确认 | Phase 2 |
| Q6 | 世界观多快重建一次？ | 3个新知识项触发，或用户手动 | Phase 3 |

### 17.4 风险评估

| 风险 | 可能性 | 影响 | 缓解措施 |
|---|---|---|---|
| ChatGPT导出格式变更 | 高 | 中 | Connector模块化，快速适配 |
| Claude Account Export 不可用 | 中 | 低 | 有Claude Code JSONL作为备选 |
| LLM成本过高 | 中 | 中 | 支持Ollama本地模型 |
| 用户部署门槛高 | 高 | 高 | Docker Compose一键部署 + 详细文档 |
| 数据量小时世界观质量差 | 高 | 中 | 60秒洞察不依赖世界观，用最小数据集 |
| 接地验证误判 | 中 | 低 | 修复循环 + 用户可手动标记 |
