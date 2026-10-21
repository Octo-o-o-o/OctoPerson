# OpenHuman → OctoPerson 借鉴价值报告（诚实修订版 v2）

> 调研对象：开源项目 **OpenHuman**（GitHub `tinyhumansai/openhuman`，官网 tinyhumans.ai）
> 本地副本：`~/WorkSpace/Reference/openhuman`（Tauri v2 + React + Rust core）
> 目标项目：**OctoPerson**（个人 AI 工作方式编译器）`~/WorkSpace/OctoPerson`
> 报告日期：2026-06-16　|　作者：Claude (Opus 4.8)

---

## 修订说明（v1 → v2）

v1 通读了 OpenHuman 全部权威文档 + 真实代码 + 互联网调研，但在「功能借鉴」上**铺得太满**——为了凑借鉴点，把好几个 ROI 不高的东西标成了 P0/P1。

v2 是一次诚实复盘。一句话核心变化：

> **借鉴价值是真的，但比 v1 写的小得多。真金只有一小撮；OpenHuman 对 OctoPerson 最大的用处不是「代码参考库」，是「战略镜子」——它最该改变的是你怎么想，而不是给你一份功能清单。**

v1 的机制拆解（§5）作为事实参考保留在末尾附录，但**借鉴判断以本版为准**。

---

## 1. 一页结论（诚实版）

### 1.1 一个被 v1 轻描淡写的根本事实

OpenHuman 是**常驻 runtime + 记忆产品**；OctoPerson 是**离线编译器**。这两个形状决定了：OpenHuman 大部分工程（记忆树、auto-fetch、heartbeat、沙箱、event bus、in-process core、job 队列 + worker 池 + 租约恢复）解决的都是「**持续多源服务**」的问题——而 OctoPerson **根本没有这些问题**：它一次性跑批、不常驻、不联网抓数据。

所以诚实地讲：**能借的点很少，集中在两三个。** v1 里那一长串 P0/P1，多数是「runtime 形状的东西硬套到 compiler 上」或「你本来就有 / 本来就会做」。

### 1.2 真正的价值在哪（投入产出比排序）

1. **ROI 最高的是 0 行代码的部分**：OpenHuman 用一个数万 star 的真实产品，替你验证了「**编译而非检索**」这条路是对的，并帮你把 **OctoPerson vs OctoMirror** 的边界钉死。这份认知校准免费，且比任何功能都值钱。
2. **真正值得动手的只有「两件半」**：① origin 污染分级；② 把产物渲染成可浏览 Markdown（且要承认它=你 OKF viewer 的同一件事，不是 review UI）；半件：两模型分工思路先记下、等真走 LLM 抽取再用。
3. **明确放弃一批**：OpenHuman/agentmemory exporter、TokenJuice 三层规则、job 队列那套、命令分类/审计/registry 一组——要么你已有、要么形状不匹配、要么靶子没验证。

### 1.3 诚实打分表（对 v1 的重估）

| 借鉴点 | v1 标 | v2 诚实重估 | 一句话原因 |
|---|---|---|---|
| Karpathy「编译而非检索」做定位背书 + 厘清 Octo­Person/OctoMirror 边界 | P2 | **🟢 最高价值** | 零成本，唯一能"改变你怎么想"的点 |
| Origin 污染分级（抽规则时区别对待用户原话/AI输出/粘贴的外部内容） | P2 | **🟢 真有价值（小而准）** | 你的输入恰恰塞满粘贴的网页/报错/邮件 |
| 把产物渲染成可浏览互链 Markdown | 🔴P0「解#4+#5」 | **🟡 中：只解#5，不解#4** | 只读浏览≠review 交互；且与 OKF viewer 重复 |
| 进 LLM 前压缩（TokenJuice 三层规则） | 🔴P0 | **🔵 低：只留原则，砍掉三层规则** | 三层规则是 runtime 多用户特性；你 redaction 已在压缩 |
| 两模型分工（本地初筛+云端精炼） | 🔴P0 | **🟡 中，且有前提** | 你跑批不连续、成本压力小；前提"重用LLM抽取"未验证 |
| lint-pack（找矛盾/孤儿/过时卡） | 🟠P1 | **🟡 真有价值，但是"以后"的事** | 卡片大量累积后才咬人，现在过早 |
| OpenHuman/agentmemory exporter + 互补 demo | 🟠P1 | **🔴 基本砍掉** | early-beta/GPL/可能炒作的移动靶；agentmemory是记忆形状(OctoMirror) |
| distill 工程化（job队列/worker/状态机） | 🟠P1 | **🔵 低：只留内容寻址ID+SQLite** | 完整队列是 runtime 形状；其余你已计划/已有 |
| 命令分类/gate/审计/redact/registry/outcome | 🟡P2 | **🔴 基本砍掉** | 你无运行时执行；redact已有整包；其余是通用工程冒充借鉴 |
| 模型路由 hint 前缀 | 🟡P2 | **🔵 低** | 小便利，无关痛痒 |

> 🟢值得做　🟡有条件/有限度　🔵低优先　🔴放弃

---

## 2. 核心判断：OpenHuman 是一面「战略镜子」

这是 v2 的重心，也是 ROI 最高的部分——**它不要你写代码，要你想清三件事。**

### 2.1 镜子之一：验证了「编译而非检索」的路线

OpenHuman 的内核理念直接引用 Andrej Karpathy 的 LLM Wiki / Obsidian workflow，精髓是：

> **别用 vector DB/RAG 维护个人知识库，而是让 LLM 把原始资料「编译」成结构化 Markdown wiki。** `raw/`=源码（只读）、`wiki/`=编译产物、`CLAUDE.md`=配置；三操作 **Ingest / Query / Lint**。一句话：「Obsidian is the IDE; the LLM is the programmer; the wiki is the codebase.」

这和 OctoPerson 的「编译器」隐喻是**同一第一性原理的两种应用**：

| Karpathy 概念 | OpenHuman | OctoPerson |
|---|---|---|
| 源码（只读） | 连接的原始数据流 | 人机协作历史 JSONL（history-as-data，永不执行）|
| 编译器 | 记忆树流水线 | distill 流水线（Episode→signal→card）|
| 编译产物 | `wiki/` Markdown vault | `workflow-pack.yaml` + cards/skills/policies |
| Ingest / Query / Lint | auto-fetch / retrieval / 巡检 | scan / trigger-router / **（缺 Lint，见 §3.4）** |

**意义**：你的编译器定位不是孤立的隐喻自嗨——它和当前最火的个人 AI 产品共享同一根第一性原理，且有数万 star 在替它做市场验证。**这是路线正确性的强外部背书，对外讲故事时直接引用，近乎零成本。**

### 2.2 镜子之二：钉死 OctoPerson 与 OctoMirror 的边界

这条尤其重要，因为 OpenHuman 把「记忆」做成了绝对核心（`src/openhuman/` 里 `memory_*` 相关目录有十余个）。对位一看就清楚：

- **OpenHuman 的 `memory_*` 群（记忆树/实体图/关于你的知识）≈ OctoMirror 的地盘**——建模「你是谁/你的世界」。
- **OpenHuman 的 agent harness / skills / routing / autonomy ≈ OctoPerson 输出的消费者**——运行「你怎么和 AI 协作」的协议。

**结论**：那套诱人的记忆树工程，**不是 OctoPerson 该抄的**——它是 OctoMirror 的参考。OctoPerson 一旦开始「记住事实」，就会模糊「编译协作协议」的独特定位。你的蓝图已多次自我提醒「不是 memory 库」——OpenHuman 用一个反例帮你把这条边界看得更清。

### 2.3 镜子之三：把「跨工具导出」的想象空间从 IDE 扩到 runtime

OpenHuman 这类 runtime，它的 skills / `HEARTBEAT.md` / autonomy 配置**全靠手填**。OctoPerson 能从历史**自动编译**出这类协作协议——理论上是强互补。

这个认知值得记下（它扩大了你「跨工具迁移」护城河的想象边界），**但现在不值得动手做 exporter**（理由见 §4）。镜子的价值是「看清方向」，不是「立刻照做」。

---

## 3. 值得做的：两件半

### 3.1 🟢 第一件：Origin 污染分级（小、准、安全相关）

- **借什么**：OpenHuman 的 tainted origin tracking——situation report 含外部数据时限权、拒绝 external-effect 工具。
- **为什么对 OctoPerson 真有价值**：你的输入（CC/Codex transcript）**塞满了粘贴进来的第三方内容**——网页正文、报错信息、别人的邮件、文档片段。你现在的「history-as-data，永不执行」是**二值**保护（防 prompt injection）。但抽**规则**时还有一层风险：把「历史里被粘贴的某段网页文本」误提炼成一条 policy/quality-gate。这是 OpenHuman 真正「提醒」到你的非显然点。
- **怎么落地**：connectors 解析 Event 时打 `origin_trust` 标签（`user-authored` / `ai-generated` / `pasted-external` / `tool-output`）；打分模型对 `pasted-external` 来源的信号显著降权，且默认进 review、永不进自动门禁。
- **成本**：小。和你已有的 `evidence_role`（supporting/counter/failure/override）正交，是「来源可信度」维度，加一个字段 + 打分权重。
- **注意**：这是少数「形状匹配 + 非显然 + 安全相关」的真借鉴。

### 3.2 🟡 第二件：把产物渲染成可浏览 Markdown —— 但要诚实定位

- **借什么**：OpenHuman 把编译产物写成带 frontmatter + 互链（`[[...]]`）的 `.md`，丢进一个文件夹，用 Obsidian 就白嫖了浏览/搜索/图谱 UI。
- **诚实定位（v1 在这里夸大了）**：
  - ✅ 它解决**空白 #5「资产生成了但不可浏览/不可讲解」**——这是真痛点。
  - ❌ 它**不解决空白 #4「Review UI」**。Review 的核心是**交互**（accept/edit/reject/merge/split/scope-down），Obsidian 是**只读浏览**。别把它当 review 方案。
  - ⚠️ 这个想法你 **OKF 研究里已经提了**（静态 viewer）。OpenHuman 的增量只是「Obsidian 给你图谱+搜索免费」。所以**它和 OKF viewer 是同一件事**，应合并成一个里程碑，不是两个。
- **怎么落地**：`octoperson export-vault`（或并进 OKF exporter）——每张 Workflow Card 写成 `cards/<id>.md`（frontmatter 放 trigger/scope/confidence/risk/lifecycle，正文 steps/anti-patterns，底部 `## Evidence` 用 `[[episode-xxx]]` 反链）；卡片间用 `[[...]]` 互链（同源/冲突/override）。再给一个**静态 HTML viewer 兜底**（不强加 Obsidian 依赖——你不知道用户用不用 Obsidian）。
- **成本**：低（cards 本就结构化、evidence 本就有 refs）。但**收益也别高估**：它给的是「浏览/讲解面」，难的 review 交互还得另做。

### 3.3 🟡 半件：两模型分工的思路（先记下，别急做）

- **借什么**：Subconscious 的「本地 Ollama 批量评估 + 只在需要时升级云端」。
- **为什么只算半件**：
  - 模式本身对，但 OpenHuman 需要它是因为**每 5 分钟连续跑、成本敏感**；OctoPerson **一次性跑批**，跑一遍强模型的成本压力小得多。
  - 更关键：整件事的**前提是「你决定重度用 LLM 抽取」——而这个决定你自己都还没验证是对的**（你蓝图说抽取质量是「最大未知」，当前主要靠规则）。在没验证 LLM 抽取确实比规则好之前，先优化 LLM 抽取的成本，是优化一个还没确定要走的方向。
- **建议**：**先验证「LLM 抽取 vs 规则抽取」哪个真的提质**（用一小批历史做 A/B）。**如果**确认要走 LLM，**再**采用「本地廉价初筛 + 云端只精炼高价值/冲突候选」——那时它是个合理的成本结构，但仍是「标准做法」，不是 OpenHuman 的独家启发。

### 3.4 🟡 备选（以后）：Karpathy 的 Lint 语义做成 `lint-pack`

不列进「两件半」，因为是**以后的问题**。但记下：你的 `linter` 现在只做导出前安全检查，缺一个面向整个资产库的**健康巡检**（矛盾对 / evidence 全失效的孤儿卡 / 指向已删项目的过时卡 / 该晋级降级的生命周期）。等卡片跨长期大量累积后值得做；现在抽取质量都没站稳，做巡检官是过早优化。

---

## 4. 明确放弃的（及原因）

诚实地把这些从 v1 的清单里划掉，避免「为借鉴而借鉴」：

1. **OpenHuman / agentmemory exporter + 互补 demo** —— v1 最投机的一条。OpenHuman 是 early-beta、GPL、star 可能是炒作尖峰的**移动靶**，给它建 exporter 是赌它的格式和采用率；agentmemory 是**记忆形状（remember/recall）**，是 OctoMirror 的目标不是你的；demo 是营销不是核心价值。**等它的格式稳定、采用率被验证再说。**
2. **TokenJuice 三层 JSON 规则** —— 三层（builtin/user/project）是给**持续运行、多工具、多用户**的 runtime 用的。你跑批、自己控管线，固定一套好压缩就够，不需要用户丢 JSON 调参。况且你 `redaction` 包**已经在做** tool_result 压缩。剩下的只是一句原则「抽取前控 token」——你会自然做到。
3. **distill 完整工程化（job 队列 + worker 池 + 租约恢复 + 状态机）** —— runtime 形状。你只需要「重跑不重复」（内容哈希，你 evidence 链基本已有）和「SQLite/FTS5」（你**本来就计划做**）。完整队列机制是过度工程——v1 自己都写了「别做成 daemon」，这本身就暴露了不匹配。
4. **命令风险分类 + gate_decision + append-only 审计 + redact()** —— 你**没有运行时执行**，「命令该不该跑」的分类套不上你「规则该编译成哪一层」的决策；`redact()` 你**已经有整个包**；审计你有 backup/manifest。这一组是「通用工程习惯冒充 OpenHuman 借鉴」。
5. **模型路由 hint 前缀、canonical module shape、controller registry、RpcOutcome** —— 通用 Rust 工程纪律，不是 OpenHuman 的洞见，且你 `core` 已是纯 DI 库。低优先、可忽略。

---

## 5. 一条反面教材（别学）

OpenHuman 号称 local-first，但**登录、模型路由、web 搜索、OAuth、实时触发都默认走 OpenHuman 托管云**——「私密」主要体现在记忆存储，而非端到端离线。这是它最受质疑的裂缝。

**OctoPerson 的离线 / BYO / 无 daemon 是真差异化，务必守住。** 别为了「功能丰富」引入任何常驻服务或必需云依赖——那会把你最干净的卖点让出去。

另需冷静一点：**OpenHuman 本身是 early-beta、靠 PH/Trending 红利冲到数万 star，真实留存与长期采用未验证。** 把它当「已验证的参考架构」本身就是一个轻微误判——它的理念值得借（因为理念来自 Karpathy、有更广验证），但它的**具体工程选型和热度，不构成「你也该这么做」的理由**。

---

## 6. 最终建议（一句话）

不是「为借鉴而借鉴」完全没有——但**真金只有一小撮**：

> **带走判断力，别带走功能清单。** OpenHuman 最该给你的是三个认知（路线对、边界清、想象空间扩到 runtime）；真正值得动手的只有 origin 污染分级 + 可浏览 markdown（=OKF viewer 同一件事）两件，外加「先验证 LLM 抽取是否值得，再考虑两模型分工」这半件。其余明确放弃。守住离线/编译期的纯度，别学它的托管依赖，也别被它的 star 数带节奏。

---

---

# 附录 A：OpenHuman 是什么（事实参考）

> 以下为 v1 的事实部分，保留供查阅；**借鉴判断以正文 §1–§6 为准**。

## A.1 定位与卖点

README 定位：**"Your Personal AI super intelligence: local memory, managed services where needed."** 核心叙事是「开机即懂你」——从你已在用的 app 拉数据、压缩进本地知识图谱，第一天就给 agent 工作记忆。招牌口号：「Context in minutes, not weeks」「It becomes you, controlled by you」。给 agent 一张脸（Rive 吉祥物 + ElevenLabs 语音 + 能加入 Google Meet）。

八大支柱：UI-first 桌面 + 吉祥物；118+ 集成（Composio）+ 20 分钟 auto-fetch；Memory Tree + Obsidian Wiki；batteries included（搜索/抓取/coder 工具/语音）+ 模型路由 + 一订阅含所有模型；TokenJuice 压缩；messaging channels + 本地加密；可选 agentmemory backend。

## A.2 商业模式与状态

GPL-3 开源 + 托管增值（登录/路由/搜索/OAuth/实时触发走官方云，一份订阅含所有模型，TokenJuice 降本）。2026-05-15 Product Hunt #1 + GitHub Trending 全球 #1；数周冲到数万 star；当前 early beta。

## A.3 赛道坐标

vs **Claude Cowork**（闭源云数字同事）、**OpenClaw**（自托管 headless daemon，~180k star）、**Hermes**（自托管自学技能）。独特性在「UI-first 桌面 + 被动持续摄取 + Karpathy 记忆图谱 + 一订阅托管」的交叉点；最大软肋是 local-first 与托管依赖的张力。

---

# 附录 B：核心机制拆解（事实参考，带真实路径）

> OpenHuman 实际有 130+ 个 domain 目录，记忆相关就十余个，可见「记忆」是其绝对核心。

## B.1 Memory Tree + Obsidian Wiki
`src/openhuman/memory_tree/`、`gitbooks/features/obsidian-wiki/memory-tree.md`。**确定性 bucket-sealed 流水线**（非向量库）：canonicalize → 内容寻址 chunk（≤3k token）→ 落 `.md` → 持久化 → score（信号+embedding+实体）→ 三棵树（source/topic/global）→ retrieval。热路径不调 LLM、单事务、UI 不卡；重活丢后台 worker（默认 3 个）。持久 job 队列（kind: extract/append_buffer/seal/topic_route/digest_daily/flush_stale，带 dedupe key + 重试 + 租约恢复）。Leaf 状态机 `pending→admitted→buffered→sealed`（或 dropped）。落盘 `memory_tree/chunks.db` + `wiki/`。可切 `agentmemory` backend。

## B.2 Auto-fetch + Composio
`src/openhuman/memory_sync/`、`composio/`。一个全局 20 分钟 tick 遍历活跃连接，per-(toolkit,connection) sync_state（cursor/last_sync/dedup/budget）增量同步；错误吞掉、调度永不停；重启从断点恢复。Composio 提供 250+ 应用的 OAuth/刷新。

## B.3 TokenJuice
`src/openhuman/tokenjuice/`（`vincentkoc/tokenjuice` 的 Rust 移植）。三层 JSON 规则（builtin/user/project，后覆盖前），策略含 truncate/dedup/fold/drop-regex/summarize。位置：`tool result → classify→match→reduce → LLM`。文档称「六个月邮件 ingest 从几百刀降到个位数」。

## B.4 Subconscious + Learning + Heartbeat
`src/openhuman/subconscious/`、`learning/`、`heartbeat/`。心跳每几分钟（默认/最小 5 分钟）一 tick：加载到期任务→situation report→本地模型评估（Skip/Act/Escalate）→执行→写活动日志。两模型分工：本地 Ollama 做评估/纯文本执行，云端 agent 做用工具的执行/深推理。审批门仅拦「未请求的写」。Learning：reflection hook + lock-free 环形缓冲 + stability detector 周期/事件驱动重建 user profile。**tainted origin**：situation report 含第三方数据时限权拒 external-effect。

## B.5 Model Routing
`src/openhuman/routing/`。`hint:reasoning/fast/vision/summarize/code` 前缀让任务自描述档位；优先级链 inline→agent 配置→team 配置→archetype hint→default；本地健康检查 graceful degrade。

## B.6 Agent Harness + Skills
`src/openhuman/agent/`、`agent_orchestration/`。一引擎三入口（chat/cron/sub-agent）；ToolDispatcher 抽象支持 Native/XML/P-Format；sub-agent tier（Chat/Reasoning/Worker，防递归爆炸，MAX_SPAWN_DEPTH=3）；超大结果 spawn summarizer 压缩。Skills 运行时已移除（QuickJS 去掉），现元数据化，对齐 Agent Skills 标准。

## B.7 Security / Autonomy
`src/openhuman/security/`、`config/schema/autonomy.rs`。三级自治（readonly/supervised/full）；`classify_command→CommandClass(Read/Write/Network/Install/Destructive)`；`gate_decision→Allow/Prompt/Block`；两路径根 action_dir vs workspace_dir（后者 fail-closed）；沙箱后端探测（Docker>Bubblewrap>Firejail>Landlock>Noop）；OS keychain 凭证；统一 redact()；append-only 审计。

## B.8 工程架构
`src/core/`。In-process core（sidecar 已移除）；canonical module shape（mod/types/store/ops/schemas/tools/bus）；controller registry（`all.rs` 自注册、启动校验）；event bus 双模式（broadcast + native req/resp）；`RpcOutcome<T>` 结构化错误；变更行 ≥80% 覆盖门禁。

---

# 附录 C：来源 / 文件索引 / 待核实

## C.1 来源链接
- 仓库/README：https://github.com/tinyhumansai/openhuman ・ Docs：https://tinyhumans.gitbook.io/openhuman
- Product Hunt：https://www.producthunt.com/products/openhuman ・ Trendshift：https://trendshift.io/repositories/23680
- Karpathy LLM Wiki gist：https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f
- Composio：https://composio.dev/ ・ agentmemory：https://github.com/rohitg00/agentmemory ・ TokenJuice 原项目：https://github.com/vincentkoc/tokenjuice
- 对标：Claude Cowork https://www.anthropic.com/product/claude-cowork ・ OpenClaw（Milvus 解读）・ Hermes https://hermes-agent.org/

## C.2 关键文件（本地 `~/WorkSpace/Reference/openhuman`）
README.md、AGENTS.md；`gitbooks/features/obsidian-wiki/memory-tree.md`、`token-compression.md`、`subconscious.md`、`model-routing/`、`privacy-and-security.md`；`gitbooks/developing/architecture/`（agent-harness/security/memory-tree）；`src/openhuman/{memory_tree,memory_sync,tokenjuice,subconscious,learning,routing,security,agent}/`、`src/core/`。

## C.3 待核实 / 风险
- CEF 是否确为其内嵌浏览器方案：二手来源未独立确认，以仓库代码为准。
- tinyhumans.ai 公司/融资细节：未找到可靠来源。
- star/用户数：爆发增长、时点差异大，取自 README 徽章与早期报道，非实时。
- **OpenHuman 是 early-beta + 热度驱动**：长期采用未验证，勿当「已验证架构」。
- TokenJuice 移植前须核对 `vincentkoc/tokenjuice` 原始 license 与 GPL-3 兼容性（若真要做，但 v2 已建议放弃移植三层规则）。

---

*v2 完。一句话：带走判断力（路线对、边界清、想象空间到 runtime），别带走功能清单。值得做的只有 origin 分级 + 可浏览 markdown 两件，半件是"先验证再考虑两模型分工"，其余放弃。*
