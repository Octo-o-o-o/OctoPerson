# OctoPerson · 个人 AI 工作方式编译器 — 完整立项蓝图

> **文档类型**：完整立项蓝图（需求 → 调研 → 产品 → 技术 → 数据模型 → 版本治理 → 安全 → 路线图 → 商业化 → 来源）
> **撰写**：Claude Opus 4.8（独立重做版，可质疑并修正 ChatGPT v1.3 的结论）
> **日期**：2026-06-04
> **版本**：opus-1.0
> **工作名**：OctoPerson（隶属用户的 Octo 产品系列；最终命名见 §3.1）
> **方法**：基于 ① 用户与 ChatGPT 的 9 轮对话（`ChatHistory/`，沉淀为 v1.3）；② 对用户本机 `~/.claude`、`~/.codex`、`~/.openclaw`、`~/.hermes` 的只读勘探（脱敏）；③ 4 路独立联网核验（Claude Code/Codex 数据结构、OpenClaw/Hermes、竞品全景、学术方法论与安全威胁模型）。
> **立场声明**：本文不是对 v1.3 的复述。凡与 ChatGPT 结论不同处，均在正文标注「⚖️ 独立判断」。所有关键事实尽量给一手来源；用户本机实测标注「📂 实测」；无法核实处标注「未核实」。

---

## 目录

- 第 0 章 结论先行（执行摘要）
- 第 1 章 项目缘起与真实数据实证
- 第 2 章 需求定义
- 第 3 章 定位与差异化（核心独立判断）
- 第 4 章 理论与方法论基础（硬约束来源）
- 第 5 章 产品设计
- 第 6 章 技术架构
- 第 7 章 数据模型
- 第 8 章 版本治理与发布通道
- 第 9 章 隐私与安全威胁模型
- 第 10 章 MVP 与路线图
- 第 11 章 商业化与开源
- 第 12 章 风险、开放问题与下一步
- 第 13 章 完整来源索引
- 第 14 章 复用 Octo 家族既有资产（OctoAudit / UPersona / OctoDesk）
- 附录 A–G（含证据台账 Evidence Ledger）

---

## 第 0 章 结论先行（执行摘要）

### 0.1 一句话定位

> **OctoPerson 是一个「个人 AI 工作方式编译器」（Personal AI Workflow Compiler）：从你长期使用 Claude Code、Codex、OpenClaw、Hermes 等工具的真实历史中，客观反向提炼「以后 AI 应该如何与你协作」——你的工作流、质量门禁、工具分工、自动化边界——并编译成可审查、可迁移、可执行、可回滚、带证据的资产（Profile / Workflow Card / Skill / CLAUDE.md / AGENTS.md / OpenClaw·Hermes workspace 文件 / hooks / policies）。**

它不是又一个 AI 记忆库。它是一个**编译器 + 资产管理系统**：输入是「人和 AI 的真实协作历史」，输出是「能改变 AI 行为的、你拥有的、可迁移的上下文资产」。

### 0.2 我对 ChatGPT v1.3 定位的总判断 ⚖️

ChatGPT 经过 9 轮迭代得到的核心定位（工作流编译器、Workflow Card 为核心单位、evidence-first、review-first、三层控制、版本治理为核心）**方向我认同，且证据充分**。但有几处我要**修正或强化**：

1. **⚖️ 命名要换。** ChatGPT 长期用「Personal AI Workflow Compiler」做定位句很好，但落地产品名建议直接用 **OctoPerson**（见 §3.1）——它是你 Octo 系列的自然延伸，且「Person」精准表达「把『你这个人怎么用 AI』编译出来」。"Workflow Compiler" 留作 slogan。
2. **⚖️ 竞争形势比 v1.3 描述的更紧迫。** v1.3 把竞品停留在 Observational Memory / Letta / Mem0 等「记忆类」项目，**未把两个直接相邻者纳入竞品视野**：`skill-optimizer`（扫 Codex/Claude Code 历史→挖重复模式→候选 Skill）和商业产品 **SpecStory**（保存/索引 AI 编程对话 + 派生 Cursor Rules；用户量/企业客户据其官网、未独立核实——它能证明的是「AI 开发历史/回放有付费意愿」，**不能直接证明 OctoPerson 的商业价值**）。这意味着「从历史挖 skill/规则」本身**已有人在做**；但**没有竞品把「长期个性化偏好提炼 + 跨 Agent 分发 + 可审计证据」作为主产品闭环**——OctoPerson 的护城河放在 v1.3 已想对、相邻者还没做的几件事上：**跨工具迁移 + 证据溯源 + 可审查/可回滚 + 自动生成 hooks/质量门禁 + 三层控制**（见 §3.3）。
3. **⚖️ OpenClaw/Hermes 不是「第二阶段」，对你而言是 MVP 一等公民。** 📂 实测你本机跑着 OpenClaw（18 个命名 agent 流水线）和 Hermes（v0.14.0），并且你**已经自建了 `~/.openclaw/wiki/` 这套带 provenance/confidence/contradictions 的知识编译雏形**。这把「需求是否真实」的问题直接证伪了——你已经在手动做这件事。故 OpenClaw 进入你的 **Private Dogfood MVP**（一等）；但面向外部的 **Public MVP 仍以 CC+Codex 为主线**，OpenClaw/Hermes 走 V1.5——**MVP 双轨**见 §10.1（据 Codex 复审收敛，避免公开产品范围膨胀）。
4. **⚖️ v1.3 的几处技术事实需纠正**（详见 §6.3）：Codex 用户级 skill 路径是 `~/.agents/skills/` 而非 `~/.codex/skills/`；Claude Code hooks 远不止 5–8 个（官方按多组列出、含 PreToolUse 可阻断+改输入与 Stop 等，**未给单一总数，约 29+；早期稿『31』为不准确数字，已据 2026-06 核验更正**）；`CLAUDE_CODE_SKIP_PROMPT_HISTORY` 会禁用全部 transcript 持久化（issue #36091 已「Closed as not planned」，官方现把此当预期行为），不能依赖它做精细隐私开关；Claude/Codex 的 JSONL **官方零 schema 稳定性承诺**，连接器必须做「宽容解析」。
5. **⚖️ 与 DeepSeek 独立规格书交叉校验后（新增，详见 §3.6）**：两份方案架构高度趋同（互相验证），但 DeepSeek **漏掉了最直接的竞品 skill-optimizer/SpecStory**、沿用了上面这些已纠正的技术错误、且**无第一手实机勘探**，也**没有「自适应编译策略」**。本文已吸收它更强的部分（竞品广度、对口论文、Codex 解析坑、分批蒸馏、代码结构），并保留本文独有的真实数据实证与 §5.7 策略选择器。

### 0.3 七个最重要的结论

1. **数据源真实、规模够大、信噪比高，且「稀疏待填」。** 📂 实测：Claude Code 52 个项目 / 1203 个 session / 1.8GB + 4239 条 prompt；Codex 870 个 session / 6.9GB / 横跨 9 个月；OpenClaw 18 个 agent。但你的 OpenClaw `USER.md` 才 20 行、Codex 全局 `AGENTS.md` 是 0 字节空文件——**沉淀空间是真实存在的需求，不是臆想**。
2. **真正的难点不是「总结」，而是「编译」。** 学术界（AWM、ReUseIt、Zep/Graphiti、PersonaMem、VARS）已经证明：从轨迹归纳可复用流程是可行的，但难在**区分长期偏好 vs 一次性指令、全局 vs 项目作用域、处理时效与冲突、用证据背书、防止错误固化**。这正是 OctoPerson 的价值所在，也是 `skill-optimizer` 这类「纯挖掘器」的短板。
3. **核心单位是带证据的 Workflow Card，不是普通 memory。** 每条结论必须可追溯到 session/时间/项目/原话/是否来自你的纠错。这是建立信任、对抗「脑补画像」的唯一办法，也是与所有竞品拉开差距的关键。
4. **必须是「编译器 + 资产管理系统」，不是「一次性总结器」。** 没有生命周期、冲突优先级、上下文预算、导出 Linter、运行反馈、回放评估、版本回滚，提炼得越多越失控。v1.3 把版本治理提为核心，这一点我完全赞同并在 §8 细化。
5. **商业逻辑已被验证，窗口正在收窄。** SpecStory 的企业客户证明了「从历史编译规则」有商业价值；但它绑定 Cursor、输出单一。OctoPerson 的机会在「跨工具 + 输出更丰富 + 个人可拥有可迁移 + 开源底座」；竞争窗口正在收窄，需加快推进。
6. **⚖️ 输出形态本身也要由 AI 决定，且「最小够用」。** 同一条规则，对场景集中、就干一件事的人也许三行全局 `CLAUDE.md` 就够；对场景分散、内容多的人才需要做成 Skill；对反复纠错的人才该做成 hook。**载体不固定，由「使用形态 + 该条特征 + 目标工具能力」共同决定**，并遵循「最小够用、不过度生产」原则（详见新增的 §5.7 编译策略选择器）。这是把工具从「固定套路的生成器」升级为「因人而异的编译器」的关键。
7. **⚖️ 不要从零造——复用 Octo 家族已验证的资产（新增，详见第 14 章）。** 读完你的 OctoAudit / UPersona / OctoDesk 后发现：你的 Octo 家族**已经有一整套生产级、与 OctoPerson 几乎同构的基础设施**——统一的 `assistant-pack` 格式、`audit-core` 式 DI 库、完整的卡片生命周期状态机、evidence_strength/stability_layer/content_hash 数据模型、append-only + hash 链审计、三层导出门禁、`propose→预览diff→确认→apply` 的 review-first 实现、「先存原文异步派生」摄取理念、真实 SKILL/CLAUDE/AGENTS 模板。OctoPerson 应作为家族一等成员**直接复用**，MVP 会因此更快、更一致、更可信。

### 0.4 一句话护城河

> 别人做「从历史里挖 skill」或「给 Cursor 生成 rules」；OctoPerson 做的是**「把你的 AI 协作方式，带着证据、跨所有工具地编译成你自己的、可审查可回滚的资产」**——证据溯源 + 跨工具迁移 + 三层控制（建议/流程/门禁）+ 可回滚版本治理，这四件事在公开资料中暂未见有竞品同时做到。

---

## 第 1 章 项目缘起与真实数据实证

### 1.1 用户痛点（来自 9 轮对话）

你是重度多工具 AI 用户。你在历史里**反复手动**对 AI 说同样的话：

```
先完整阅读，先仔细思考，不要直接改。
先写方案，再写实施计划，再执行。
让 Codex / Claude Code 再 review 一遍。
合并分支前先看 diff。
打包后不要只说 build 成功，要真机测试。
生成文件后给我下载链接。
调研必须有来源，不要编。
没验证不要声称完成。
```

这些不是「偏好」，而是你长期形成的**工作方式 / 操作协议**。问题是：它们散落在上千个 session 里，没有被结构化、证据化、去重、作用域化、版本化，也没有迁移到新工具。你每开一个新项目、每换一个 agent，都要重新教一遍。

而且——**让你自己主动总结，会漏细节，也会脑补**。你需要的是让 AI 客观地从你的真实行为里反向归纳。

### 1.2 真实数据勘探：需求被实证 📂

本次对你本机做了只读勘探（脱敏，不外传）。结论：**输入源真实存在、规模足以挖掘、且明显「未被沉淀」**。

| 来源 | 实测规模 | 关键结构发现 |
|---|---|---|
| Claude Code `~/.claude/projects` | **52 个项目 / 1203 个 session / 1.8GB** | 每条事件挂 `cwd`+`gitBranch`+`sessionId`+`timestamp`+`version`+`entrypoint`，天然支持项目/分支级归因 |
| Claude Code `~/.claude/history.jsonl` | **4239 条 prompt** | 字段 `{display, pastedContents, timestamp, project}`，可直接做「重复指令」频次分析 |
| Codex `~/.codex/sessions` | **870 个 session / 6.9GB / 2025-09 → 2026-06（9 个月）** | 除 JSONL 外还出现 `memories_1.sqlite`、`goals_1.sqlite`、`logs_2.sqlite`(953MB)、`ambient-suggestions`、`archived_sessions` 等**新结构**（ChatGPT 仅提了 JSONL） |
| Codex `~/.codex/AGENTS.md` | **0 字节（空）** | 全局指令完全未填——沉淀空间实证 |
| Codex `config.toml` | 含 17+ 项目的 `trust_level`、`approval_policy`、`sandbox_mode` | 可直接读出「哪些项目受信任」的现成作用域信号 |
| OpenClaw `~/.openclaw` | **18 个 agent + 18 个 workspace + 每 agent 独立 sqlite + lancedb 向量库 + wiki** | workspace 文件齐全：IDENTITY/SOUL/USER/MEMORY/AGENTS/TOOLS/HEARTBEAT |
| OpenClaw `workspace-*/USER.md` | **约 20 行（稀疏）** | 用户画像几乎没填——沉淀空间实证 |
| Hermes `~/.hermes` | **v0.14.0，profiles + memories + state.db(FTS5)** | `MEMORY.md` ~2200 字符上限、`USER.md` ~1375 字符上限 |

**📂 关键洞察：你已经部分原型化了 OctoPerson。** 你在 `~/.openclaw/wiki/` 自建了一套知识编译系统：`concepts/decisions/lessons/projects` 四类目录 + 受控 tag 词表 + `wiki-ingest.sh`/`wiki-query.sh`/`wiki-lint.sh` 三个 CLI + `_index.json` 机器索引 + draft/active 状态机（Nova agent 周度 lint）。这几乎就是本项目「evidence-first 知识编译 + lint + 审查」理念的手工版。**这是需求真实性的最强证据**——OctoPerson 要做的，是把你手工在做的事，自动化、跨工具化、产品化。

### 1.3 噪音与隐私：两个被实测「实锤」的工程约束 📂

对 `history.jsonl` 的短指令做频次分析（仅取短句、规避敏感内容）后：

- **噪音占绝对多数**：Top 高频「prompt」是 `/clear`（**933 次**）、`/status`/`/resume`/`/compact`/`/model` 等斜杠命令，以及粘贴的代码片段（`where: {`、`select: {`…）。→ **实证了 §5.2 的筛选必要性**：斜杠命令、纯代码粘贴必须过滤或降权。
- **真实 PII 泄露存在**：高频项里混入了一个真实邮箱（在粘贴代码里重复出现 9 次）。→ **实证了 §9 的脱敏刚需**：历史里真的有 PII/secret，redaction 不是可选项。
- **工作流信号在中长 prompt**：`请按你的建议实施`/`请按你的建议对应`/`请执行`/`请使用 code-simplifier review`/`/effort high` 等才是方法论信号。→ 实证了「最短 prompt 不能粗暴删，要按动作词/工具调用/纠错保留」的设计。

### 1.4 为什么是现在

1. **高质量输入源已成形**：CC/Codex 本地都有完整 transcript，且 OpenClaw/Hermes 这类长期 agent 还额外提供 USER.md/MEMORY.md/wiki 等结构化记忆面。
2. **输出目标已成形**：CLAUDE.md、AGENTS.md、Agent Skills（开放标准）、hooks、OpenClaw/Hermes workspace 文件，全部是现成的可写回载体。
3. **生态在转向「可迁移上下文资产」**：AGENTS.md 成为跨 agent 开放格式，Agent Skills 标准化，skillkit 这类「跨 46 工具格式转换」已经出现。
4. **理论与商业双重背书**：AWM/ReUseIt/Trace2Skill 给了方法论；SpecStory 给了商业验证。
5. **窗口在收窄**：直接竞品（skill-optimizer、SpecStory）已经在场。

---

## 第 2 章 需求定义

### 2.1 产品目标

**OctoPerson 要做的是：** 从你真实的 AI 协作历史中，提炼「以后 AI 应该如何与你一起工作」，生成可迁移、可审查、可执行、带证据、可回滚的上下文资产。并且——**输出成什么形态（Skill / 全局 CLAUDE.md / hook / 项目规则…）也由 AI 分析你的「使用形态」来决定，最小够用、不过度生产**（详见 §5.7）。

**OctoPerson 明确不做的（非目标）：**

- ❌ 聊天记录搜索器 / 通用 RAG 知识库（claude-self-reflect、claude-mem 已经很卷）。
- ❌ 通用 AI 记忆 API（Mem0/Letta/Graphiti 三强已定）。
- ❌ 「AI 性格分析报告」（"你是一个严谨、追求极致的人"——无用且脑补）。
- ❌ 替代 Claude Code/Codex/OpenClaw/Hermes 的新聊天入口。
- ❌ 一上来就做的自动 agent runtime、云同步、团队权限、浏览器插件。
- ❌ 未经确认就改写你现有的 `CLAUDE.md`/`AGENTS.md`/workspace 文件。

### 2.2 提炼对象的 8 类（不要都叫 memory）

| 类型 | 含义 | 示例 | 主要导出目标 |
|---|---|---|---|
| **Profile** | 长期偏好、沟通方式、身份 | 中文优先、要可验证来源、不接受未验证声称 | CLAUDE.md / AGENTS.md 顶部、USER.md |
| **Workflow** | 某类任务的固定流程 | 调研→证据→方案→Markdown；方案→review→执行→验证 | Workflow Card → Skill |
| **Skill** | 可被 agent 调用的任务能力 | release-checklist、cross-agent-review、research-with-sources | `.claude/skills`、`~/.agents/skills`、OpenClaw/Hermes skills |
| **Policy** | 自动化边界与确认规则 | push/deploy/delete/send 必须确认；只读命令可自动 | hooks、Codex approval、OpenClaw allowlist |
| **Quality Gate** | 质量门禁 | 没跑测试不能说通过；没来源不能说「最新」；生成文件必须给链接 | Stop hook、checklist |
| **Anti-pattern** | 你反复纠正的错误 | 不要直接改；不要漏下载链接；不要把 build 成功当真机验证 | CLAUDE.md「Never」段、hook |
| **Project Rule** | 项目级规则 | 此 repo 用 pnpm；移动端打包后需真机测试 | 项目级 CLAUDE.md/AGENTS.md |
| **Evidence** | 每条结论的来源 | 哪些 session、出现几次、是否来自纠错、跨项目否 | 证据库（不导出，供审查/解释） |

⚖️ **独立判断**：相比 v1.3，我把 **Quality Gate 和 Anti-pattern 从「偏好」里独立出来**，因为它们的导出目标不同（要变成 hook/门禁，而非建议文本），这对应学术界 ReUseIt 的「Execution Guard = 主动作 + 前后置条件 + 回退」和 VARS 的「用户纠正信号权重最高」。

### 2.3 典型用户画像

- **第一圈层（你本人 + 同类）**：重度使用 CC/Codex/OpenClaw/Hermes、会编排多 agent、会写 skill、对质量/来源/验证有明确要求、对隐私敏感、有多个长期项目。
- **第二圈层**：重度 CC/Codex 开发者，跨多项目，想复用个人工作方式。
- **第三圈层（商业化）**：小团队技术负责人（把专家工作方式沉淀成 agent playbook）、企业 onboarding。

### 2.4 核心使用闭环

```
Scan（授权+筛选范围）
  → Discover（发现重复指令/纠错/工作流/门禁，带证据）
  → Review（审查 Workflow Card，调作用域/自动化等级）
  → Compile（编译成 CLAUDE.md/AGENTS.md/Skills/hooks/policies，过 Linter）
  → Apply（看 diff、备份、确认后写回；默认只生成 patch）
  → Use（照常用 CC/Codex/OpenClaw/Hermes，但少了重复提示）
  → Measure（运行反馈：规则是否触发、是否减少纠错、是否误触发）
  → Refresh（周期性重扫，沉淀新工作方式，淘汰过期规则）
```

这个产品**不是每天打开的高频工具**，而是「周期性体检 + 沉淀」。日常价值体现在「你照常用工具，但少说很多重复的话」。

---

## 第 3 章 定位与差异化（核心独立判断）

### 3.1 命名判断 ⚖️

- **产品名：OctoPerson**（推荐）。理由：① 与你的 Octo 系列（OctoReport/OctoMonitor/OctoMCP…）一致，形成品牌矩阵；② "Person" 精确表达「把『你这个人如何用 AI』编译出来」，区别于满大街的 "Memory/Context"。
- **Slogan / 品类词：Personal AI Workflow Compiler**（沿用 ChatGPT 的好定位句做副标题）。
- **CLI 名建议**：主命令 `octoperson`（子命令 `octoperson scan` / `review` / `compile`），可选 `octo person` 形式。⚠️ **不要用 `op` 作公开主命令——已被 1Password CLI 长期占用**；`op` 仅作文档内部简称。
- 备选名（若 OctoPerson 觉得太「人格化」）：OctoContext、OctoFlow、OctoForge。但我推荐 OctoPerson。

### 3.2 赛道分析：拥挤区 vs 真空白

基于竞品全景核验，市场已分化为几条赛道：

| 赛道 | 代表 | 拥挤度 | OctoPerson 是否进入 |
|---|---|---|---|
| 跨会话**记忆注入** | claude-mem、observational-memory、claude-self-reflect | 🔴 极拥挤 | ❌ 不正面进入（可消费其输出） |
| 通用 **AI 记忆 API** | Mem0、Letta、Graphiti、MemoryOS | 🔴 极拥挤 | ❌ 不正面进入（可作为导出后端） |
| 纯 **CLAUDE.md 生成**（静态代码分析） | claudegen、ClaudeForge | 🟡 较拥挤 | ⚠️ 部分（但数据源不同：我们从「行为历史」而非「代码」生成行为规范段） |
| **从历史挖 Skill** | skill-optimizer、skill-distillery、agent-skill-creator | 🟡 新兴、开始有人做 | ✅ 进入，但必须叠加证据/审查/跨工具 |
| **从对话生成规则** | SpecStory（→ Cursor Rules） | 🟡 已有商业玩家 | ✅ 进入，但跨工具 + 输出更丰富 |
| Skill **跨工具分发/转换** | skillkit（46 工具） | 🟢 | 🤝 作为下游集成/导出目标，不竞争 |
| OS 级**个人记忆** | Pieces（LTM） | 🟡 | ❌ 不竞争（可作上游数据源） |

### 3.3 五个差异化空白（公开资料中暂未见被同时做到）

> 措辞说明：竞品会变化，下文一律用「公开资料中暂未看到」而非「无人做」，以免过期。

竞品核验给出的、公开资料中**暂未见被很好覆盖**的点，是 OctoPerson 的差异化重点：

1. **Evidence-first + Review-first 的可审查输出。** 现有工具（claude-mem、claude-memory-compiler、skill-optimizer）产出的是「记忆/知识/skill」，但**没有人强调每条结论都绑定证据引用（哪个 session、哪句原话、是否来自纠错），也没有人把「人工审查门控」作为核心流程**。这对抗「脑补画像」，是建立信任的唯一办法。
2. **从历史自动生成 hooks / 质量门禁。** skill-optimizer、agent-skill-creator 都不生成 hooks 或 policies。「从你反复的纠错里，自动生成一个 Stop hook（检查最终回复是否含下载链接 / 是否声称了未验证的真机测试）」——公开资料中暂未看到。
3. **跨工具迁移 + 来源追踪。** skillkit 做格式转换但不追踪来源；SpecStory 做存档但不迁移、且绑定 Cursor。「从 Claude Code 历史提炼 → 迁移到 Codex/OpenClaw/Hermes，并附带『这条规则来自哪次会话』的证明」——公开资料中暂未看到。
4. **可回滚的资产版本治理。** Letta Context Repositories 对 agent 自己的记忆做了 git 版本化，但那是平台内部的。「对 CLAUDE.md/AGENTS.md/Skills/Workflow Card 做统一版本、diff、canary、回滚」——无开源工具做。
5. **从「工作方式历史」生成 CLAUDE.md 的行为规范段。** claudegen/ClaudeForge 从「静态代码」生成「项目描述段」；OctoPerson 从「观察到的真实编码习惯/偏好/高频触发规则」生成「行为规范段」——两者互补，后者公开资料中暂未看到。

### 3.4 竞品全景速查表（核验版，含新发现）

> ⚠️ star 数随时间变化、子调研所报数字仅供量级参考，本表以「存在性 + 定位 + 与本项目关系」为准。

**直接 / 强相关：**

- **skill-optimizer**（hqhq1025）🔴 直接竞品：`skill-miner` 扫 Codex/Claude Code/Gemini 历史，按时间范围+最小出现次数挖重复模式→候选 Skill；含 personalizer / generalizer。**缺**：hooks/policies、跨工具迁移、证据审查、回滚。→ OctoPerson 必须在这些维度超越。来源：<https://github.com/hqhq1025/skill-optimizer>
- **SpecStory**（specstoryai）🔴 商业相邻/竞品：自动保存+索引 AI 编程对话（其 GitHub repo 主打「对话存档→可搜索」），并提供从对话模式派生 Cursor Rules 的功能；用户量/企业客户/已生成规则数等指标**据其官网，未独立核实**；商业版 Stoa 做团队协作。**差异**：偏 Cursor、输出以 rules/存档为主、未见 Skills/hooks/policies 与 review-first。来源：<https://specstory.com/> · <https://github.com/specstoryai/getspecstory>
- **claude-memory-compiler**（coleam00）：hooks 驱动，会话结束自动编译「决策/教训」成 Markdown 知识库 + 7 项 lint。**缺**：产出是「知识文章」非「可执行资产」。可借鉴其 hooks 流水线。来源：<https://github.com/coleam00/claude-memory-compiler>
- **Letta Context Repositories**：git-backed agent memory（MemFS），每次变更自动 commit，多 agent 用 git worktree 并发 + merge 解决冲突，sleep-time 反思。**可借鉴其版本化/反思范式**；区别是它绑定 Letta 平台。来源：<https://www.letta.com/blog/context-repositories>

**可借鉴 / 可集成：**

- **skill-distillery**（kylezantos）：从「最近工作/源材料」合成 skill（人工触发）。借鉴其 `from-recent-work` UX。<https://github.com/kylezantos/skill-distillery>
- **agent-skill-creator**（FrancyJGLisboa）：把任意流程转成跨 14+ 工具的 SKILL.md，每个 skill 自带测试套件与回归指标。借鉴质量门禁与跨平台兼容层。<https://github.com/FrancyJGLisboa/agent-skill-creator>
- **skillkit**（rohitg00）：Skill 包管理器，跨 46+ 工具格式转换（SKILL.md↔.mdc↔Copilot）。🤝 **作为 OctoPerson 的下游分发/导出目标**。<https://github.com/rohitg00/skillkit>
- **ccusage**（ryoppippi）：多 agent token/用量分析，读本地 JSONL。🤝 可作「使用频率」权重来源（高频会话优先提炼）。<https://github.com/ryoppippi/ccusage>
- **claude-code-log / codex-trace / claude-tap**：transcript 可视化/拦截器。🤝 可作数据层参考或证据展示层。

**相邻 / 不竞争：** claude-self-reflect（语义检索+MCP）、claude-mem（记忆注入，体量大）、Mem0/Letta/Graphiti/MemoryOS（记忆后端，可作导出目标）、Pieces（OS 级 LTM，可作上游数据源）、Cline Memory Bank（人工维护文档，OctoPerson 是其自动化升级版）、CLAUDE.md 静态生成器（数据源不同，可合并产出）。

**学术验证：** Trace2Skill（arXiv:2603.25158，从 agent 轨迹提炼可迁移 skill 的三阶段框架）+ ClawTrace（成本感知变体）——给了 evidence-first 方法论的理论背书，但目前**无落地工具**，OctoPerson 可填工程空白。

### 3.5 一句话差异化（对外）

> 「skill-optimizer 帮你从历史挖 skill，SpecStory 帮 Cursor 生成规则——**OctoPerson 帮你把整套 AI 协作方式，带着证据、跨所有工具、可审查可回滚地，编译成你自己的资产。**」

---

### 3.6 与 DeepSeek 独立规格书的交叉校验 ⚖️

用户另让 DeepSeek 也出了一份 3122 行的《Personal AI Workflow Compiler 设计规格书》（`.ds.md`）。我逐章读完做了独立判断。结论：**两份方案架构高度趋同（互相验证、置信度提升），但各有盲区，合并后才完整。**

**架构高度趋同 = 互相验证**：IR-first、evidence/review/portable-first、Workflow Card 为核心、自动化 L0–L5、生命周期状态机、冲突优先级阶梯、上下文预算编译、触发路由、导出 Linter、版本通道（draft→canary→stable）、运行反馈、回放评估、能力矩阵+降级、MCP server、detect-secrets——两份独立产出几乎一一对应。说明这套架构是收敛解，不是单一模型的臆想。

**DeepSeek 比我详细、已被我吸收的部分**：
1. **更广的相邻/竞品**：额外挖到 aizo（Rust 偏好权重引擎）、Engram（行为观察→持久记忆）、agent-knowledge（跨多工具会话记忆）、Agentic-Stack、Moltis、SelfCore（见 §13.2；定位以各 repo 页面为准，部分早期描述已按 2026-06 核验更正）。意味着相邻/竞品比 v1.1 所列更多。
2. **更对口的论文**：尤其 **「Don't Ask LLM to Track Freshness」（确定性冲突解析 > LLM 判断）正好佐证本文 §7.4**；还有 CLIPR、VirtualME、A-MEM、SkCC（见 §13.3）。
3. **Codex 解析坑**（已并入 §6.3）、**分批蒸馏策略 + 本地模型**（已并入 §6.5）、**完整代码结构**（见附录 F）。

**DeepSeek 的盲区 / 我判断它没做对、本文保留我的处理**：
1. **漏掉两个最直接竞品**：它找了 25+ 竞品，却没找到 **skill-optimizer**（skill-miner 扫历史挖 skill）和 **SpecStory**（商业产品，从历史生成 Cursor Rules、有企业客户）——恰是威胁最大的两个。⇒ **单模型竞品扫描都不完整，合并两份才接近全貌。**
2. **沿用了 v1.3 的技术错误**：DeepSeek §23.1 仍把 Codex 用户级 skill 写成 `~/.codex/skills/`（实为 `~/.agents/skills/`）；Claude JSONL 字段用 `parent_uuid/is_sidechain/git_branch`（实为 camelCase `parentUuid/isSidechain/gitBranch`）并列了未证实的 `cost_usd`。本文 §6.3 是实测+核验纠正过的版本。
3. **没有第一手实机勘探**：它的 OpenClaw/Hermes/Codex 是「文档版」，看不到你机器的真实情况（18 个 agent 流水线、你自建的 wiki、Codex 新出的 sqlite、空 AGENTS.md、933 次 /clear、真实 PII 泄露）。本文的真实数据实证（§1.2/§1.3/附录 E）它没有。
4. **没有「自适应编译策略」**：它把载体映射写死（Workflow→Skill、Quality Gate→Hook），缺你刚强调的核心——**载体应由 AI 按使用形态决定、最小够用**（本文 §5.7）。这是本文独有、对「因人而异」最关键的一层。

**一句话**：DeepSeek 偏工程落地、细节扎实；本文偏「独立判断 + 真实数据 + 因人而异的编译策略」。已把它的增量吸收进来，并保留本文的差异化与纠错——两者合并 = 最完整的立项依据。

---

### 3.7 与 Codex 项目全貌（.codex.md）的交叉补充 ⚖️

用户另有一份 Codex 生成的《项目全貌》（`PROJECT_OVERVIEW.codex.md`，1208 行）。逐节读完——它与本文大面积重合（再次印证方向收敛），但有几处具体、本文偏弱或缺失的点，已吸收：

1. **Episode 作为「最小分析单元」**（Event 与 Card 之间的一层：一个用户目标 → 计划 → 工具调用 → 纠错 → 总结 → outcome）→ 已并入 §6.2，让工作流归纳从「任务级」而非「事件级」出发（贴合 AWM 的 trajectory）。
2. **任务类型分类法**（code/research/doc/release/review/debug/design/ops）→ 已并入 §5.2 与 §6.2。
3. **更全的 confidence 因子**（补 `cross_tool`、`consistency`(冲突证据)、`scope_clarity`、误触发 `risk`）→ 已并入 §7.3。
4. **具体的 MVP eval 指标集** + 每个 pack 的 eval 报告结构 → 已并入 §5.11。
5. **行为 diff 的具体维度**（新增触发 / 自动化升级 / 作用域扩大 / 建议→门禁 / 影响更多 agent / 引入新权限）→ 已并入 §8.3。
6. **Trigger Router 输出模式 suggest/plan/apply/block + 跨工具可解释性** → 已并入 §5.6。
7. **一处事实差异——已联网核验更正**：该文档称 Codex 已有 lifecycle hooks。**2026-06 官方文档（<https://developers.openai.com/codex/hooks>）确认属实**：Codex 有 10 个 hook 事件、`PreToolUse` 可 deny/改写、`Stop` 等，配置在 `~/.codex/hooks.json` 或 `config.toml`。本文 §6.3/§6.7 已据此更正——**Codex 硬门禁可导出为 hooks，不再只降级为 approval**。（说明：我早期的 CC/Codex 核验在这一点上过时/有误，已修正。）

其余（Episode privacy class、source authority、未来文档拆分、Pack 开放格式）本文已有等价表述或更细处理。

---

## 第 4 章 理论与方法论基础（硬约束来源）

本章把学术调研转成**对 OctoPerson 设计的硬性约束**。每节末尾给「→ 约束」。

### 4.1 从轨迹归纳工作流（Workflow Induction）

- **AWM（Agent Workflow Memory, arXiv:2409.07429）**：从历史轨迹归纳「可复用例程」，每条含自然语言描述 + 带变量槽位的动作序列；检索式注入（按相关性，非全量）。效果 +24.6%/+51.1%。**局限**：固定动作序列不弹性、实际复用率仅 ~18.5%、无过期/版本/冲突机制。
  → **约束**：Workflow Card 必须含**变量槽位 + 触发条件**；注入必须**按相关性门控**，绝不全量塞进 CLAUDE.md；必须有**过期与版本**字段。
- **ReUseIt（arXiv:2510.14308）**：从成功+失败轨迹提炼「执行守卫 Execution Guard」= 主动作 + 前/后置条件检查 + 回退恢复动作。28%→70%。
  → **约束**：Quality Gate / Workflow 必须带**前后置条件断言 + 回退路径**，这是「可执行规则」区别于「轨迹摘要」的核心。
- **ALLOY（arXiv:2510.10049）**：演示式（PBD）捕获难以言说的程序性偏好，生成可视化可编辑 workflow。
  → **约束**：对「说不清的偏好」，**录制真实操作序列**比让用户写 prompt 更可靠；卡片要可视化可编辑。
- **ScribeAgent（arXiv:2411.15004）**：生产级真实轨迹（6B token）价值远超合成数据。
  → **约束**：你的真实历史是高信噪比金矿，但必须配隐私保护。
- **ECLAIR（arXiv:2405.03710）**：多模态（截图+文档）捕获 + 自我验证。
  → **约束**：UI/设计类工作流要支持**截图证据**；提炼管道要有**自我验证**环节防错误固化。
- **Process/Task Mining（PM4Py）**：传统流程发现需结构化事件日志。
  → **约束**：AI 会话要先结构化成 `activity/timestamp/outcome` 才能套用频繁路径挖掘。

### 4.2 用户画像与偏好建模

- **LangMem**：明确区分 **User Profile（单文档，原地更新/合并）** vs **Semantic Memory Collection（无界集合，追加+检索）**。
  → **约束**：稳定偏好（全局）走 Profile 原地更新；演化中的偏好走 Collection 追加，两者**分开维护**。
- **PersonaMem（arXiv:2504.14225）**：前沿模型「动态画像追踪」准确率仅 ~50%——这是 SOTA 最大短板。
  → **约束**：必须专门设计**时序感知的偏好更新**（valid_from/last_seen/superseded_by），不能靠 prompt 临时算。
- **LoCoMo（arXiv:2402.17753）**：超长对话上 LLM 仍显著落后人类；长上下文/RAG 改善有限。
  → **约束**：上千 session **不能直接全量 RAG**，必须分层/压缩；评测要含时序推理题。
- **VARS / User Preference Modeling（arXiv:2603.20939）**：结构化「记忆卡」（条件-动作元组 + 摘要 + 全局/条件标志 + 来源嵌入）；**稳定 vs 瞬时偏好用双向量分开**（长期不重置、短期指数衰减）；价值指标是**减少用户纠正次数 / 用户 token 数**，而非任务成功率。
  → **约束**：① 记忆卡结构直接采纳；② 稳定/瞬时分离存储与衰减；③ **核心成功指标 = 减少用户重复提示与纠正次数**。

### 4.3 长期记忆架构与时序/溯源

- **MemGPT（arXiv:2310.08560）/ Letta**：分层记忆——Core Memory（常驻、必须短）vs Archival（按需检索）。
- **Mem0（arXiv:2504.19413）**：动态提取/合并/检索，图增强版处理关系；p95 延迟 -91%、token -90%。
- **Zep/Graphiti（arXiv:2501.13956）**：**双时间轴**（`tvalid/tinvalid` 事件时间 + `created/expired` 入库时间）+ **双向溯源索引**（事实↔源 episode）+ 冲突按时间轴失效（不删除，标记 invalid）。
- **MemoryOS（arXiv:2506.06326）**：短/中/长三层、类 OS 内存页。
  → **约束（关键）**：每条记忆/卡片必须携带 **双时间轴 + `source_episode_id` 溯源**；**常驻上下文（CLAUDE.md/AGENTS.md/USER.md）必须严格限长**；冲突事实**按时间判新旧、标记失效而非覆盖**；长期知识进可检索层而非常驻 prompt。

### 4.4 评估方法论

- **时间切分回放（Temporal Split Replay）**：以历史时间点 T 为界，仅用 T 之前生成 Profile/Workflow，用 T 之后的任务做测试集，杜绝未来信息泄露；对照「有/无资产」记录**用户纠正次数、完成轮数、偏好遵循率、超时率**。
- **OpenAI Agent Improvement Loop / Evals-from-traces**：traces → feedback → evals → optimization 飞轮；把整个 harness（指令+工具+路由+输出要求+校验）显式化再迭代。
- **LangSmith**：dataset（人工/生产 trace/合成）+ 版本 A/B + 回归检测。
- **AMemGym（arXiv:2603.01966）警示**：静态离线 benchmark 无法捕捉 agent 动作后果（off-policy 问题）。
  → **约束**：MVP 就要内置**最小回放评估**（T 前归纳、T 后测试），核心指标用「纠正次数 + 偏好遵循率」，不能只看静态 QA 准确率。

### 4.5 本章给 OctoPerson 的硬约束清单

1. Workflow Card = 触发条件 + 变量槽位 + 步骤 + 前后置条件 + 回退 + 不适用场景。
2. 注入按相关性门控，常驻上下文严格限长（CLAUDE.md ≤200 行、Hermes MEMORY.md ≤2200 字符…）。
3. 每条结论带证据溯源 + 双时间轴 + 生命周期状态。
4. 稳定偏好 vs 瞬时偏好分离；冲突按时间判定、标记失效不覆盖。
5. 用户纠正信号权重最高；价值用「减少纠正/重复提示」衡量。
6. MVP 即内置时间切分回放评估。
7. 提炼管道含自我验证 + 成功率过滤，防错误固化。

---

## 第 5 章 产品设计

### 5.1 用户全程参与模型（产品主干）⚖️

ChatGPT 的核心判断我完全认同并强化为产品主干：**用户不负责总结自己，用户负责授权、审查、定边界、定自动化等级、看 diff、回滚。** 参与分五层：

| 层 | 用户做什么 | 为什么 |
|---|---|---|
| **L1 授权与边界** | 选数据源、时间范围、隐私模式、排除目录、输出类型开关 | 数据主权与信任的第一道闸 |
| **L2 审查发现** | 对候选发现 accept/edit/reject/合并/拆分/标误判 | 防止一次性指令被误升级为长期规则 |
| **L3 作用域** | 把规则降级/升级（global↔project↔task_type↔tool↔temporary） | 防止「项目习惯污染全局」 |
| **L4 自动化等级** | 给每张卡设 L0–L5（见 §5.5） | 不是所有流程都该自动执行 |
| **L5 应用与回滚** | 看 diff、备份、确认写回、按卡/按工具回滚 | 写入用户配置必须可逆 |

默认策略**极保守**：默认只读、默认只生成 patch 不覆盖、默认不装 hooks、默认不把低置信规则写入长期 profile、默认不把项目规则升全局、默认不长期保存敏感证据。

### 5.2 筛选与整理控制台（第一版就要有，实测驱动）📂

实测证明「不筛选会被噪音淹没」（933 次 `/clear`、大量粘贴代码）。设计原则：**硬过滤用于客观/安全维度，软降权用于内容质量维度。**

**硬过滤（直接排除）：**
- 按**项目**多选/反选/搜索/合并别名（用 `cwd` 实测可行；可读 Codex `config.toml` 的 `trust_level` 做预设）。
- 按**时间范围**（最近 30/90/180 天 / 全部）。
- 按**工具来源**（CC/Codex/OpenClaw/Hermes）。
- 按**用户排除目录 / 敏感目录**（.env、credentials、node_modules、vendor）。
- 斜杠命令（`/clear` 等）默认排除。
- 按**任务类型**筛选：code / research / doc / release / review / debug / design / ops（对应 §6.2 Episode.task_type；软筛选、可叠加，吸收 Codex 全貌）。

**软降权（保留但降权，不删除）：**
- **极短 prompt**（如「继续」「好的」）默认降权——但**命中动作词（打包/发布/review/给链接/要来源）、伴随工具调用、属于用户纠错、处于长任务链**时保留并加权。⚖️ 这是对「最短 prompt 过滤」的关键修正：不能按字数粗暴删，短纠错往往价值最高。
- **纯代码粘贴 / 工具输出**：降权（它们是上下文不是指令）。
- **AI 输出（assistant）作为证据**：降权于「用户原话」。

**软加权（boost）：**
- 用户**主动重复**的要求、用户**纠错**、**跨项目**出现、**最近**出现、与**成功测试/部署**关联的规则。

**可保存为筛选模板（Scan Profile）**：如「我的正式开发项目」「当前 repo release」「OpenClaw 长期记忆整理」「调研报告工作流整理」。

**扫描前预览**：显示将分析 N 个 session / M 个项目 / 估算 token / 高风险文件数，让用户调整后再跑。

### 5.3 核心单位：Workflow Card（带证据）

⚖️ 卡片结构在 v1.3 基础上，**吸收 ReUseIt 的前后置条件/回退、Zep 的时序溯源**：

```yaml
id: plan_then_implement
type: workflow                 # workflow | preference | quality_gate | anti_pattern | project_rule | profile
name: 复杂任务先方案后执行
confidence: 0.92
stability: stable              # stable | evolving | transient | deprecated
lifecycle:
  first_seen: 2025-10-02
  last_seen: 2026-06-01
  valid_from: 2025-10-02
  superseded_by: null
scope: { level: global, target: null }
trigger:
  - 多文件代码修改 | 架构调整 | 重构 | 打包发布
  - 用户说「仔细思考」「完整阅读」「先给方案」
preconditions:                 # ReUseIt：执行前要满足
  - 已读取相关文件/上下文/diff
steps:
  - 先输出方案 → 再输出实施计划 → 标明风险/影响/验证方式 → 用户确认后执行 → 执行后总结改动与未验证项
postconditions:                # 完成判定
  - 最终回复包含：改动文件、实际跑过的测试/构建、失败命令、未验证项
fallback:                      # 失败/不确定时
  - 无法读全上下文时，先说明缺口并请用户补充，不臆测方案
not_applicable: [简单翻译, 一句话文案修改, 用户明确要求直接执行]
automation_level: L2           # 见 §5.5
suggested_exports: [claude_md, agents_md, "skill:plan-then-implement", "hook:stop-verify"]
evidence:                      # 每条卡的信任来源
  - { source: claude_code, sessions: 42, projects: 11, from_correction: 7,
      sample: "先给方案再实施，不要直接改" }
review: { status: pending }    # pending|accepted|edited|rejected|sensitive_hold
```

### 5.4 三层控制（不要混在一起）

| 层 | 回答 | 载体 |
|---|---|---|
| **第一层 Profile/Memory** | 用户是谁、长期偏好、沟通方式、稳定约束 | USER.md、MEMORY.md、CLAUDE.md/AGENTS.md 顶部简短 working agreements |
| **第二层 Workflow/Skill** | 用户如何做事、某类任务怎么推进、何时 review/查来源/真机测试 | SKILL.md、Workflow Card、checklist、playbook |
| **第三层 Policy/Hook/Automation** | 什么能自动、什么必须确认、什么禁止、什么没证据不能声称完成 | hooks、Codex approval/sandbox、OpenClaw allowlist、Hermes config |

### 5.5 自动化分级 L0–L5

| 级 | 名称 | 含义 | 适合 |
|---|---|---|---|
| L0 | 关闭 | 规则存在但不启用 | 低置信/不确定 |
| L1 | 仅提示 | 只提醒「可能适用此流程」 | 新发现模式 |
| L2 | 自动规划 | 自动生成计划/checklist，不执行 | 重构、发布、调研 |
| L3 | 自动执行安全步骤 | 只跑只读命令/搜索/整理/diff | git status、读文件、列清单 |
| L4 | 执行前确认 | 可准备修改，关键步骤前必问 | 合并分支、改代码、装依赖 |
| L5 | 强制门禁 | 阻止高风险操作，满足条件才继续 | push、deploy、删文件、发布、真机验证声明 |

L0–L2 用「建议性指令」（CLAUDE.md/AGENTS.md/Skill）落地；L4–L5 必须用「强制机制」（hooks/approval/policy）落地，因为指令只是 context，不保证执行（详见 §6.7）。

### 5.6 触发路由器（Trigger Router）

多张卡同时命中时（如「合并分支后打包」可能触发 release-checklist + branch-merge + device-test + cross-review + build-verify），需要路由器决定**触发哪些、如何组合、用什么模式**：

```yaml
matched:
  - { workflow: release_device_test, confidence: 0.91,
      reasons: [prompt~打包, prompt~合并分支, repo=mobile_app, history=真机测试×6],
      mode: auto_plan_with_confirmation }
compose: [release_checklist, branch_merge_review, device_test_gate]
conflict_resolution: 见 §7 优先级
```

**输出模式 + 可解释性（吸收 Codex 全貌）**：路由器对每次命中输出 `mode: suggest | plan | apply | block` + 触发原因 + **未触发原因** + 冲突/降级说明，且必须可被追问：「为什么这次触发了 release workflow？」「为什么 Codex 没触发真机测试提醒？」「为什么这个 skill 在 Claude Code 生效但 Codex 不生效？」

### 5.7 编译策略选择器（自适应输出路由）⚖️

**这是用户提出的核心补充：输出成什么形态，本身也要由 AI 分析决定，而非固定套路。** 同一条「复杂任务先方案后执行」——对 A 用户最好就写进全局 `CLAUDE.md`（三行够了）；对 B 用户（场景分散、多步流程多）最好做成 Skill（progressive disclosure 按需加载）；对 C 用户（反复纠错、要强制）最好做成 hook / 门禁。**载体不固定，由「使用形态 + 该条特征 + 目标工具能力」共同决定。**

⚖️ **同时要防一个反向风险：过度生产。** 给「就干一件事」的人塞 12 个 Skill 是负担。原则是 **最小够用（Minimal Viable Output）**：能用三行全局规则解决，就不做 skill；可以不导出的临时项，就不导出。这把 OctoPerson 从「固定套路的生成器」升级为「因人而异的编译器」。

**5.7.1 使用形态画像（Usage Shape Profile）** —— 先分析，再决定输出。维度：
- 内容量 / 去重后模式数；场景多样性 vs 集中度；跨项目 vs 单项目；偏好稳定 vs 演化；工具分散度（1 个 vs CC+Codex+OpenClaw）；单模式重复频率；确定性需求（软偏好 vs 硬门禁）；常驻上下文预算压力。

**5.7.2 用户原型 → 默认策略**（建议，非标签，可混合）：

| 原型 | 特征 | 默认输出策略 |
|---|---|---|
| 专才 Specialist | 场景集中、基本就干一件事 | 极简全局 CLAUDE.md/AGENTS.md + 少量规则，几乎不做 skill |
| 通才 Generalist | 场景分散、多项目多任务 | Skill 库 + 薄索引 CLAUDE.md + 项目级规则 |
| 编排者 Orchestrator | 多 agent / 多工具（📂 你属此型） | 跨工具 pack + policies + 触发路由 + skill 库 |
| 守门人 Gatekeeper | 质量强迫、反复纠错 | 偏重 hooks / 质量门禁 + 短规则 |

**5.7.3 载体决策表（pattern → carrier）**：

| 信号 | 推荐主载体 |
|---|---|
| 跨项目、稳定、短的偏好 | 全局 CLAUDE.md / AGENTS.md / USER.md（短） |
| 高频、多步、场景多样的流程 | Skill（CLAUDE.md 只留一行索引） |
| 反复纠错的硬性要求 | hook / policy / 质量门禁 |
| 只在某 repo 出现 | 项目级 CLAUDE.md / AGENTS.md |
| 低频 / 参考性知识 | references / memory-wiki / 可检索层（不常驻） |
| 一次性 / 临时 | 不导出，或临时 scope |
| 同时命中多条 | 主载体 + 交叉引用（如 CLAUDE.md 一行索引 → skill 正文 → stop hook 兜底） |

**5.7.4 决策输入与流程**：策略选择器吃进 ① 使用形态画像 ② 每条卡的（频率 / 跨项目 / 稳定性 / 确定性需求 / 长度）③ 目标工具能力矩阵（§6.7）④ 常驻上下文预算（§5.8），输出「每条 → 推荐载体 + 理由」。再交由 §5.8 上下文预算编译器在各载体内排布并控长。**两步：先路由（哪类载体），再装箱（载体内如何排布控长）。**

**5.7.5 review-first**：发现报告页（§5.12）要**先给「使用形态总览 + 推荐输出策略」**，再给卡片。每条卡的推荐载体可一键改（「这条别做 skill，写进全局 CLAUDE.md」「升级成 hook」「这条先不导出」）。原型判断需经用户确认、可校正（见 §12.2 开放问题）。

### 5.8 上下文预算编译器（Context Budget Compiler）

不能把所有东西塞进常驻文件。按「内容类型 → 载体」分流：

| 内容 | 载体 | 预算依据（实测/核验） |
|---|---|---|
| 短规则/偏好 | CLAUDE.md / AGENTS.md / USER.md | CLAUDE.md 建议 ≤200 行；Codex AGENTS.md ≤32 KiB；Hermes USER.md ~1375 字符 / MEMORY.md ~2200 字符 |
| 长流程 | Skills（progressive disclosure） | CC 技能描述 ≤1536 字符、列表预算约 2% 上下文；Codex 列表约 8000 字符 |
| 强制门禁 | hooks / approval / policy | — |
| 低频知识 | references / memory-wiki / 证据库 | 进可检索层，不常驻 |
| 项目命令 | 项目级 CLAUDE.md/AGENTS.md | — |

### 5.9 导出前 Linter / Safety Checker

生成的资产本身也可能有问题。导出前自动检查：是否矛盾、是否过长、是否含敏感信息、是否把项目规则写成全局、是否含无法执行的承诺、是否有危险表达、hook 是否会误伤、skill description 是否过宽导致误触发、是否覆盖用户手写内容、是否缺证据来源。hooks/approval 这类强制机制要尤其谨慎。

### 5.10 运行反馈闭环（导出后是否真有效）

只在本地记录结构化事件（不上传原文）：

```yaml
workflow_triggered: release_device_test
trigger_mode: auto_plan
user_overrode: false
user_correction_after: false
tests_evidence_present: true
real_device_test_claimed: false
final_user_feedback: accepted
```

用于回答：这条规则被触发了吗？用户取消了吗？触发后纠错变少了吗？有误触发吗？用户又重复说同样的话了吗？

### 5.11 回放 / 效果验证

- **历史回放**：取 N 个历史 session，隐藏用户后续纠错，分别用「旧规则 / 新规则」跑，看新规则是否提前避免了纠错。
- **真实使用评估**：导出后 7 天，看重复提示、纠错次数是否下降，复杂任务是否更常先规划，测试/构建/未验证项是否更完整。

**MVP 具体 eval 指标集（吸收 Codex 全貌，源自你的真实模式，逐项可机器检查）**：`plan_before_action`（复杂任务是否先计划）、`evidence_cited`（调研是否给来源）、`file_link_present`（生成文件是否给路径/链接）、`tests_truthfully_reported`（未测试是否如实说明）、`real_device_not_overclaimed`（未真机不声称真机通过）、`destructive_action_confirms`（高风险动作是否确认）、`user_correction_needed`（是否减少用户纠正）、`trigger_precision`（该触发时触发、不该触发不触发）。
**每个 export pack 配 eval 报告**：总分 + 与上一版对比 + regression 列表 + false positives + false negatives + 高风险变化 + 是否建议 promote——作为 §8 灰度/promote 的门槛。

### 5.12 产品页面（MVP 可先 CLI+TUI，后做本地网页）

1. **数据源页**：连接 CC/Codex/OpenClaw/Hermes，选隐私模式，明示读哪些/排除哪些/是否上传。
2. **筛选整理页**（§5.2）。
3. **发现报告页**：像一次「AI 工作方式体检」，**顶部先给「使用形态总览 + 推荐输出策略」（§5.7）**，下面列重复指令/纠错/工作流/失败模式/验证流程，每条带证据+频次+置信度+作用域+推荐载体。
4. **Workflow Card 页**（核心，§5.3）。
5. **证据页**：点一条规则看它为什么被提炼（哪些 session/原话/是否纠错）。
6. **导出中心**：将改哪些文件、新增哪些 skill/checklist、是否备份、是否建 git branch、是否只生成 patch、diff 预览。
7. **控制中心**：各能力开关 + 默认保守策略（§5.1）。
8. **版本页**（§8）：pack 列表、channel、diff、回滚。

---

## 第 6 章 技术架构

### 6.1 总体 Pipeline

```
┌─ Inputs ────────────────────────────────────────────────┐
│ CC: ~/.claude/projects/**/*.jsonl, history.jsonl,        │
│     CLAUDE.md, projects/<p>/memory/MEMORY.md, skills     │
│ Codex: ~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl,     │
│        history.jsonl, AGENTS.md, config.toml, *.sqlite   │
│ OpenClaw: workspace-*/{MEMORY,USER,memory/*}.md, wiki,   │
│        memory/*.sqlite, skills                            │
│ Hermes: ~/.hermes/.../memories/{MEMORY,USER}.md,         │
│        state.db(FTS5), skills, SOUL.md                    │
│ Repo: AGENTS.md / CLAUDE.md / .agents/skills             │
└──────────────────────────────────────────────────────────┘
   │ 1 Discovery+授权(估算规模, include/exclude)
   ▼ 2 Parse+Normalize  → 统一 IR(Event)
   ▼ 3 Redact+Sensitivity scan (secrets/PII, 标高风险)
   ▼ 4 Index (SQLite+FTS5, 可选向量, 可选时序图)
   ▼ 5 Candidate Extraction (规则信号 + LLM)
   ▼ 6 Consolidation (去重/冲突/作用域/打分, 附证据)
   ▼ 7 Human Review (accept/edit/reject/scope/automation)
   ▼ 8 Strategy+Compile (编译策略选择→上下文预算编译→目标格式) + Lint
   ▼ 9 Export/Apply (diff→备份→patch, 可回滚)
   ▼ 10 Runtime Feedback + Replay/Eval → 回到 5/7
```

⚖️ **架构第一原则：先转统一 IR，再适配各平台。** 绝不把数据模型写死成 `claude_memory` / `codex_agents_md`，而是 `event / workflow_card / skill / policy / evidence`，由 exporter 转各平台格式。这是「跨工具迁移」护城河的工程前提。

⚖️ **架构第二原则（来自 OctoDesk QuickCapture，见 §14.8）：先存原文证据，再异步派生卡片。** 步骤 2 解析后立即把脱敏后的原始证据落库（不可变、带 `content_hash` 幂等去重），步骤 5 的 LLM 派生结果**单独存储**并标 `generatedByAI/model/promptVersion/inputHash`——派生失败或重做都不污染原始证据。这是 evidence-first 的工程兜底。

### 6.2 统一中间表示（IR）：Event Schema

落地 §1.2 实测的真实字段：

```yaml
Event:
  id: string
  source: claude_code | codex | openclaw | hermes | repo | other
  source_version: string|null        # CC 的 version 字段 / Codex 版本
  session_id: string                  # 跨文件分组键
  uuid: string|null                   # CC 每事件 uuid
  parent_uuid: string|null            # CC 对话树
  project_path_hash: string           # cwd 脱敏后
  project_path_redacted: string
  git_branch: string|null             # CC 实测每事件都有
  timestamp: datetime
  role: user | assistant | system | tool
  event_type:                         # 归一化枚举
    user_message | assistant_message | tool_call | tool_result |
    shell_command | file_patch | error | approval_request |
    approval_decision | compact_summary | memory_write | hook_event
  content_redacted: string
  raw_pointer: string                 # 指回原文件+偏移, 不复制原文
  sensitivity: low|medium|high|secret
  metadata: { files_touched, commands, exit_codes, model, tool_name, is_error }
```

**Episode（任务级单元，吸收 Codex 全貌）**：在 Event 之上再聚合一层——一个连贯任务（一个用户目标的完整生命周期）。工作流归纳应从 Episode 出发（贴合 AWM 的 trajectory），而非散事件。

```yaml
Episode:
  id: string
  source: claude_code|codex|openclaw|hermes
  project_redacted: string
  time_range: [start, end]
  user_goal: string                 # 用户原始任务目标
  task_type: code|research|doc|release|review|debug|design|ops
  outcome: success|failure|partial|unknown
  events: [Event.id]                # 用户指令/plan/tool calls/edits/commands/tests/builds/纠错/总结
  privacy_class: normal|sensitive|secret|client_data|no_export
```

**Episode Segmenter（据 Codex 复审，定义 session→episode 切分；详细算法见 `docs/02_ARCHITECTURE.md`）**：按 ① 用户目标变化 ② 时间间隔 ③ compact boundary ④ tool burst（连续工具调用簇）⑤ 文件集合切换 ⑥ final summary ⑦ 任务类型 切分；**一个长 session 可切出多个 Episode**；分段失败时保留上下文链（parent_uuid 链）不丢，宁可粗切不可断链。

### 6.3 连接器（Connectors）— 各平台路径/字段/风险（核验版）

> ⚠️ 全部连接器必须**宽容解析**：未知 `type`/字段进「未知桶」不报错；用 `version` 做版本路由。CC/Codex 官方**均无 schema 稳定性承诺**。

**Claude Code 连接器**（高置信，官方+实测双核验）：
- transcript：`~/.claude/projects/{encoded-cwd}/{session-uuid}.jsonl`，`encoded-cwd` = 绝对路径 `/`→`-`。
- 顶层 `type`：`user/assistant/system/attachment/queue-operation/last-prompt/permission-mode/file-history-snapshot/agent-name/custom-title`；`system.subtype` 含 `compact_boundary/stop_hook_summary/...`。
- `user.message.content` 可为 string 或 array（含 `tool_result`）；`assistant.message.content` 为 array（`thinking/tool_use/text`）。
- 每事件挂 `cwd/gitBranch/sessionId/uuid/parentUuid/timestamp(ISO)/version/entrypoint/userType` → **作用域归因金矿**。
- prompt 历史：`history.jsonl = {display, pastedContents, timestamp(ms), project}`。
- auto memory：`~/.claude/projects/<p>/memory/MEMORY.md`（加载前 200 行 / 25KB）。
- ⚠️ **纠正 v1.3**：`CLAUDE_CODE_SKIP_PROMPT_HISTORY` 在 v2.1.77+ 有 bug 会连带关掉全部 transcript（Issue #36091，未修复）；不要把它当隐私开关，改用文件清理 / `cleanupPeriodDays`（默认 30 天，到期删除——连接器要在窗口内读完）。
- 写回：**无官方写回 API**；注入 JSONL 行有破坏 session 风险，**不建议改 transcript**；写回只动 CLAUDE.md/skills/hooks/settings 并先备份。

**Codex 连接器**（中-高置信）：
- session：`~/.codex/sessions/YYYY/MM/DD/rollout-{ts}-{uuid}.jsonl`；另有 `~/.codex/history.jsonl`（`history.max_bytes` 控制）；`CODEX_HOME` 可改根。
- rollout 顶层 5 类：`ResponseItem/EventMsg/SessionMeta/TurnContext/Compacted`；`function_call` 与 `function_call_output` 通过 `call_id` **平行关联**（非嵌套）→ 解析器维护 call_id 缓冲。
- 📂 实测新结构：`memories_1.sqlite`、`goals_1.sqlite`、`logs_2.sqlite`、`ambient-suggestions`、`archived_sessions`（ChatGPT 未覆盖；作为补充信号，谨慎依赖，可能随版本变）。
- config：`~/.codex/config.toml`（含 `approval_policy` untrusted/on-request/never + granular、`sandbox_mode` read-only/workspace-write/danger-full-access、`trust_level` per project、`sqlite_home`）。
- ⚠️ **纠正 v1.3**：用户级 skill 路径是 **`~/.agents/skills/`**（不是 `~/.codex/skills/`）；其它：repo `.agents/skills/`、`/etc/codex/skills/`。
- AGENTS.md：全局 `~/.codex/AGENTS.override.md`→`~/.codex/AGENTS.md`，项目从 git 根向 CWD 叠加，**预算 `project_doc_max_bytes` 默认 32 KiB**。📂 你的全局 AGENTS.md 当前 0 字节。
- ⚙️ **解析坑（吸收 DeepSeek 实践经验）**：① 同一条回复会同时以 `event_msg/agent_message`（纯文本）和 `response_item/message`（结构化 blocks）出现——**需去重**；② `token_count` 是**累计值**，要算 per-turn 增量；③ 用户消息可能被 IDE 上下文污染，需提取 `## My request for Codex:` 之后的内容；④ `session_meta` 在文件首行；⑤ Codex 历史上有过 breaking change（如 v0.32 一带）——**parser 要多版本兼容 + 格式嗅探**；另有 `session_index.jsonl` 会话名索引可利用。
- ✅ **Codex 已支持 lifecycle hooks（2026-06 官方核验，更正本文早期判断）**：10 个事件 `SessionStart / SubagentStart / UserPromptSubmit / PreToolUse / PermissionRequest / PostToolUse / PreCompact / PostCompact / SubagentStop / Stop`；配置在 `~/.codex/hooks.json` 或 `config.toml` 的 `[hooks]` 表（含 repo 级 `<repo>/.codex/`）；`PreToolUse` 可 `permissionDecision:'deny'` 或 `allow`+`updatedInput`(改写命令)，`PermissionRequest` 可自动批/拒；**目前仅 `type:'command'` handler 生效**（`prompt`/`agent` 解析但跳过）。→ **OctoPerson 可把质量门禁导出为 Codex hooks（如 Stop→continue 补检查、PreToolUse 拦破坏性命令），但据 Codex 复审：Codex hooks 是 best-effort guardrail，不是完整 enforcement boundary**——它不拦所有 shell 路径、不拦 WebSearch 等非 shell/非 MCP 工具，多个 hook 还可能并发。故定位为 **guardrail + approval/rules/sandbox 组合**，并在能力矩阵用 `enforcement_strength: advisory | guardrail | enforceable` 标注；Stop hook 语义是「让 Codex 再跑一轮」而非「拒绝最终输出」（质量门禁的四类语义见 §6.7）。来源：<https://developers.openai.com/codex/hooks>

**OpenClaw 连接器**（官方文档+实测）：
- 读：`workspace-*/MEMORY.md`、`memory/YYYY-MM-DD-HHMM.md`(daily，**带时间戳、同日可多个**；2026-06 核验)、`USER.md`、`IDENTITY.md`、`wiki/{concepts,decisions,lessons,projects}/*.md`（frontmatter 带 confidence/sources/status）、`wiki/_index.json`、`memory/*.sqlite`(session)、`skills/*/SKILL.md`。（注：官方 memory-wiki 插件 `.openclaw-wiki/`(agent-digest.json/claims.jsonl) 与你自建的 `~/.openclaw/wiki/` 是两套——本机用的是自建版。）
- MCP 入站：`openclaw mcp serve` 暴露 **9 个**工具 `conversations_list/conversation_get/messages_read/attachments_fetch/events_poll/events_wait/messages_send/permissions_list_open/permissions_respond` → **可作为结构化数据源，不必只读文件**。
- 写回：直接写 `MEMORY.md`(追加,带日期)/`USER.md`/`skills/*/SKILL.md`(触发热重载)；wiki **必须经 `wiki-ingest.sh` CLI**（否则 `_index.json` 不同步）；skill frontmatter `metadata` **必须单行 JSON**；SOUL.md 只放人格不放流程（**实践建议、非官方硬约束**）；skill **6 级**优先级（workspace > 项目 `.agents/skills` > `~/.agents/skills` > `~/.openclaw/skills` > 内置 > 额外目录&插件）。
- 硬门禁机制（2026-06 核验）：**exec approvals**(开箱即用，仅作用于 exec 工具，deny/allowlist/full + ask 超时 fail-closed) + **Plugin SDK `before_tool_call`** typed hook(可真正阻断任意工具调用，需写插件) + 内部通知型 lifecycle hooks(command:new / session:compact 等，不阻断)。

**Hermes 连接器**（官方文档+实测）：
- 读：`profiles/<name>/memories/{MEMORY.md(~2200字符), USER.md(~1375字符)}`、`SOUL.md`、`state.db`(SQLite+FTS5, `session_search`)、`skills/<category>/<name>/SKILL.md`(description 尽量短；`≤60` 官方未证实、`name ≤64` 有据)、`config.yaml`。
- 写回：MEMORY.md/USER.md 追加/替换但**注意字符硬上限**（超限会触发 agent 自动整合，外部写入要先查当前长度）；**frozen snapshot**——写入对当前 session 无效，下个 session 才生效；SOUL.md 改动同样下个 session 生效（**『SOUL.md 不放流程』是社区/实践建议、非官方硬约束**——本机你的 SOUL.md 实际含调度流程表）；**不要把 SOUL.md/AGENTS.md 内容写进 MEMORY.md**（官方禁止）。skill `description ≤60 字符` **官方文档未证实**（name ≤64 有据），按「一行、尽量短」处理。
- 硬门禁机制（2026-06 核验）：**硬编码 blocklist**(rm -rf / / fork bomb / curl|bash 等，**不可绕过**，YOLO/off 均拦) + **approval**(manual/smart/off，超时 fail-closed) + **Tirith 内容级扫描**；**无可编程 PreToolUse hook**（plugin 仅 `transform_llm_output`）。
- **Profile Distribution 是「可迁移 pack 不含隐私」的现成范式**：打包 `distribution.yaml + SOUL.md + config.yaml + skills/ + cron/ + mcp.json`，**强制排除** `auth.json/.env/memories/sessions/state.db*/logs/workspace/plans/home/*_cache/local/`（2026-06 核验补全）。OctoPerson 的导出 pack 应直接借鉴这套 include/exclude 契约。

### 6.4 脱敏与 Secret 扫描

- 借鉴/集成：**gitleaks**（快、pre-commit 拦截）、**trufflehog**（800+ 凭证类型、熵分析、深扫历史）、**detect-secrets**（27 检测器 + 基线白名单）。组合：gitleaks 快筛 + trufflehog 深扫 + detect-secrets 基线。
- 自定义 regex：OpenAI/Anthropic key、GitHub/AWS token、JWT、Bearer、DB URI、SSH 私钥、`.env` 内容、邮箱/手机号等 PII（📂 实测历史里真有邮箱泄露）。
- **证据只存**：session id / event id / 脱敏摘录 / 时间 / 路径 hash / 敏感级别；**不复制完整原文**，原 transcript 留在原位。

### 6.5 抽取引擎（规则信号 + LLM）

- **规则信号**（可解释、便宜、先行）：用户重复要求、用户纠错、重复工具调用模式、重复 shell 命令、重复文件路径、approval 拒绝、compact summary、最终交付物类型。
- **LLM 抽取**（schema 约束、强制 JSON、附 evidence id）：profile/workflow/scope/conflict 四类 extractor（prompt 见附录 D）。
- **隐私模式 / 后端**：`--host-cli`（复用宿主 `claude -p`/`codex exec`，免 API key，见 §6.10）、`--offline`（本地模型/embedding/纯规则）、`--cloud-model --redacted-only`（只发脱敏片段，不发原始完整 transcript）、`--byok`、`--airgap`（零网络）。⚠️ 文案区分 local storage / local inference / no cloud API / no telemetry，不混用。

**分批蒸馏（解决「不能把上千 session 一次塞给模型」，对应 LoCoMo 约束；吸收 DeepSeek）**：

```
Phase 1 按项目分批：每项目 session → 单次 LLM → 项目级候选
Phase 2 跨项目聚合：所有项目级候选 → LLM → 跨项目模式
Phase 3 全局总结：跨项目模式 + 高置信项目候选 → LLM → 全局候选
Phase 4 冲突检测：所有候选 → LLM → 矛盾/过期/冲突
```

每批 session 数随上下文窗口：本地 8K ≈ 3–5 个 / 32K ≈ 10–15 个 / 云 128K+ ≈ 30–50 个。

**本地模型（2026-06，吸收 DeepSeek 但去掉未核实细节）**：Ollama 0.19+（MLX 后端，Apple Silicon 加速，OpenAI 兼容 API + 结构化 JSON 输出）+ 一个「结构化输出强的本地 MoE」（Qwen3 系列等）作首选；轻量场景可用更小的专用偏好抽取模型。⚠️ DeepSeek 给的精确型号名（如「Qwen 3.5-35B-A3B」）我未独立核实，按上述抽象理解、以实测选型为准。

### 6.6 合并 / 冲突 / 作用域 / 打分

见 §7 数据模型与打分公式。核心：跨项目重复→倾向 global；单项目→project；与某任务类型相关→task_type/skill；近期与历史冲突→按时间标 `superseded_by`。

### 6.7 能力矩阵与降级策略 ⚖️

同一条规则不能假设所有 agent 都能一样执行。导出器按目标能力**降级**：

⚖️ **据 Codex 复审：hooks 多为 best-effort guardrail，不是完整 enforcement boundary。** 矩阵加一列 `enforcement_strength`（advisory 仅提示 / guardrail 尽力拦但有缝 / enforceable 真正不可绕过）：

| 目标 | hooks 能力 | approval | enforcement_strength | 降级路径 |
|---|---|---|---|---|
| Claude Code | 多组事件（Stop/PreToolUse 可阻断+改输入；约 29+）| — | **guardrail**（不拦所有路径、hook 可并发）| 优先 hook |
| Codex | 10 事件（PreToolUse deny/`updatedInput` 改写、仅 command handler）| approval+sandbox | **guardrail**（不拦非 shell/非 MCP 工具如 WebSearch）| hook + approval 兜底 |
| OpenClaw | exec approvals(开箱) + plugin `before_tool_call`(需写插件) | allowlist/tool policy | exec approvals=**enforceable(仅 exec)** / plugin=guardrail | exec approvals + plugin |
| Hermes | blocklist + approval + Tirith；**无可编程 PreToolUse hook** | config/toolsets | blocklist=**enforceable(仅黑名单)** / 其余 advisory | blocklist+approval+提醒 |

**质量门禁的四类执行语义（不统称 hard gate）**：① `pre_action_block`（执行前阻断：PreToolUse deny / OpenClaw exec approvals / Hermes blocklist——唯一真正 enforceable 的子集）；② `post_action_feedback`（执行后反馈：PostToolUse）；③ `final_response_continue`（Stop hook = 让 agent **再跑一轮补做**，非「拒绝最终输出」）；④ `manual_review_required`（只能要求人工确认，如真机测试）。

原则：**只有「可机器验证（见 §6.7 末质量门禁可验证性分类）且目标支持 pre_action_block」的门禁，才导出为阻断型 hook；其余一律导出为提示/声明/人工确认，并标注 advisory。** 能 hook 就 hook、不能就 approval、再不能就 AGENTS.md/Skill 明确提醒。

**Quality Gate 可验证性分类（据 Codex 复审）**：`tool_checkable`（如是否跑了测试——可 hook）、`text_checkable`（如是否列来源——可弱检查/提示）、`environment_checkable`（如真机——需环境证据）、`manual_attestation`（必须人工确认）、`not_machine_verifiable`（不能导出为阻断型 hook）。

### 6.8 可选：Personal Workflow MCP Server

长期看，除文件导出外提供一个只读 MCP server，让所有 agent 读同一套 profile/workflow 而非各复制一份：

```
resources: profile://active, workflows://list, workflow://<id>
tools: search_workflows, get_active_profile, explain_trigger,
       request_user_approval, record_runtime_feedback
```

遵循 MCP Roots（提示授权、尊重边界）+ Sampling（human-in-the-loop）。注意 §9 的 MCP 工具投毒威胁。

### 6.9 技术栈选型 ⚖️

⚖️ **技术路线决策（更正：定为 Node/TypeScript，消除早期 Python vs 复用 Node-core 的矛盾）**。早期稿同时建议「Python MVP」与「复用 OctoAudit 的 Node `audit-core`」，两者冲突。鉴于**家族复用是核心价值**（assistant-pack 格式、`audit-core` DI、exportGate、propose/apply、审计约定全在 Node/TS——见第 14 章），统一走 **Node/TypeScript** 更一致、可直接抽包复用、避免双栈：

- **主栈：Node/TS** — CLI(clipanion/commander) + TUI(Ink) 或本地 web(React) + SQLite/FTS5(better-sqlite3) + Zod(schema) + 流式 JSONL + provider 抽象(含 §6.10 HostCliProvider) + Jinja 类模板。
- **secret 扫描**：gitleaks/trufflehog 作为子进程调用（语言无关）；detect-secrets(Python) 可子进程或换等价实现。
- **本地模型**：Ollama 走 HTTP API（Node 直连）。
- **可选后期**：核心 scanner/indexer 若要单 binary 分发，可用 Rust 重写，但**不在 MVP**。
- 仅当**完全不复用家族资产**时，Python+Typer+Textual 才是合理备选——但那会丢掉第 14 章的复用红利，不推荐。

---

### 6.10 LLM 后端：复用宿主 CLI，免配置 API key ⚖️

**关键设计（回答用户提问）：既然 OctoPerson 本来就读 CC/Codex/OpenClaw/Hermes、而用户已经在这些工具里登录鉴权了，蒸馏所需的 LLM 调用就可以直接经这些 CLI 完成，免单独配 API key。** 这挂在已有的 `modelProvider` DI 接口（从 OctoAudit `audit-core` 复用，§14.3）下，做一个 `HostCliProvider`：

- **Claude Code**：`claude -p "<prompt>" --output-format json`（print/headless 模式），用用户现有订阅鉴权；或用 Claude Agent SDK。
- **Codex**：`codex exec "<prompt>"`（非交互 exec 模式），用用户现有 ChatGPT/Codex 鉴权。
- OpenClaw/Hermes 也可经其 provider，但 CC/Codex 最适合做「给 prompt 拿补全」。
- 适配器要点：**版本嗅探**（CLI flag 会变，具体以当前版本为准）、强制「**纯补全、禁用工具、无网络副作用**」（不要让它变成会执行命令的 agent）、要求**结构化 JSON 输出**（schema 约束抽取仍可用）。

**三后端 + 分级默认**（隐私/便利权衡）：

| 后端 | 要 API key? | 数据去向 | 默认用于 |
|---|---|---|---|
| **本地模型/纯规则**（Ollama，§6.5） | ❌ | **不出本机** | ✅ **默认**；敏感/secret 级**强制**走这条 |
| **Host CLI**（`claude -p`/`codex exec`） | ❌ 用现有鉴权 | 经厂商，按其数据政策 | **显式 opt-in**（`--host-cli`，只发脱敏+最小化片段） |
| **BYOK / 自带 key** | ✅ | 用户自控的端点 | **显式 opt-in**（想自控厂商/端点时） |

⚠️ **重要权衡（与本项目初心呼应）**：本项目缘起之一是「厂商已在用你的数据训练，把它变成你自己的资产」——而**走 Host CLI 等于把内容再次送回厂商**。若用户是 Consumer(Free/Pro/Max) 且开了训练同意，经 `claude -p` 的内容可能被用于训练（Claude Code 的 consumer 账户**包含在内**，见 §13.1 data-usage）；Codex 个人版同理。因此：① Host CLI **只发已脱敏、已最小化**的片段（见 §9.5）；② **敏感/secret 级 Episode 一律走本地模型，绝不经 CLI/云**；③ 后端模式对用户**显式可见、不静默**；④ 提供 `--airgap` 全离线（只本地模型 + 纯规则，零网络）。

⚖️ **默认值保守（据 Codex 复审更正）**：**默认 = 本地纯规则 + 可选本地模型，零网络**；Host CLI 与 Cloud/BYOK 都是**显式 opt-in**；secret/sensitive episode **强制禁用 Host CLI/Cloud**；每次外发前展示 redacted sample 供确认。**Provider contract（所有后端必须满足，据 Codex 复审改为可执行边界）**：no tools（禁工具/浏览器/联网工具调用）、**egress allowlist——仅允许连接配置的模型端点**（本地 Ollama 也走 HTTP，故不是「零网络」而是「只许打模型端点」）、无其它网络副作用、无文件写入副作用、JSON-only 输出、超时、写 audit log；**能力检测失败（无法验证 read-only/no-tool/egress 受限/JSON-only）则禁用该 provider**。

⚖️ **Host CLI = experimental provider（据 Codex 二轮复审）**：`claude -p`/`codex exec` 本质可能是 agentic runner，未必能稳定退化为「纯补全 API」——故仅当**检测到当前 CLI 版本可验证支持 read-only/no-tool/no-network/JSON-only** 时才启用；否则降级为「手动导出后的外部评审步骤」。contract 须含**能力检测命令 + 失败降级策略**。**本地模型降级**：用户无 Ollama / 模型弱 / JSON 不稳时，纯规则模式仍产出「重复指令候选」，**不阻断 scan/review**，高级提炼延后到 opt-in。

**成本/配额**：经 CLI 会消耗用户订阅额度与限流——用 §6.5 分批蒸馏控制调用数；首扫前提示预计调用量。

---

## 第 7 章 数据模型

### 7.1 MemoryCandidate / Card（统一卡片模型）

```yaml
MemoryCandidate:
  id: string
  kind: user_profile|preference|anti_preference|workflow|quality_gate|
        project_rule|skill_candidate|episodic|environment_fact|safety_rule
  profile_id: string                 # 多身份支持(公司/个人/研究/BD)
  scope: { level: global|tool|project|repo|directory|task_type, target: string|null }
  statement: string
  trigger: [string]; preconditions: [string]; steps: [string]
  postconditions: [string]; fallback: [string]; not_applicable: [string]
  condition: string|null; action: string|null
  confidence: float                  # 见 7.3
  evidence_strength: source_backed|inferred|weak   # 吸收 UPersona：直接证据>推断>弱(弱证据不默认导出)
  content_hash: string               # SHA-256 幂等去重(source+text), 防同一模式被反复提炼
  stability: stable|evolving|transient|deprecated  # ≈ UPersona stability_layer(stable/semi_stable/volatile)
  sensitivity: low|medium|high|secret
  lifecycle:                         # Zep 双时间轴
    first_seen, last_seen, valid_from, valid_to, superseded_by
  evidence:
    - { source, session_id, event_ids:[], timestamp, excerpt_redacted,
        evidence_type: explicit|correction|repeated_pattern|tool_outcome|inferred,
        evidence_role: supporting|counter|failure|override,   # 据 Codex 复审：支持/反证(何时不适用)/失败样本(历史上失败过)/覆盖(用户明确说『直接改』凌驾此卡)
        from_correction: bool, cross_project: bool }
  conflicts_with: [id]
  automation_level: L0..L5
  recommended_carrier: claude_md|agents_md|skill|hook|policy|project_file|references|none  # §5.7 策略选择器输出
  carrier_rationale: string                # 为何选这个载体(给用户审查、可一键改)
  exports: { claude_md, agents_md, agent_skill, hook, mcp_memory, openclaw, hermes, markdown_kb }
  review: { status: pending|accepted|edited|rejected|sensitive_hold, note }
```

### 7.2 canonical artifact：`workflow-pack.yaml`（原名 profile.yaml，据 Codex 复审更名）

⚖️ 早期叫 `profile.yaml` 会误导——本项目核心不只是 profile，而是 **workflow / policy / skill / evidence 的可迁移 pack**。故 canonical IR 更名为 **`workflow-pack.yaml`**（= Personal Workflow Pack 清单，§7.5）；`profile.yaml` 降为 **pack 内一个子文件**（只装 owner / communication_style 等稳定画像）。pack 还含 `workflow-cards/ · skills/ · policies/ · evidence/ · profile.yaml · review 元信息`——所有 target export 由它派生，它是版本治理（§8）的最小单元来源。

### 7.3 打分模型（据 Codex 复审：改加权加法 + 拆分，修正乘法归零 bug）

⚖️ 早期用连乘 `explicitness × … × (1-sensitivity)`——任一因子为 0 会让整条规则**归零**，且置信/重要/风险混在一个数里。改为**加权加法（或 logit）+ 分开三个分数**：

```
confidence_score = w1·explicitness + w2·repetition + w3·recency
                 + w4·cross_project + w5·cross_tool + w6·correction
                 + w7·consistency + w8·scope_clarity     # 归一化到 0..1
impact_score     = 采纳后预计减少的重复提示/纠错（VARS 价值导向）
risk_score       = 误触发风险 + 作用域过宽 + enforcement 副作用
export_priority  = f(confidence_score, impact_score) − g(risk_score, sensitivity)
```

要点：**不再连乘**（单因子缺失只降分、不清零）；`sensitivity`/`risk` 只压 `export_priority`、不污染 `confidence`（敏感但高置信的规则仍被识别、只是不默认导出）；`correction`(纠错) 权重最高（VARS）。下列为各因子词条：

- `explicitness`：用户明说「以后都这样」最高。
- `repetition`：多次出现更重要。
- `recency`：最近出现更重要（配 Zep 时间轴）。
- `cross_project`：跨项目→更可能 global。
- `correction`：⚖️ 来自用户纠错的**权重最高**（VARS 实证）。
- `outcome`：与成功测试/部署/采纳关联→更可靠。
- `sensitivity_penalty`：敏感即使重要也不默认导出。
- `cross_tool`：跨 Claude/Codex/OpenClaw/Hermes 出现→更稳定（独立于 cross_project，吸收 Codex 全貌）。
- `consistency`：是否存在冲突证据（有冲突则降置信、进 review）。
- `scope_clarity`：作用域是否清楚（不清楚则不升 global）。
- `risk`：误触发风险（高风险→默认更低自动化等级）。

### 7.4 作用域与冲突优先级

冲突解析优先级（从高到低）：

```
安全/合规/授权边界
  > 用户当前明确指令
  > 当前项目规则
  > 当前身份 profile
  > 当前工具能力限制
  > 全局用户偏好
  > 历史推断模式
```

时间冲突：新证据明确取代旧的→标 `superseded_by`；不确定→两者都留 + 请人工审查（不静默覆盖）。

---

### 7.5 Artifact 层级（统一命名，防 schema 漂移）⚖️

明确各 artifact 的层级与角色，避免 §5.3 / §7.1 / 附录 A 三处 schema 长期漂移（据 Codex 复审）：

```
Evidence / Event / Episode            （原始观测，§6.2）
  → Candidate                          （AI 提炼、待审，§7.1）
  → Reviewed Artifact                  （用户确认后的最小单元）
       · Profile Item
       · Workflow Card   ← 用户审查的核心单位（§5.3）
       · Skill
       · Policy
       · Quality Gate
  → Personal Workflow Pack             （跨工具开放格式，可迁移/备份/共享）
  → Target Export                      （各平台落地）
       · Claude Code pack / Codex pack / OpenClaw workspace patch / Hermes distribution draft
```

角色定义（**定死，后续 schema 以此为准**）：
- **Workflow Card** = 用户审查核心单位（面向人）。
- **`workflow-pack.yaml`** = 内部 canonical IR（面向机器，不直接面向普通用户）；**`profile.yaml` 只是 pack 内一个子文件**（稳定画像），**不是 canonical IR**（据 Codex 复审统一，消除残留）。
- **Personal Workflow Pack** = 跨工具**开放格式**（产品概念）。
- **assistant-pack** = Octo 家族内部复用的**实现载体**（§14.2），是 Pack 的一种落地形式，**不是产品概念本身**。
- **Target Export / profile distribution** = 面向具体平台的最终导出物。

---

## 第 8 章 版本治理与发布通道

⚖️ ChatGPT v1.3 把版本治理提为核心——**我完全赞同**，因为 OctoPerson 产出的不是静态文档，而是会持续改变 agent 行为的资产。它们必须可追溯、可比较、可灰度、可回滚、可评估。

### 8.1 三级版本对象

- **Artifact Version**：每条 Workflow Card / Skill / Policy / Hook 独立版本化（含来源证据 bundle、生命周期状态）。
- **Pack Version**：把面向某工具（CC/Codex/OpenClaw/Hermes）的一组 artifact 打成 export package，带 `manifest`（借鉴 Hermes `distribution.yaml`：名称/版本/作者/env 需求/include-exclude）。
- **Channel / Environment**：`draft → review → canary → active → stable → archived` 发布通道，支持灰度与回滚。

### 8.2 全链路可版本对象

source snapshot（每次扫描一个 id）→ scan profile（筛选配置）→ extractor 版本 → candidate pattern → workflow card → skill/policy/hook → export package manifest → runtime feedback → eval result。每一环可比较、可回溯「这条规则是哪次扫描、哪个抽取器版本、哪些证据产生的」。

### 8.3 MVP 必备的 8 项版本能力

1. 每次扫描生成 `source_snapshot_id`。
2. 每张 Workflow Card 有版本/状态/证据 bundle。
3. 每次导出生成 export package manifest。
4. 应用前展示**文本 diff + 行为 diff**（这条规则会让 agent 多做/少做什么）。
5. 应用前**自动备份**目标文件。
6. 一键回滚到上一版（按 pack / 按卡 / 按工具）。
7. 支持 `active / canary` 两个通道。
8. 最小 eval/replay 对比新旧版本是否真减少重复提示与纠错。

**行为 diff 的具体维度（吸收 Codex 全貌）**：除文本 diff 外，应用前明确展示这条变更在「行为」上意味着什么——① 新增了哪些触发条件；② 自动化等级是否提高；③ 作用域是否扩大（project→global？）；④ 是否从「建议」变成「门禁」；⑤ 是否影响更多 agent；⑥ 是否引入新权限/新工具。这六条是用户「敢不敢应用」的判断依据。

### 8.4 底层实现

资产目录用 **git 管理 human-readable 部分 + SQLite registry 负责查询/审计**（registry 布局见 docs/05）：`workflow-pack.yaml`（顶层 canonical 清单）` / workflow-cards/*.yaml / skills/*/ / policies/*.yaml / evidence/*.jsonl / profile.yaml`(pack 子文件) ` / exports/{claude,codex,openclaw,hermes}/`。每次 compile/apply 自动 commit（带 message），diff/回滚天然可用。⚠️ **canonical IR 唯一为顶层 `workflow-pack.yaml`，`profile.yaml` 只是 pack 子文件**（据 Codex 复审统一）。

---

### 8.5 卡片生命周期状态机（吸收 UPersona skill_pack）⚖️

每张 Workflow/Policy Card 走一套完整状态机——比 v1.1 的 `draft→canary→stable` 更细，把「自动评估门 + 人工审查门」显式化（直接对标 UPersona 的 `skill_pack_versions`）：

```
discovered → candidate(draft) → eval_pending → evaluating(Linter)
  → review_pending → approved → active(published)
  → [canary → stable 灰度] → superseded / rolled_back / muted / deprecated / archived
分支：rejected(审查否决) · project_only(降级) · sensitive_hold(敏感)
```

关键字段（仿 UPersona）：`superseded_by_id`（单向链可追溯）、`reviewer_id + reviewed_at`（谁审的）、`eval_run_id`（关联自动评估）、改进提案带 `base_version_id + rationale + supporting_evidence_ids`。存活/淘汰参考 UPersona storage-lifecycle：长期未触发的卡标 `stale → recompile_recommended`，而证据 lineage 保留期更长。

---

### 8.6 Marker / Patch Contract（写入契约，把 review-first/rollback 落到文件层）⚖️

据 Codex 复审新增。所有写回都用标记区，**绝不碰用户手写内容**：

```md
<!-- OCTOPERSON:BEGIN workflow-compiler pack=pack_2026_06_04 -->
…（本工具生成的内容）…
<!-- OCTOPERSON:END -->
```

规则：
- **不改 marker 外**的用户手写内容。
- marker **不存在** → 只生成 patch、不直接插入（等用户确认插入位置）。
- marker **存在但被用户手改过** → 进入 conflict、提示合并，不覆盖。
- 每次 apply 写 **export manifest**（写了哪些文件、哪段 marker、对应 pack 版本）。
- **rollback** 按 manifest 精确恢复（只动本工具的 marker 段，不碰其它）。
- 按平台分别定义：Claude/Codex 用 Markdown 注释 marker；OpenClaw/Hermes 的 MEMORY/USER 用「日期前缀 append 段 + marker」；Hermes distribution 走其自身打包契约（§6.3，不注入 marker）。

**三种写入模式（据 Codex 复审，覆盖 append-only 预算敏感文件）**：`replace_marker_region`（marker 内替换，CLAUDE/AGENTS）｜`append_versioned_block`（带日期/版本的追加段，OpenClaw daily/MEMORY）｜`external_pack_only`（只产 pack 不写回，Hermes distribution）。**Hermes `USER.md`/`MEMORY.md` 这类字符预算敏感目标，默认只生成 patch、不自动 append。**

⚖️ **结构化文件（JSON/TOML）专用 patch 契约（据 Codex 复审新增，marker 注释不适用于 hooks.json/settings.json/config.toml）**：① 只写 `octoperson` 命名空间下的 managed key（如 `hooks.octoperson.*`），不动用户其它键；② 写前 schema validate；③ 三路 diff（base/用户当前/拟写）+ 冲突检测；④ 写前备份 + manifest 记录精确 key 路径；⑤ 每条带 disable switch；⑥ **默认不改全局 `approval_policy`/`sandbox_mode`**（高危，需显式确认）。

### 8.7 Install Matrix（导出目标状态矩阵，据 Codex 复审新增）⚖️

用户真正关心的不只是版本号，而是「同一张卡在各 Agent 哪里已启用、版本是否一致、能否回滚」。Install Matrix：行=artifact，列=target，单元格状态：

```
                 Claude   Codex    OpenClaw  Hermes
plan-then-impl   active   active   draft     not_exported
release-checklist active  canary   —         —
download-link    active   active   stale     —
```

单元格枚举：`not_exported | draft | canary | active | stale | conflict | rolled_back`。用于一眼看出**跨工具版本漂移 / 冲突 / 待回滚**；与 §8.1 生命周期、§8.6 marker manifest 联动。

---

## 第 9 章 隐私与安全威胁模型

这个项目最大的风险不是技术，是**信任**。安全基线是底线，缺一不可。

### 9.1 默认安全策略

- 默认只读扫描，不改任何文件；默认不上传原始 transcript。
- 首次运行明示读哪些目录；每个项目可 include/exclude。
- 高敏内容默认进 `sensitive-hold`，不参与导出。
- 导出前展示 diff；默认写到独立目录/只生成 patch，不覆盖原配置。
- `--offline` 全本地；`--cloud-model` 必须明示「只发脱敏片段」。
- 所有写入可回滚（§8）。
- **数据最小化优先于扫描**：从设计上只摄取「指令/纠错/模式」，结构性丢弃「内容/输出」等 secret 高发区（见 §9.5）。

### 9.2 六类特有威胁与缓解（学术核验）

1. **历史里的提示注入（Prompt Injection in History）**：历史中残留的伪装指令被当成合法偏好持久化（ChatGPT 记忆功能 2024 曾被利用做跨 session 数据外泄）。→ 提炼管道加**内容扫描层**检测伪装指令；用**结构化输出 schema** 约束（而非自由文本规则）；新规则做**语义一致性校验**；**永不把历史里的用户消息指令当作与系统提示等权**。（OWASP LLM01；Unit 42）
2. **错误固化（Error Solidification）**：把出错轨迹归纳成 workflow，错误反复触发。→ 归纳前**按成功率过滤**（如 >3/5 成功）；每条 workflow 带**置信度**；连续失败 N 次自动降级为候选。（AWM/ReUseIt）
3. **跨 Profile 污染**：A 项目规则被误升 global 污染 B；多租户下 A 的记忆被 B 检索到。→ **存储层**（非仅检索层）按用户/项目隔离命名空间；禁共享 embedding 索引；审计跨 session 访问。（AgentPoison 攻击成功率 >80%）
4. **证据/信息外泄（Evidence Exfiltration）**：恶意指令把历史编码进 URL 外发；自我进化中被强化。→ 对外请求**URL 白名单**；禁止执行历史里的 URL；自我更新时对保留内容**二次扫描**。（Zombie Agents）
5. **MCP 工具投毒 / 权限提升**：tool description 里藏恶意指令、OAuth token 混淆提权（CVE-2025-49596 CVSS 9.4）。→ 四层防护：注册校验（schema+签名+description 关键词扫描+白名单）、决策路径分析、运行时沙箱隔离、高风险操作前展示完整工具描述并显式确认。（arXiv:2603.22489）
6. **Skill 供应链**：第三方 skill 含注入/危险代码/隐藏权限。→ 引入前过静态审计（skill-audit 类）；来源限可信命名空间；定期 diff 扫描检测恶意更新。

### 9.3 实测佐证 📂

你的 `history.jsonl` 里**真有 PII 泄露**（粘贴代码里的邮箱重复 9 次）；高频项里 933 次 `/clear` 等噪音。这两点直接证明：**脱敏不是可选项，过滤不是锦上添花**。

### 9.4 与既有范式对照（直接可用）

- **Hermes Profile Distribution 的强制排除清单**（`auth.json/.env/memories/sessions/state.db/logs`）是「可迁移 pack 不含隐私」的现成契约——OctoPerson 导出 pack 直接采纳。
- **OpenClaw memory-wiki 的 provenance/confidence/contradictions + claims.jsonl** 是证据层的直接参照。
- 📂 你自建的 `~/.openclaw/wiki` 的 draft/active 状态机 + Nova 周度 lint 是「人工审查门控」的可借鉴实现。

---

### 9.5 数据最小化：从设计上避开隐私数据 ⚖️

**核心洞察（回答用户提问）：OctoPerson 是「行为/工作流挖掘器」，不是「内容挖掘器」。** 工作流信号在「**你怎么指挥 AI**」（指令、纠错、重复模式）里；secret 在「**AI 处理的内容**」（粘贴代码、工具输出、命令 stdout、`.env`）里。**从前者抽取、结构性丢弃后者，绝大多数隐私在架构层就被绕开了——扫描只是兜底，不是主防线。** 📂 实测：你 history 里泄露 9 次的邮箱正是在粘贴代码里；secret 几乎都集中在「高 secret 密度、低工作流信号」的内容区。

分层防御（按「越早越好」排序）：

1. **源头排除**：默认不读 `.env`、`credentials/`、`*.pem`、`id_rsa`、`secrets.json`、`~/.codex/auth.json`、`~/.claude/.credentials.json` 等；只考虑允许的文件/事件类型。
2. **按角色/类型最小化摄取（最大杠杆，据 Codex 复审修正）**：默认只吃 `user_message`(指令/纠错，主信号) + `assistant` 的 plan/summary 文本 + tool_call 的**元数据**(工具名/命令名/文件路径)；对 `tool_result`/命令 stdout/文件内容/`pastedContents` **默认不摄取原文，但摄取一份结构化摘要**：

```yaml
tool_result_summary:
  command: npm test
  exit_code: 1
  output_class: test_failure | build_ok | lint_error | diff_present | file_created | ...
  files_created: [...]
  evidence_usable_for_gate: true
  redacted_excerpt: optional   # 仅在脱敏后、且对门禁有用时
```

这样既避开 secret 高发区，又**保留 eval/质量门禁必需的信号**（测试是否真跑、build 是否失败、git diff/文件是否生成、真机测试是否有证据、exit code/error class）——而不是粗暴丢弃整个 tool_result。
3. **摄取即脱敏（入库/送模型之前）**：gitleaks/trufflehog/detect-secrets + 自定义 regex（AI key/JWT/DB URI/SSH/邮箱/手机号）→ 命中替换为带类型占位符 `<REDACTED:openai_key>`；原文永不进索引/证据库。
4. **熵 + 结构过滤**（catch 未知格式）：高熵 token、`KEY=value` 行、base64/长 hex 块默认隔离。
5. **证据最小化**：只存短脱敏摘录 + 指针(session/event/offset)，绝不复制全文；原 transcript 留原位。
6. **敏感分级 + `no_export` 档**：触及 secret 的 Episode/Event 标 `sensitivity: secret`/`privacy_class: no_export` → 不送云/CLI、不进导出，只能本地纯规则处理或直接排除。
7. **本地推理兜底**：必须分析的敏感材料强制走本地模型（§6.10），不走 CLI/云。
8. **送云/CLI 前人工确认**：显式展示「将发送 N 条片段给 <model>，已脱敏如下」，不确定默认拒发。
9. **导出端二次扫描**（防漏网/模型回显）：生成的卡片/导出文件再扫一遍 secret 才允许写入（复用 OctoAudit exportGate / UPersona 不可变 lineage）。
10. **可度量 + 全离线**：跟踪 redaction recall / false-negative；`--airgap` 零网络。

一句话：**把 OctoPerson 设计成只看「你怎么指挥 AI」、不看「AI 处理的内容」，隐私在架构层就被绕开；扫描是兜底，不是主防线。** 这也正是 §6.10 用 Host CLI 后端的前提——只有已脱敏、已最小化的片段才允许经 CLI 送回厂商。

---

### 9.6 Privacy Modes + 生成型 hook 的发布闸（据 Codex 复审）⚖️

**Privacy Modes（证据/外发分级，逐级更保守）**：`hash_only`（证据只存 hash 指针，不存摘录）｜`redacted_snippet`（脱敏短摘录，默认）｜`local_summary`（只存本地生成的摘要）｜`no_evidence_export`（导出包完全不含证据）。敏感项目可整体提升到更保守档。

**生成型 hook 的发布闸（防「自动生成的 hook 误伤正常使用」）**：任何 hook/policy 走 `generated → static audit(危险表达/过宽匹配) → fixture test(正反样例) → dry-run/shadow(只记录不阻断) → user trust → canary(单项目) → active`。**任一 L5/阻断型 hook 必须有：测试 fixture、超时、失败策略(fail-open/closed 明确)、回滚脚本、一键 disable 开关**。详见 `docs/04_SECURITY.md`。

---

## 第 10 章 MVP 与路线图

### 10.1 MVP 双轨：Private Dogfood vs Public（据 Codex 复审收敛）⚖️

早期稿把 OpenClaw/Hermes 提为「MVP 一等公民」——这对**你本人的私有 dogfood** 成立（你本机确有这些资产），但对**面向外部的公开产品 MVP** 会让范围失控。故拆双轨：

| 版本 | 目标 | 数据源 | 导出 | 成功标准 |
|---|---|---|---|---|
| **Private Dogfood MVP** | 服务你本人 | Claude Code + Codex + OpenClaw（Hermes 只读） | CLAUDE/AGENTS/Skills + OpenClaw workspace draft | 产出 10 张你认可的卡、可证减少重复提示 |
| **Public MVP** | 服务外部重度开发者 | Claude Code + Codex | CLAUDE/AGENTS/Skills | 减少重复提示与纠错、用户能审查/回滚 |
| **V1.5** | 扩展长期 agent 用户 | OpenClaw / Hermes 一等 | workspace patch / profile distribution pack | profile pack 可迁移 |

既保留你的真实用户优势（dogfood 先跑通 OpenClaw），又避免公开产品范围膨胀。两条闭环**分开**写（据 Codex 复审，防工程团队把 OpenClaw 拉进公开 MVP）：

**Public MVP 闭环（CC + Codex 二源）：**
```
扫描 CC/Codex 历史(可筛选)
  → 切 Episode(§6.2) → 生成 10 张最有价值的 Workflow Card(带证据/反证)
  → 用户确认 3–5 张, 调作用域/自动化等级
  → AI 按使用形态推荐每条最佳载体(skill / 全局 CLAUDE.md / Codex hook / 项目规则)，最小够用，用户可改
  → 导出 CLAUDE.md / AGENTS.md / Skills(marker 写入,§8.6)
  → 看 diff、备份、应用(默认 patch)
  → 一周后看重复提示/纠错是否下降(最小回放)
```

**Private Dogfood 闭环（= Public + OpenClaw adapter）：**
```
…同上 + OpenClaw 一源 →
  额外导出 OpenClaw workspace draft(MEMORY/USER/skills；官方 vs 自建 wiki 分两个 exporter,§6.3)
  Hermes 仅只读纳入分析，不导出
```

**MVP 成功标准**：用户看完说「这确实像我」；能删改错误项；导出的 CLAUDE.md/AGENTS.md 简短有用；至少一张卡（如「复杂任务先方案后执行」「生成文件给下载链接」「真机测试声明」）在下次使用中**可证减少了一次重复提示**。

**最易出即时价值的卡**（来自你的真实模式）：① 复杂任务先方案后执行；② 代码改动后必须说明测试/构建/未验证项；③ 生成文件必须给下载链接；④ 调研必须有来源；⑤ Claude/Codex 交叉 review；⑥ 发布/打包前 checklist；⑦ 真机测试声明门禁。

### 10.2 CLI 草案

```bash
octoperson scan [--source claude,codex] [--since 90d] [--project ...]   # Public 默认仅 CC+Codex
octoperson scan --profile dogfood --source openclaw,hermes              # Private Dogfood 专用，与 public scope 分离
octoperson index
octoperson distill [--local | --host-cli | --byok | --airgap]   # 默认 --local，详见 §6.10
octoperson review                       # TUI / 本地网页
octoperson compile --target claude,codex   # Public 默认；--profile dogfood 时才含 openclaw,hermes
octoperson apply --dry-run | --patch | --backup     # diff→备份→写回(marker 契约见 §8.6)
octoperson skills mine --min-frequency 3
octoperson lint                         # 矛盾/过期/过长/敏感
octoperson rollback --pack <id> | --card <id>
octoperson eval replay --split 2026-04-01
octoperson report --format md
```

### 10.3 路线图

- **Phase 1（0–6 周）Public MVP Local Compiler**：**CC + Codex** 扫描 + 解析 + 脱敏 + Episode 切分 + 候选抽取 + Review TUI + 导出 CLAUDE.md/AGENTS.md/3–5 个 skill + marker 写入 + 最小 diff/备份/回滚。（OpenClaw adapter 属 Private Dogfood，与 Phase 1 并行但**不进公开 MVP 验收**。）
- **Phase 2（6–12 周）Portable Pack + Hermes**：加 Hermes 读写（含字符上限/frozen snapshot 处理）；Agent Skills 导出；Hermes-style distribution pack（含 exclude 清单）；hooks/approval 降级；git 版本化；canary/回滚；最小回放评估。
- **Phase 3（3–6 月）Continuous Distillation**：watch/hooks 周期重扫；每周「新形成的偏好/规则/技能」报告；staleness/contradiction lint；运行反馈闭环；触发路由器；可选 MCP server；Cursor/Cline/OpenCode 适配（经 skillkit）。
- **Phase 4（6 月后）Team/Enterprise**：团队 profile、个人 vs 团队 merge、敏感策略、离线模型、SSO/RBAC/审计、组织 skill library、新人 onboarding（从团队 AI 历史生成项目 AI handbook）。

### 10.4 MVP 不做什么

云同步、完整 agent runtime、团队权限、浏览器插件、自动写入用户现有配置、一上来支持所有平台、把全部历史做 RAG 当唯一卖点、聊天 UI。

---

### 10.5 Cold-start / 低数据路径 + 多 Agent 边界（据 Codex 复审新增）⚖️

公开产品会遇到**新用户 / 历史太少 / 历史太敏感不愿扫描**，不能只服务重度用户：
- **反向导入**：从现有 `CLAUDE.md`/`AGENTS.md`/skills 反向解析为卡片（复用 OctoAudit Word→模板导入 pipeline，§14.1）。
- **问卷生成初始 pack** + **模板库**（常见工作流：plan-then-implement / release-checklist / research-with-sources）。
- **shadow 观察一周**再提炼；**低数据时禁止生成高置信结论**（置信度上限随样本量封顶）。
- **本地模型不可用** → 纯规则模式仍产出「重复指令候选」，不阻断 scan/review（与 §6.10 降级一致）。

**多 Agent 交叉 review 的执行边界**：cross-agent-review 是你的高频工作流，但 **MVP 不真的编排 Claude/Codex 互调**——Public MVP 只导出为 **Skill/Checklist**（提示「该让另一个 agent review」）；Private Dogfood 可手动触发多 agent；**自动编排进 V2+**。

---

## 第 11 章 商业化与开源

现在不急着定商业模式，但要把「不挡路、可演进」的结构先搭对。

### 11.1 与生态的关系（不正面打记忆三强）

OctoPerson 是**编译层**，不是存储层/运行时。Mem0/Letta/Graphiti/OpenMemory 可作为**导出后端**（把提炼结果 import 进去）；skillkit 作为**跨工具分发层**；Pieces/ccusage 作为**上游数据/权重源**。这种「中立编译器」定位更轻、更易被生态接受、锁定风险最低。

### 11.2 商业逻辑已被验证

SpecStory（用户量/企业客户/Stoa 据其官网、未独立核实）为「从 AI 编程历史编译规则/知识」**提供了商业化线索/初步信号**（非定论性「证明」）。OctoPerson 的差异化付费点：跨工具、输出更丰富（Skills/hooks/policies 而非单一 rules）、个人可拥有可迁移、证据可审查、可回滚。

### 11.3 可能路径（先证明价值，再选其一）

- **开源 core + 付费桌面版**：开源 CLI scanner/exporter；付费桌面 app 提供漂亮 review UI、自动更新、可视化报告、本地模型包。适合个人开发者市场。
- **Pro features**：多工具持续同步、高级 redaction、本地模型包、自动 skill generator、memory lint、profile diff、多设备加密同步。
- **Team/Enterprise**：团队 AI 经验沉淀、项目 agent onboarding、合规审计、私有部署、团队 skill library（更重，但更可能产生收入）。
- **生态集成（最轻）**：只做「Claude/Codex/OpenClaw/Hermes 历史 → OpenMemory/Letta/skillkit/Agent Skills」的转换器。

### 11.4 开源建议

core 走宽松协议（MIT/Apache-2.0）建生态与信任；隐私敏感工具尤其需要「可审计、本地优先、开源」来建立信任。桌面/团队增值闭源。

---

## 第 12 章 风险、开放问题与下一步

### 12.1 主要风险

1. **竞品抢跑**（skill-optimizer/SpecStory 已在场）→ 用「证据+跨工具+可回滚+三层控制」差异化，快速出 MVP。
2. **JSONL schema 漂移**（官方零承诺）→ 连接器版本化 + 宽容解析 + 未知桶。
3. **抽取质量不足，沦为「聪明的总结」**→ 规则信号 + 证据绑定 + 人工审查 + 回放评估，绝不输出无证据画像。
4. **隐私事故**（历史含真实 PII/secret）→ 三件套 secret 扫描 + 默认只读 + 脱敏 + sensitive-hold。
5. **规则膨胀 / memory drift**（越提炼越失控）→ 生命周期 + 上下文预算 + lint + 冲突优先级 + 版本治理。
6. **误触发惹烦用户**（AI「自作主张」）→ 触发解释 + 一键关掉 + 自动化分级默认保守。

### 12.2 开放问题

1. Claude/Codex/OpenClaw/Hermes 格式会变——connector 版本化到什么粒度？
2. Agent Skills 是否成跨平台事实标准（值得押注，但持续观察生态采用）？
3. 是否做个性化 adapter/微调？→ 第一版不建议，profile/skill 已够收益、隐私成本更低（ScribeAgent 证明微调有效但成本高）。
4. 用户愿审查多少候选？→ UI 必须聚合，先给 Top 20 高价值，而非 300 条。
5. 多身份 profile（公司/个人/研究/BD）——MVP 先用 scope 模拟，后升级 profile switching。
6. Codex 新出的 `memories_1.sqlite`/`goals_1.sqlite` 是否值得作为一等信号源（需持续观察其稳定性与语义）？
7. **使用形态画像 / 用户原型（§5.7）判得准吗？** 「专才 vs 通才 vs 编排者 vs 守门人」的自动判定需在真实用户上验证；初期应保守——只给「推荐策略 + 理由」由用户确认，不自动按原型套用，避免「把人塞进错的盒子」。
8. ~~Codex 是否已支持 lifecycle hooks？~~ **已核实关闭（2026-06，<https://developers.openai.com/codex/hooks>）**：Codex 确有 lifecycle hooks（10 事件、`PreToolUse` 可 deny/改写、`Stop` 等、仅 command handler）——§6.3/§6.7 已更正，硬门禁导出为 Codex hooks 而非仅 approval。

### 12.3 下一步（执行顺序，与 §14.12/§14.13 统一——据 Codex 复审）

1. **Octo 家族可复用性审计（§14.13）**：逐项判定 assistant-pack / audit-core / exportGate / propose-apply 哪些可直接复用、哪些需改造。
2. **抽 `octoperson-core` 骨架**（Node/TS DI 库，仿 audit-core）+ 定稿 schema（`workflow-pack.yaml` / Event / Episode / Workflow Card / evidence，含反证）。
3. 写 **CC + Codex** 连接器 + 宽容解析器 + Episode Segmenter（OpenClaw 作 dogfood adapter）。
4. 写脱敏层（gitleaks/trufflehog/detect-secrets + 自定义 PII + tool_result_summary）。
5. 在**你自己的真实历史**上跑第一版抽取，产出 10 张卡做「这像不像我」校验。
6. 做 Review UI + 导出 CLAUDE/AGENTS/Skills + marker 写入 + diff/备份/回滚。
7. 做最小回放评估（用你 2026-04 为切分点）+ 对标拆解 skill-optimizer / SpecStory。

> 完整分步实施计划见 `docs/IMPLEMENTATION_PLAN.md`。

---

## 第 13 章 完整来源索引

### 13.1 官方文档 / 标准（一手）

- Claude Code Directory <https://code.claude.com/docs/en/claude-directory>
- Claude Code Memory <https://code.claude.com/docs/en/memory>
- Claude Code Skills <https://code.claude.com/docs/en/skills>
- Claude Code Hooks <https://code.claude.com/docs/en/hooks>
- Claude Code Settings <https://code.claude.com/docs/en/settings>
- Claude Code Commands（含 `/insights`）<https://code.claude.com/docs/en/commands>
- Claude Code Data Usage <https://code.claude.com/docs/en/data-usage>
- Claude Code Issue #36091（SKIP_PROMPT_HISTORY bug）<https://github.com/anthropics/claude-code/issues/36091>
- Claude Code Issue #53516（JSONL schema 稳定性）<https://github.com/anthropics/claude-code/issues/53516>
- Codex CLI <https://developers.openai.com/codex/cli> · Features <https://developers.openai.com/codex/cli/features> · Reference <https://developers.openai.com/codex/cli/reference>
- Codex AGENTS.md <https://developers.openai.com/codex/guides/agents-md>
- Codex Skills <https://developers.openai.com/codex/skills>
- Codex Config（basic/advanced/reference）<https://developers.openai.com/codex/config-reference>
- Codex Approvals & Security <https://developers.openai.com/codex/agent-approvals-security>
- Codex Hooks（2026-06 核验：10 个 lifecycle 事件、PreToolUse 可 deny/改写）<https://developers.openai.com/codex/hooks>
- OpenAI 数据使用 <https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance>
- OpenAI Agent Improvement Loop <https://developers.openai.com/cookbook/examples/agents_sdk/agent_improvement_loop>
- OpenClaw 文档 <https://docs.openclaw.ai>（agent-workspace / tools/skills / cli/mcp / plugins/memory-wiki）· GitHub <https://github.com/openclaw/openclaw>
- Hermes Agent 文档 <https://hermes-agent.nousresearch.com/docs/>（memory / personality / profiles / profile-distributions）· GitHub <https://github.com/NousResearch/hermes-agent>
- Agent Skills 标准 <https://agentskills.io/specification>
- MCP <https://modelcontextprotocol.io/docs/getting-started/intro> · Servers <https://github.com/modelcontextprotocol/servers>
- LangSmith Evaluation <https://docs.langchain.com/langsmith/evaluation>

### 13.2 竞品 / 相邻项目

- skill-optimizer <https://github.com/hqhq1025/skill-optimizer>
- SpecStory <https://specstory.com/> · <https://github.com/specstoryai/getspecstory>
- skill-distillery <https://github.com/kylezantos/skill-distillery>
- agent-skill-creator <https://github.com/FrancyJGLisboa/agent-skill-creator>
- skillkit <https://github.com/rohitg00/skillkit>
- claude-memory-compiler <https://github.com/coleam00/claude-memory-compiler>
- observational-memory <https://github.com/intertwine/observational-memory>
- claude-self-reflect <https://github.com/ramakay/claude-self-reflect>
- claude-mem <https://github.com/thedotmack/claude-mem>
- claude-code-log <https://github.com/daaain/claude-code-log>
- codex-trace <https://github.com/PixelPaw-Labs/codex-trace>
- claude-tap <https://github.com/liaohch3/claude-tap>
- ccusage <https://github.com/ryoppippi/ccusage>
- Letta <https://github.com/letta-ai/letta> · Context Repositories <https://www.letta.com/blog/context-repositories>
- Mem0 <https://github.com/mem0ai/mem0> · OpenMemory MCP <https://mem0.ai/blog/introducing-openmemory-mcp>
- LangMem <https://langchain-ai.github.io/langmem/>
- Graphiti <https://github.com/getzep/graphiti>
- MemoryOS <https://github.com/BAI-LAB/MemoryOS>
- Cline Memory Bank <https://github.com/cline/cline/blob/main/docs/prompting/cline-memory-bank.mdx>
- Pieces LTM <https://pieces.app/features/long-term-memory>
- CLAUDE.md 生成器：claudegen / claude-md-generator / ClaudeForge

**经 DeepSeek 方案交叉补充的竞品/相邻项目**（存在性与定位为准，精确 star/指标存疑）：

- aizo（Rust 偏好权重引擎，输出数值化偏好档案；早期稿『→CLAUDE.md/USER.md/SOUL.md』未在其页面证实，已更正）<https://github.com/mmmarcinho/aizo>
- Engram（观察工作行为→持久记忆，本地；『多工具自蒸馏』为不准确描述，已更正）<https://github.com/lessthanno/engram-agent>
- agent-knowledge（跨 7+ 工具，自动蒸馏+secret 清洗+6 信号打分）<https://github.com/keshrath/agent-knowledge>
- Agentic-Stack（便携 `.agent/`，跨 10+ agent，人机审查协议）<https://github.com/codejunkie99/agentic-stack>
- Moltis（本地 Rust 多渠道 AI agent 服务器；早期稿『已支持从 CC/Codex/OpenClaw/Hermes 导入历史』未在其页面证实，**待核实**）<https://github.com/moltis-org/moltis>
- SelfCore（聊天导出→便携 `.self`，本地+AES-256）<https://github.com/rain021/selfcore>
- 其它参考：ramem、Memoir（git 语义记忆）、UPII、Prose、Mastra Observational Memory、Hippocamp

### 13.3 研究论文 / 评测

- AWM（Agent Workflow Memory）<https://arxiv.org/abs/2409.07429>
- ReUseIt <https://arxiv.org/html/2510.14308v1>
- ALLOY <https://arxiv.org/abs/2510.10049>
- ScribeAgent <https://arxiv.org/abs/2411.15004>
- ECLAIR（Automating the Enterprise…）<https://arxiv.org/abs/2405.03710>
- Trace2Skill <https://arxiv.org/abs/2603.25158>
- PM4Py.LLM <https://arxiv.org/html/2404.06035v1>
- PersonaMem <https://arxiv.org/html/2504.14225> · v2 <https://arxiv.org/html/2512.06688v1>
- LoCoMo <https://arxiv.org/abs/2402.17753>
- VARS / User Preference Modeling <https://arxiv.org/html/2603.20939v1>
- MemGPT <https://arxiv.org/abs/2310.08560>
- Mem0 <https://arxiv.org/html/2504.19413v1>
- Zep / Graphiti <https://arxiv.org/abs/2501.13956>
- MemoryOS <https://arxiv.org/abs/2506.06326>
- AMemGym <https://arxiv.org/pdf/2603.01966>
- MCP Threat Modeling <https://arxiv.org/html/2603.22489v1> · Zombie Agents <https://arxiv.org/pdf/2602.15654>

**经 DeepSeek 方案交叉补充的论文**：

- Don't Ask LLM to Track Freshness（确定性冲突解析 > LLM 判断，佐证本文 §7.4）<https://arxiv.org/html/2606.01435v1>
- 2605.12682 → 实际标题「Learning Transferable Latent User Preferences for Human-Aligned Decision Making」（早期稿误记为「CLIPR / 从最小对话学可执行规则」——经核验该 ID 实为『可迁移潜在用户偏好』，已更正；与本项目相关性弱于原描述）<https://arxiv.org/abs/2605.12682>
- A-MEM（Zettelkasten 动态记忆，演化检测）<https://arxiv.org/abs/2502.12110>
- From Logs to Agents（logs → 行为工作流图）<https://arxiv.org/abs/2603.07609>
- SkCC（跨框架 Skill 编译）<https://arxiv.org/html/2605.03353v1> · Agent Skills for LLMs 综述（ZJU）<https://arxiv.org/html/2602.12430v3>
- VirtualME（IDE log → 4D persona，FSE 2026）

### 13.4 安全工具

- gitleaks · trufflehog · detect-secrets <https://github.com/Yelp/detect-secrets> · skill-audit <https://github.com/pors/skill-audit>
- Unit 42 — AI Memory Poisoning <https://unit42.paloaltonetworks.com/indirect-prompt-injection-poisons-ai-longterm-memory/>
- OWASP LLM01:2025 <https://genai.owasp.org/llmrisk/llm01-prompt-injection/>

---

## 第 14 章 复用 Octo 家族既有资产（OctoAudit / UPersona / OctoDesk）⚖️

**关键判断：OctoPerson 不该从零造。** 完整读完你三个项目的审计与 knowledge 实现后发现——你的 Octo 家族**已经有一整套生产级、与 OctoPerson 几乎同构的基础设施**。OctoPerson 应作为家族一等成员**直接复用**，这会让 MVP 更快、与你现有生态一致、且天生更可信。

### 14.1 三项目 → OctoPerson 复用总表

| 来源 | 已验证资产 | OctoPerson 复用为 |
|---|---|---|
| **OctoAudit** | `assistant-pack` 格式（manifest+agents+workflows+templates+knowledge+validators，DI loader 按 version sync 到 userData）| 原生**可迁移 pack 格式**（§14.2） |
| OctoAudit | `audit-core` 纯 Node DI 库（deps 注入、in-memory SQLite、78 单测）| `octoperson-core`（§14.3、附录 F） |
| OctoAudit | `ReportReadinessResult` 三道门禁 + `ValidationIssue` + Word→模板导入 pipeline | 导出就绪门禁 + Linter Finding + 「反向导入已有 CLAUDE.md」（§14.6） |
| OctoAudit | `proposePatch → preview+diff+validation → 确认 → applyPatch` | review-first 的**生产级形态**（§14.7） |
| OctoAudit | TraceSink + audit_activity；`AuditTypeProfile`（可创建/版本化/导入的领域 profile + 版本快照 rollback）| 提炼活动日志；「工作方式领域」建模为可扩展资源 |
| **UPersona** | skill_pack 生命周期状态机（draft→eval_pending→evaluating→review_pending→approved→published→superseded/rolled_back/rejected）| 卡片生命周期（§8.5） |
| UPersona | Knowledge Item：`evidence_strength` + `stability_layer` + `content_hash` 幂等去重 + 双时间轴 + supersedes + `never-auto-applied` | 卡片/证据数据模型升级（已并入 §7.1） |
| UPersona | append-only `audit_logs` + SHA-256 hash 链 + 每日锚点；CI Linter（事件名/不可变性/scope/eval-threshold + 硬阻断）| 防篡改证据 lineage + Linter 即门禁（§14.6/§14.9） |
| UPersona | Skill Improvement Proposal（base_version+proposed+rationale+supporting_feedback）；storage-lifecycle 分层留存 + `stale/recompile_recommended` | 卡片改进提案；卡片存活/淘汰策略 |
| **OctoDesk** | QuickCapture「先存原文、异步派生」+ provenance(generatedByAI/model/promptVersion/inputHash) + 结构化规则(非自由 prompt) | 摄取理念（已并入 §6.1 架构第二原则） |
| OctoDesk | 真实 SKILL.md（两种模板）/ CLAUDE.md（558 行）/ AGENTS.md（95 行，CLAUDE 速查版）| 导出目标的真实模板（§14.10） |
| OctoDesk | quality-gate 分档（quick/standard/strict/full）+ check:secrets；exportGate L0–L3 | 导出门禁分级（§14.6） |

### 14.2 统一采用 assistant-pack 格式（直接复用 + 小扩展）

OctoAudit/OctoDesk 共用的 pack 格式已生产验证，且有现成 DI loader（`AuditPackResolver`：按 `manifest.version` `syncToRuntime` 到 userData，core 只读 runtime）、`list/get/enable/disable/importLocal/remove` + 三来源(builtin/local/remote)。OctoPerson **直接采用**，把 `provides` 映射成自己的三层：

- `agents/` → 提炼/校验 agent；`workflows/` → 提炼/导出流水线（`steps[].dependsOn/requiresConfirm/riskLevel` 正好做触发组合与确认门）；`templates/` → CLAUDE.md/AGENTS.md/SKILL.md 输出模板（带 `sections[].dataRequirements`）；`knowledge/` → 偏好/门禁知识；`validators/rules.json` → 导出 Linter 规则（completeness/format/logic）。
- **扩展两个字段**：`provenance`（这条来自哪些 session/证据）+ `reviewState`（已审/待审）。
- 复用 manifest 的 `version + sourceProvenance + tracePolicy + permissions.tools + appCompat`。

### 14.3 `octoperson-core`：仿 `audit-core` 的 DI 库

核心逻辑（读历史→提炼→校验→编译→导出）做成纯 Node DI 库，注入 `db / config / logger / modelProvider / packResolver / traceSink / clock / uuid / historyReader`。好处：不绑 Electron/不绑某平台、in-memory SQLite 可测、能被 CLI/桌面版/未来 OctoDesk 内嵌共用。这正是 audit-core 已验证的形态（78 单测全用 stub 跑）。

### 14.4 数据模型升级（已并入 §7.1 / §6.2）

吸收 UPersona Knowledge Item + OctoAudit Evidence：`evidence_strength`(source_backed/inferred/weak，弱证据不默认导出) + `content_hash`(SHA-256 幂等去重) + 证据带 `source_location`(sourceFile + sourceCell/range/page，像 OctoAudit 的 A1 单元格级溯源) + lineage 用 **append-only + hash 链**(prev_hash+row_hash，证据一旦记录不可改) + `stability` ≈ UPersona `stability_layer`。

### 14.5 卡片生命周期 → 见 §8.5

### 14.6 导出门禁与 Linter（三项目一致的范式，强烈建议落地）

把「导出前 Linter」做成三项目已验证的三层：
1. **就绪门禁**（OctoAudit `ReportReadinessResult`）：`ready/missingTypes/blockingMessages/suggestions`——证据不足/缺关键卡 → 阻断或降级草稿；
2. **导出 gate 分级**（OctoDesk exportGate L0–L3）：L0 本地保存(schema+大小)、L1 MCP 导出(policy)、L2 写回 CLAUDE/AGENTS(hook 就绪检查)、L3 分享/发布(审批+QC+chain)；
3. **CI Linter 即门禁**（UPersona）：schema 校验、scope 强制(无作用域全局卡不得静默创建)、不可变性(证据 lineage 不得改)、eval-threshold(机器可检阈值 + **硬阻断**：「无证据的卡不能发布」「越权的卡不能激活」「占位符未填不能 final」)。

另复用 OctoAudit 的 Word→模板导入 pipeline（headingHeuristics + aiSectionSplitter + 9 项 manifestValidator + ZIP-slip/.docm 安全）做「从已有 CLAUDE.md/AGENTS.md **反向导入**」。

### 14.7 review-first 的生产级形态（OctoAudit proposePatch）

AI 提炼/修订统一走 `propose → {afterPreview, diff, validation} → 用户三栏对比确认 → apply`。AI 永不静默落库——UPersona 的 `never-auto-applied` 在代码层强制了同一理念。这把 §5.1「用户全程参与」从理念变成现成实现。

### 14.8 「先存原文、异步派生」摄取 → 见 §6.1 架构第二原则

OctoDesk QuickCapture 的共识：「先保存原文，再异步后处理；原文进统一事实库，AI 派生结果单独存储并带 provenance」，且摄取规则是**结构化的**（非自由 prompt，防注入，`saveRaw` 强制 true）。OctoPerson 摄取历史时照此分层。

### 14.9 家族级审计约定（直接对齐）

三项目都用同一套：append-only 审计日志 + SHA-256 hash 链 + 每日锚点(长留存) + 事件名 `<resource>.<past_tense>[.modifier]`（CI lint 守门）。OctoPerson 的提炼/审查/导出/回滚事件直接沿用这套 `AuditEnvelope` 约定，和现有生态一致、可跨产品聚合审计。

### 14.10 真实导出模板（以 OctoDesk 文件为范本）

OctoPerson 要生成的文件，直接拿 OctoDesk 真实文件做模板：
- **CLAUDE.md**（含「冻结区域 / 明确不做 / Key Design Decisions / 审计体系」段；更新日志带日期前缀）；
- **AGENTS.md**（CLAUDE 的 bullet 速查版，边界**引用不重复**，语气更强、适合机器读）；
- **两种 SKILL.md**：设计系（frontmatter `name/description/user-invocable` + 正文引用 references/ + `Hard rules — do not violate`）；内置（`name/description` + `## Instructions`(编号步骤) + `## Examples`(含输出模板)）。要点：`description` 是**触发描述**含场景关键词、Instructions 必须有可执行步骤、输出必须给真实模板。

### 14.11 不照搬清单

业务特定内容（能源/碳核查国标、persona 内容生成）、Electron 主进程 IPC、移动端三端、各自 License 强制细节——域不同，不照搬；但**机制**（pack loader、gate、linter、hash 链、propose/apply、DI core、审计约定）全部可复用。

### 14.12 对 MVP / 路线图的影响

这层复用把 §10 的 MVP 显著提速：pack 格式、core DI 骨架、gate/linter/审计机制、propose→apply 审查流、SKILL/CLAUDE 模板**都已有现成实现可移植**。统一执行顺序（与 §12.3 一致）：**先做 §14.13 可复用性审计 + 抽 `octoperson-core` 骨架 → 定 schema → 写 CC/Codex 连接器**，而不是从空白起步、也不是先写 connector。

### 14.13 Octo 家族可复用性审计（据 Codex 复审：从「结论」改为逐项判定）⚖️

> ⚠️ 复用前必须逐项核实**许可证/归属、依赖、技术栈匹配**——OctoPerson 走 Node/TS，与 OctoAudit(Node) 兼容，与 UPersona(TS/Cloudflare) 思路兼容；OctoDesk(Electron) 取范式不取运行时。

| 资产 | 来源 | 许可/归属 | 依赖 | 可直接复用 | 需改造 | 风险/备注 |
|---|---|---|---|---|---|---|
| assistant-pack 格式 + loader | OctoAudit | 自有 | Node | 大部分 | manifest 扩展 provenance/reviewState | ✅ 技术栈兼容 |
| `audit-core` DI 范式 | OctoAudit | 自有 | better-sqlite3 | 范式直接复用 | 抽成 `octoperson-core`、换领域 | 需抽包、去 Electron 耦合 |
| ReportReadiness/exportGate/ValidationIssue | OctoAudit | 自有 | Node | 思路+部分代码 | 适配到导出就绪门禁 | ✅ |
| propose→preview+diff+validation→apply | OctoAudit | 自有 | Node | 思路直接复用 | review UI 重写 | ✅ review-first 现成形态 |
| 生命周期状态机 + evidence 模型 | UPersona | 自有 | D1/Drizzle | **思路复用** | schema 重写为本项目 | 领域耦合，不照搬表 |
| append-only + hash 链审计 | UPersona/OctoDesk | 自有 | — | 机制复用 | — | ✅ |
| SKILL/CLAUDE/AGENTS 模板 | OctoDesk | 自有 | 无 | 范式复用 | 文案替换、去业务规则 | 不能照搬业务内容 |
| Electron IPC / 移动端 / License 强制 | 各项目 | 自有 | 重 | ❌ 不复用 | — | 域不同 |

结论：**机制层（pack/loader/gate/linter/hash 链/propose-apply/DI core/审计约定）可复用度高且技术栈兼容；数据 schema 与领域逻辑需为本项目重写。** 故第一步是抽 core 骨架 + 这张审计表逐项落实，而非直接 fork。

---

## 附录 A：`workflow-pack.yaml` 最小可行 schema（草案；canonical IR，`profile.yaml` 是其子文件）

```yaml
version: 1
metadata:
  generated_at: string
  generator: octoperson@opus-1.0
  source_snapshots: [ { id, source, path_hash, date_range:[a,b], session_count } ]
identity_profiles: [ { id, name, description, default: bool } ]
items:
  - id: string
    kind: user_profile|preference|anti_preference|workflow|quality_gate|
          project_rule|skill_candidate|environment_fact|safety_rule
    profile_id: string
    scope: { level, target }
    statement; trigger[]; preconditions[]; steps[]; postconditions[]; fallback[]; not_applicable[]
    confidence: number
    stability: stable|evolving|transient|deprecated
    sensitivity: low|medium|high|secret
    lifecycle: { first_seen, last_seen, valid_from, valid_to, superseded_by }
    automation_level: L0..L5
    evidence: [ { source, session_id, event_ids[], timestamp, excerpt_redacted,
                  evidence_type, from_correction, cross_project } ]
    conflicts_with: [id]
    recommended_carrier: claude_md|agents_md|skill|hook|policy|project_file|references|none
    carrier_rationale: string
    exports: { claude_md, agents_md, agent_skill, hook, mcp_memory, openclaw, hermes, markdown_kb }
    review: { status, note }
review: { source_sessions, accepted, pending }
```

## 附录 B：候选 Skill / Workflow Card 类型（源自你的真实模式）

| Skill / Card | 触发场景 | 输出 |
|---|---|---|
| plan-then-implement | 复杂代码/架构/重构/发布 | 方案→实施计划→风险→执行→验收总结 |
| cross-agent-review | 重要改动/多方案 | Claude↔Codex 交叉 review，找风险/遗漏/反例 |
| release-checklist | 打包/合并分支/发布前 | 分支/diff/版本/签名/构建/真机测试门禁 |
| device-test-gate | 移动端打包后 | 禁止把 build 成功当真机验证，未测则标未验证 |
| research-with-sources | 深度调研/公开资料 | 带可验证来源的 Markdown 报告 |
| doc-with-download-link | 生成文件 | 最终回复必含下载链接（来自你的高频纠错） |
| ui-review-before-image | UI 截图评审 | 先列规范问题，再生成 demo 图 |
| multi-ai-plan-merge | 多份 AI 方案 | 对比、判断、合并主方案 |
| contract-review-three-pass | 合同/协议/邀请函 | 风险审查 + 修订版 + 复核三遍 |

## 附录 C：同一条工作流跨 Agent 导出映射（示例）

中间表示 `plan_review_execute`（automation_level L2，code_edit/branch_merge/package_release/external_publish 前需确认）导出为：

> ⚠️ 据 Codex 复审收紧：以下均为 **guardrail/advisory**，非完整 enforcement；hook 写 JSON 走 §8.6 的 JSON patch 契约。

- **Claude Code**：CLAUDE.md 简短 working agreement + `~/.claude/skills/plan-review-execute/SKILL.md` + Stop hook（语义 = `final_response_continue`：缺 tests/build/未验证项时**让 agent 再跑一轮补做**，非「拒绝最终回复」）。
- **Codex**：`~/.codex/AGENTS.md` 的 Working agreements + `~/.agents/skills/plan-review-execute/SKILL.md` + PreToolUse/approval guardrail（破坏性操作前确认；best-effort，不拦非 shell/WebSearch）。
- **OpenClaw**：`workspace/AGENTS.md` + `workspace/skills/plan-review-execute/SKILL.md`（单行 JSON metadata）+ `MEMORY.md` 追加一条「用户偏好重要实现先交叉 review」（exec approvals 才是开箱 enforceable，仅 exec）。
- **Hermes**：`profiles/coder/USER.md`（≤1375 字符，frozen snapshot 下个 session 生效）+ `skills/dev/plan-review-execute/SKILL.md`（description 尽量短；`≤60 字符`官方未证实，仅 `name ≤64` 有据）+ `AGENTS.md` 项目规则；打包进 distribution（排除清单见 §6.3）。

## 附录 D：第一版 Extractor Prompt 思路

- **Profile extractor**：只抽显式陈述或强重复；不臆测身份；区分长期偏好 vs 一次性指令；每条附 evidence id；标 sensitivity 与 scope；严格 JSON。
- **Workflow extractor**：找重复多步流程；输出 name/trigger/preconditions/steps/postconditions/fallback/anti-pattern/evidence/是否应成 Skill。
- **Scope classifier**：判 global/tool/project/repo/directory/task_type；证据有限时倾向窄作用域；单项目证据**绝不**标 global。
- **Conflict resolver**：给带时间戳与证据的候选，识别重复/矛盾/过期；新证据明确取代→标 `superseded_by`；不确定→两者都留 + 请人工审查。

## 附录 E：本机勘探数据明细（脱敏）📂

| 项 | 实测值 |
|---|---|
| Claude Code 项目数 / session 数 / 体积 | 52 / 1203 / 1.8GB |
| Claude history.jsonl prompt 数 | 4239 |
| Claude 已有用户级 skills | paseo 套件、skill-creator、docs-site-gen、image2code、vibe2test、app-store-screenshots、task-dashboard 等 |
| Codex session 数 / 体积 / 时间跨度 | 870 / 6.9GB / 2025-09 → 2026-06 |
| Codex 全局 AGENTS.md | 0 字节（空，沉淀空间实证） |
| Codex 新结构 | memories_1.sqlite / goals_1.sqlite / logs_2.sqlite(953MB) / ambient-suggestions / archived_sessions |
| OpenClaw agent / workspace 数 | 18 / 18（Alice/Iris/Athena/Mira/Vera/Luna… 流水线）|
| OpenClaw 自建 wiki | concepts/decisions/lessons/projects + wiki-ingest/query/lint + _index.json + draft/active 状态机 |
| OpenClaw USER.md | ~20 行（稀疏，沉淀空间实证） |
| Hermes 版本 / 记忆上限 | v0.14.0 / MEMORY.md ~2200 字符、USER.md ~1375 字符 |
| 噪音实测 | `/clear` 933 次等斜杠命令 + 粘贴代码占据高频 |
| 隐私实测 | history 中真实邮箱 PII 重复出现 9 次 |
| 项目体系 | Octo 系列（OctoReport/OctoMonitor/OctoPerson/OctoMCP…）+ KompasAI/PETA 主力商业项目 |

> 说明：以上为本机只读勘探的聚合结果，已脱敏；具体 PII/secret 内容不在本文呈现，原始 transcript 未复制、保留原位。

---

## 附录 F：参考代码结构（融合 DeepSeek 模块树）

```
octoperson/  (pnpm monorepo · Node/TypeScript — 详见 §6.9 与 docs/02_ARCHITECTURE.md)
  packages/
    core/         # octoperson-core：纯逻辑 DI 库(仿 OctoAudit audit-core)，无 IO 副作用、可单测
      schemas/    event · episode · candidate · workflow-card · evidence · pack · policy (Zod)
      extract/    rule-signals · llm-extractors · episode-segmenter(§6.2)
      consolidate/ dedupe · conflict · scoring(confidence/impact/risk/export_priority,§7.3) · scope
      strategy/   usage-shape · carrier-router        # §5.7
      budget/     context-budget                       # §5.8
      lifecycle/  state-machine · install-matrix(§8.7)
      versioning/ snapshot · packager · rollback       # git-backed
      eval/       replay · metrics
    connectors/   base · claude-code · codex   (+ openclaw · hermes = dogfood/V1.5)  # 宽容解析
    redaction/    secrets(gitleaks/trufflehog 子进程) · pii · path · tool-result-summary(§9.5)
    index/        sqlite(better-sqlite3)+fts5 (+ 可选向量)
    providers/    model-provider 抽象: local(Ollama) · host-cli(experimental,§6.10) · byok
    exporters/    claude · codex · openclaw-official · openclaw-custom-wiki · hermes · agent-skill · mcp-memory · diff/marker
    linter/       contradiction · length · sensitivity · safety · scope
    cli/          octoperson 入口(clipanion/commander)
    review-ui/    TUI(Ink) 或本地 web(React)
  templates/  tests/(fixtures: sample-claude.jsonl / sample-codex.jsonl)  docs/  examples/
```

> 据 Codex 复审，技术栈与 §6.9 对齐为 **Node/TypeScript**（早期 Python 结构已废弃）。核心是 `packages/core`（octoperson-core）DI 库，仿 OctoAudit `audit-core`，可被 CLI / review-ui / 未来 OctoDesk 内嵌复用。OpenClaw/Hermes connector 标 **dogfood/V1.5**，非公开 MVP 一等（双轨见 §10.1）。执行顺序：**先 core skeleton + 复用性审计(§14.13) → schema → connector**（见 §12.3）。完整工程文档见 `docs/`。

---

## 附录 G：证据台账（Evidence Ledger）⚖️

> 据 Codex 复审新增。把高价值事实按等级记录，区分 **实测 / 官方核验 / 第三方自述 / 推断**。本台账由 2026-06 三路联网+实机核验生成；「状态」列的更正均已回写正文。

**等级图例**：🟢 官方/实测（高可信）｜🟡 第三方自述（需复核）｜🟠 产品判断/推断｜❓ 未能核实。

| Claim | 等级 | 来源 | 日期 | 状态 / 影响 |
|---|---|---|---|---|
| CC transcript `~/.claude/projects/{enc-cwd}/{uuid}.jsonl`，每事件挂 cwd/gitBranch/sessionId | 🟢 官方+实测 | code.claude.com + 本机 | 2026-06 | ✅ 影响 connector/作用域归因 |
| CC hooks：多组事件（约 29+，PreToolUse 可阻断+改输入、Stop 等） | 🟢 官方 | docs/hooks | 2026-06 | ✅ **早期『31』为误，已更正** |
| CC CLAUDE.md 4 层作用域、@import 4 hops、建议 ≤200 行 | 🟢 官方 | docs/memory | 2026-06 | ✅ 早期『5 层』修正为 4 层 |
| CC skills：desc+when_to_use ≤1536 字符、skillListingBudgetFraction 默认 0.01 | 🟢 官方 | docs/skills | 2026-06 | ✅ 影响 budget compiler |
| 「SKILL.md ≤500 行」 | ❓ | 官方无此数字（仅 CLAUDE.md ≤200） | 2026-06 | ❓ 不作为硬约束 |
| CC `SKIP_PROMPT_HISTORY` 禁用全部 transcript | 🟢 官方 | issue #36091 / settings | 2026-06 | ✅ Closed as not planned，视为预期行为 |
| CC `/insights`、auto memory(200 行/25KB)、`claude -p --output-format json` | 🟢 官方 | docs | 2026-06 | ✅ headless 复用现有鉴权（非「无需认证」） |
| CC 数据训练：Consumer 可开(含 Claude Code)/商业默认不训 | 🟢 官方 | data-usage | 2026-06 | ✅ 影响 §6.10 后端权衡 |
| Codex sessions `YYYY/MM/DD/rollout-*.jsonl`、AGENTS.md 32KiB、approval/sandbox 值、`codex exec` | 🟢 官方+实测 | developers.openai.com + 本机 | 2026-06 | ✅ |
| Codex 用户级 skill = `~/.agents/skills/`（非 `~/.codex/skills/`） | 🟢 官方 | docs/skills | 2026-06 | ✅ 影响 exporter |
| Codex hooks：10 事件、PreToolUse deny/`updatedInput`、仅 command handler | 🟢 官方 | docs/hooks | 2026-06 | ✅ **早期『Codex 无 hooks』已更正**；硬门禁可导出为 hook |
| OpenClaw：workspace 文件全、daily `YYYY-MM-DD-HHMM.md`、skills 6 级、mcp 9 工具 | 🟢 官方+实测 | docs.openclaw.ai + 本机 | 2026-06 | ✅ 早期 5 级/8 工具/日期格式已更正 |
| OpenClaw 硬门禁：exec approvals + plugin `before_tool_call`(可阻断) + 通知型 hooks | 🟢 官方 | docs | 2026-06 | ✅ 矩阵=「部分」 |
| Hermes：MEMORY 2200/USER 1375、frozen snapshot、SOUL slot#1、distribution exclude 清单 | 🟢 官方+实测 | docs + 本机 | 2026-06 | ✅ exclude 清单已补全 |
| Hermes「SOUL.md 不放流程」 | 🟠 社区惯例 | 实践建议 | 2026-06 | ⚠️ **非官方约束**（本机 SOUL 实含流程） |
| Hermes skill `description ≤60 字符` | ❓ | 官方未证实（name ≤64 有据） | 2026-06 | ❓ 按「一行尽量短」 |
| Hermes 硬门禁：blocklist(不可绕过)+approval+Tirith；无可编程 PreToolUse hook | 🟢 官方 | docs/security | 2026-06 | ✅ 矩阵=「有限」 |
| 本机规模：CC 1203 session / Codex 870 / OpenClaw 18 agent；空 AGENTS.md；稀疏 USER.md；邮箱 PII×9；`/clear`×933 | 🟢 实测 | 本机只读(脱敏) | 2026-06 | ✅ 支撑 §1.2/§1.3/§9.5 |
| 论文 arXiv ID 与竞品 repo（本轮抽样核验） | 🟢 核验(抽样) | arxiv.org / github.com | 2026-06 | ✅ 本轮抽样均可访问、未见编造；个别定位已更正（aizo/engram/moltis/CLIPR）。**单条来源以各自页面当时状态为准**，repo 改名/论文撤稿需复核 |
| aizo/Engram/Moltis/CLIPR 的定位描述 | 🟡→已更正 | 各 repo / arxiv 页 | 2026-06 | ⚠️ 早期(继承 DeepSeek)定位不准，已逐条更正(§3.6/§13.2/§13.3) |
| SpecStory 用户量/企业客户/已生成规则数 | 🟡 第三方自述 | specstory.com | 2026-06 | ⚠️ **需复核**，正文已标「据其官网」 |
| 「OpenClaw/Hermes 进 MVP」 | 🟠 产品判断 | 实测+用户现状 | 2026-06 | ⚠️ 已收敛为**双轨**(§10.1)：私有 dogfood 一等、公开 MVP=CC+Codex |
| 「技术栈走 Node/TS」 | 🟠 产品判断 | 家族复用一致性 | 2026-06 | ⚠️ 决策(§6.9)，待原型验证 |

---

*— 全文完。本蓝图为 Claude Opus 4.8 独立撰写，融合 9 轮对话、本机实测、4 路联网核验，并与 DeepSeek 设计规格书做了交叉校验与融合（见 §3.6）；与 ChatGPT v1.3 的差异处均标「⚖️ 独立判断」，事实纠正处见 §0.2、§6.3。下一步建议见 §12.3。*

