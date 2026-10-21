# OKF（Open Knowledge Format）对 OctoPerson 的借鉴价值报告

> **撰写**：Claude Opus 4.8（1M context），2026-06-16
> **方法**：① 第一手通读 OctoPerson 源码（9 包 Node/TS monorepo）并在本机跑通完整管线（`scan→index→distill→review→compile`，用合成 fixture，产出真实卡片与 pack）；② 两路后台 agent 分别做 OKF 源码级深读（SPEC.md + `enrichment_agent` 全部 Python 源）与生态/定位网络调研，全部结论带可验证来源 URL。
> **被研究对象**：`GoogleCloudPlatform/knowledge-catalog`，子目录 `okf/`（Google Cloud 于 2026-06-12/13 发布的 OKF v0.1，Apache 2.0）。
> **一句话**：**OKF 用一个大厂新标准，独立地、几乎逐字地背书了 OctoPerson 的全部核心主张（人/agent 可读、可版本化、可审查、可移植、progressive disclosure、graph-shaped）——但 OKF 故意停在「极简、极宽容、不可执行的知识百科」一端，而 OctoPerson 的护城河恰恰在 OKF 留白的另一端（typed 关系、严格 schema、可强制门禁、人审、生命周期、回滚、证据脱敏）。所以借鉴 OKF 的正确姿势是「拿它的格式哲学与消费端工程，不拿它的宽容契约」。**

---

## 0. 执行摘要（先给结论）

### 0.1 OKF 是什么（30 秒版）

OKF 把「围绕数据与系统的知识/元数据/上下文」表示成**一棵 markdown 文件目录树，每个文件 = YAML frontmatter + markdown 正文**。核心信条（SPEC 原文）：

> "There is no schema registry, no central authority, and no required tooling. **If you can `cat` a file, you can read OKF; if you can `git clone` a repo, you can ship it.**"

它的「贡献是格式本身」，配套的 enrichment agent（自动产出）和 visualizer（自动消费）只是两端的概念验证（PoC）。规范极简到**全规范只有一个必填键 `type`**，其余全部可选；消费者被强制要求**宽容**（未知 type、未知字段、坏链、缺 index 都不得拒绝 bundle）。

### 0.2 与 OctoPerson 的关系：高度同构，但定位正交

| 维度 | OKF | OctoPerson |
|---|---|---|
| **本质** | 给 agent 的「开放、可移植、宽容的知识**百科**」 | 给 agent 的「可审查、可执行、可回滚的工作方式**契约**」 |
| **回答的问题** | 「（关于数据）**知道什么**」 | 「（关于这个人）AI **该怎么协作、并被强制执行**」 |
| **核心单位** | concept（一个 `.md`） | Workflow Card（一条 JSON 卡片） |
| **canonical 存储** | **markdown + frontmatter** | **JSON 卡片 + YAML manifest** |
| **契约强度** | 极弱（仅 `type` 必填，consumer 永不拒绝） | 极强（Zod `.strict()` + `superRefine` + fail-closed lint） |
| **关系表达** | 无类型有向边（markdown 链接） | 有类型（`conflicts_with`/`superseded_by`，用 ID 引用） |
| **人审/生命周期/回滚** | 无 | 全有（15 态生命周期机、marker 回滚、冲突优先级） |
| **隐私/脱敏** | 无（catalog 元数据本就公开） | 核心（Local↔Export 证据双类、hash 链、secret 扫描） |

**关键张力（本报告的引擎）**：OctoPerson 的价值主张文档（`docs/00_EXECUTIVE_BRIEF.md`、蓝图「为什么 OKF」式论证）逐条对应 OKF 的「Why OKF」——human/agent-readable、version-controllable、portable、diffable、progressive disclosure、graph-shaped——**但 OctoPerson 自己的 canonical 卡片却存成 `workflow-cards/*.json`**（本机实测，见 §2.2）。JSON 卡片：人不能舒服地 `cat`、LLM 读起来不如 markdown 自然、git diff 噪声大、Obsidian/Notion/MkDocs 无法直接渲染、用户 review 时面对的是一堵 JSON 墙。OKF 恰好把这件事想透了：**「frontmatter 放你要查询/过滤/索引的少数字段，body 放人和 LLM 真正要读的散文」**。这是 OctoPerson 可借鉴的最大单点。

### 0.3 借鉴清单（按价值排序，详见 §4）

**A 档·理念与格式（高价值，触及产品骨架）**
1. **把 Workflow Card 的 canonical 存储改为 markdown + frontmatter**（kind→type 进 frontmatter，statement/steps/trigger/fallback 进正文）——立即获得「人 cat 即读 / git diff 干净 / Obsidian 可渲染 / LLM verbatim 摄取 / review 直接读」。
2. **把「Personal Workflow Pack」提升为一个命名的、有 SPEC 的开放格式**（format-as-product）——这是 OKF 最深的产品哲学：格式独立于 producer/consumer，第三方可 produce、可 consume。
3. **给 pack 加 `index.md` 逐层导航**（progressive disclosure）——直接服务 OctoPerson 已高度关注的 context budget。
4. **把卡片间关系从 ID 引用升级为 markdown 链接 + 反向链（backlinks）**——但吸取 OKF 被社区批评的教训，**保留类型**（OctoPerson 比 OKF 更需要 typed edges）。

**B 档·功能与工程模式（中高价值，可增量落地）**
5. **照搬 OKF 的单 HTML 自包含可视化器范式做 Review UI**——把 pack 当 JSON 内嵌进单文件、Cytoscape 画卡片关系图、点开看证据/生命周期/打分、backlinks 前端反转、按 scope/status 过滤；可离线分享给用户审查。这是与 OctoPerson review 环节天然契合、ROI 最高的一项。
6. **LLM-as-crawler 的「工具内硬护栏」九门**——若 OctoPerson 未来做「联网补充规则来源/取证」，直接照搬 `fetch_url` 的 `WebState` 九道 guard（尤其「计数器在 fetch 前自增防重试绕过」「只允许 seed 可达图内 URL」「策略层与 I/O 层分离」）。
7. **防退化增量护栏**——OKF 写文档时拒绝「让既有文档变瘦（schema 字段/citation 变少）」的写入，与 OctoPerson「先存原文证据、异步派生、artifact 版本化」同源，可互相印证并补强 marker re-apply / 卡片 merge。

**C 档·代码可直接借走的片段**（§4.8）：viz 单 HTML 四占位符内联打包、backlinks 前端反转、index 自底向上重建、`fetch_url` 九门、`document.serialize` 的 frontmatter+body 序列化。

### 0.4 明确不该照搬的（边界，详见 §5）

- ❌ **「consumer 永不拒绝 + 仅 type 必填」**——这会摧毁 OctoPerson 的 fail-closed lint、严格 Zod、enforceable hooks。OctoPerson 是**契约**，不是百科。
- ❌ **无类型有向边**——HN 评论区对 OKF 的头号批评；OctoPerson 表达「工作流依赖 / 门禁触发 / 工具分工」必须 typed。
- ❌ **把一切都 markdown 化**——`install_matrix`、hash 链 `export-evidence.jsonl`、打分等机器台账，保持 JSON/YAML 更合适。正确形态是**混合**：卡片正文 markdown 化，机器台账保持结构化。

---

## 1. OKF 事实层（带来源）

### 1.1 定位、发布、与 Dataplex 的关系

- **「format, not platform」**：Google Cloud（Data Cloud / Data Analytics 团队）于 **2026-06-12/13** 发布 OKF v0.1，Apache 2.0。开放规范，不绑定任何云/数据库/模型/agent 框架，永不要求专有账号或 SDK。明确欢迎 Google 产品之外的替代实现与采用。（发布日期媒体间有 6/12 vs 6/13 出入，Google 博客本身标 6/13，属报道时差，非事实冲突。）
  来源：[Google Cloud Blog](https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing/)、[GitHub okf/SPEC.md](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md)、[MarkTechPost](https://www.marktechpost.com/2026/06/16/google-cloud-introduces-open-knowledge-format-okf-a-vendor-neutral-markdown-spec-for-giving-ai-agents-curated-context/)
- **「Knowledge Catalog」就是改名后的 Dataplex**：Google 官方文档原文「As of April 10, 2026, Dataplex Universal Catalog is now called Knowledge Catalog」。OKF 是 Google 给自家 catalog 产品配的**对外开放交换格式**——产品仍是专有服务，但喂入/导出的知识用开放的 OKF。这正是「可移植格式与商业平台共存」的范本。
  来源：[Knowledge Catalog for AI agents](https://docs.cloud.google.com/dataplex/docs/ai-overview)、[build agent to enrich metadata](https://docs.cloud.google.com/dataplex/docs/build-agent-to-enrich-metadata)

### 1.2 规范要点（SPEC.md，v0.1 Draft）

- **概念文档**：每个 concept = 一个 UTF-8 markdown 文件 = `---\n<yaml frontmatter>\n---\n\n<markdown body>`。
- **最小必填集 = 唯一一个键 `type`**（短字符串，如 `BigQuery Table`/`Playbook`/`Reference`，**不中心化注册**，consumer 必须容忍未知 type）。`title`/`description`/`resource`(URI)/`tags`/`timestamp`(ISO 8601) 全是 **Recommended**，非必填。
- **自由扩展靠两条软约束**：producer **MAY** 加任意键；consumer **SHOULD** 在 round-trip 时保留未知键、**SHOULD NOT** 因未识别字段而拒绝文档。「最小必填 + 自由扩展」的全部机制就是这两句话。
- **保留文件名只有两个**：`index.md`（目录清单，**不允许 frontmatter**，用于 progressive disclosure）、`log.md`（变更历史，ISO 日期分组、最新在前）。其余 `.md` 全是概念文档。**版本号 `okf_version: "0.1"` 只允许出现在 bundle 根的 index.md**。
- **关系 = markdown 链接 = 无类型有向边**：「A link from concept A to concept B asserts a relationship」；推荐 bundle-relative 绝对路径（`/tables/customers.md`，移动文档时更稳）。**断链是硬容忍**：「Consumers MUST tolerate broken links — a link whose target does not exist is not malformed.」
- **Conformance 只有三条**：① 每个非保留 `.md` 有可解析 frontmatter；② 每个 frontmatter 有非空 `type`；③ 保留文件名出现时遵循其结构。其余皆软指导。
- **Non-goals**：不定义概念类型分类法、不规定存储/查询基础设施、**不取代领域 schema（Avro/Protobuf/OpenAPI），只 reference 不 subsume**。
  来源：[okf/SPEC.md](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md)
- **一处规范与实现的张力**（值得 OctoPerson 注意）：SPEC 推荐 `/`-开头的绝对链接最稳，但参考实现的 BQ-pass system prompt 明确「Never start a link with `/`」、只产相对链接；visualizer 也只解析相对/同级 `.md` 链接。即「规范允许两种、参考实现只用一种」——**规范的宽松度 > 实现的实际约束**。这提醒：开放格式的 SPEC 与你自己的 producer 自律可以、且应该是两层。

### 1.3 三件参考实现

1. **enrichment agent**（Google ADK + Gemini `gemini-flash-latest`，经 Vertex AI）：**两遍**。BQ-pass 遍历 BigQuery 每表/视图，用列名/类型/描述起草 concept；web-pass 把 LLM 当 crawler，从 seed URL 出发抓授权网页文档，对每页决策 enrich/mint reference/skip，补 citations、表间 join path、业务解释。Source 接口可插拔（BigQuery 是第一个实现）。
2. **visualizer**（`visualize` 子命令）：产出**单个自包含 HTML**——把 bundle 当 JSON blob 内嵌，CSS/JS 内联，仅 Cytoscape.js 3.28.1 + marked 12.0.0 走 CDN；力导向图、按 type 着色、detail 面板渲染 markdown、"Cited by" backlinks、搜索/类型过滤/布局切换。无后端、数据不出页面。
3. **三个样例 bundle**：GA4 电商、Stack Overflow、Bitcoin 公共数据集。
  来源：[Google Cloud Blog](https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing/)、[TechTimes（Cytoscape.js + marked）](https://www.techtimes.com/articles/318416/20260615/google-cloud-open-knowledge-format-turns-scattered-org-knowledge-agent-ready-bundles.htm)

### 1.4 producer/consumer 解耦在代码里的物理体现

边界 = `Source`(ABC) + `ConceptRef`(源无关统一中间表示) + 工具分层（`source_tools` 读 / `bundle_tools` 写）：

```python
# sources/base.py
class Source(ABC):
    @abstractmethod
    def list_concepts(self) -> list[ConceptRef]: ...
    @abstractmethod
    def read_concept(self, ref: ConceptRef) -> dict: ...
    def sample_rows(self, ref, n=5): return None  # 可选
```

读侧工具（`list_concepts`/`read_concept_raw`/`sample_rows`）依赖 Source；写侧工具（`write_concept_doc`/`read_existing_doc`）**只跟磁盘 OKF 文件打交道、完全不依赖 Source**。二者唯一耦合点是 `concept_id`（slash-joined 字符串）。**换数据源 = 写一个 Source 子类，导出侧、prompt、viewer 一行不用改。** 目录层级（tables/references/…）也不写死，而是来自 `ConceptRef.id` 的第一段。

### 1.5 web pass 的「工具内硬护栏」（下游工程最关心）

设计要点：**LLM 只能「请求」一个 URL，准入判定 100% 在 `fetch_url` 工具内对 `WebState` 强制，prompt 无法说服工具放宽。** 九道 guard 按序：scheme → host 缺失 → **allowed-hosts** → path-prefix → denied-substring → visited 去重 → **max-pages** → **depth 可达性（不在 seed 爬图里的 URL 一律拒）** → max-depth。两个关键细节：① `fetched_count` 在真正 fetch **之前**自增，防止失败重试绕过预算；② 子链接以 `child_depth = depth+1` 注册，**LLM 凭空构造的 URL 因「不可达」被拒**。底层 `fetcher.py` 纯 I/O（抓取 + markdownify + 40KB 截断），**无任何策略**——干净的「策略层 ↔ I/O 层」分离。

### 1.6 OKF 在版图里的定位（生态调研结论）

**继承的（非首创）**：markdown+YAML frontmatter 当知识载体（Jekyll 2008 普及、Hugo、Obsidian Properties、Notion 延续 15+ 年）；纯文本+git 做知识（Docs-as-Code / Knowledge-as-Code 运动）；`*.md`+frontmatter 当 agent 可消费单元（[llms.txt](https://llmstxt.org/) 2024、[AGENTS.md](https://agents.md/)、Anthropic [Claude Skills](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview) 的 SKILL.md 三级渐进披露）；progressive disclosure（Claude Skills、llms.txt 链接导航）；开放元数据标准（[Egeria](https://egeria-project.org/standards/overview/) 800+ 类型、Apache Atlas、[ODCS 数据契约](https://github.com/bitol-io/open-data-contract-standard)）；agent 自动产元数据文档（Databricks「>80% 表元数据更新已 AI 辅助」、AWS Glue+Bedrock、DataHub）。

**真正新颖的**：① **极简+极宽容的消费契约**（仅 `type` 必填 + 「consumer 永不拒绝」，专为 agent 自动生成+持续演进优化，是相对 Egeria/ODCS 的刻意反向选择）；② **producer/consumer 彻底解耦 + 「format not platform」并附自家平台背书**；③ 把民间的「LLM wiki / Obsidian-for-agent / metadata-as-code」收敛成有大厂背书的命名规范（Karpathy「LLM wiki」模式标准化）；④ 自带「自动 enrichment agent + 单 HTML 图谱可视化器」端到端参考实现。

**社区的关键批评**（HN [id=48517735](https://news.ycombinator.com/item?id=48517735)，~76 分/13 评论）：① 不是所有知识都能 markdown 表达好（电子表格/空间语义）；② 本质是「markdown+YAML 塞进 15KB spec」，YAML 缩进敏感；③ **「没有 graph 格式 + 带标签关系，知识表达不好」**（有人推 DBML/LikeC4/Mermaid）；④ 「每 10 年重访一次 RDF/OWL 语义网」的造轮子讽刺。**这条 ③ 对 OctoPerson 极重要——印证「保留 typed edges」是对的。**

---

## 2. OctoPerson 现状（第一手）

### 2.1 定位与管线

OctoPerson = **个人 AI 工作方式编译器**：从本地 Claude Code / Codex / OpenClaw / Hermes 真实历史，反向编译「以后 AI 该如何与这个用户协作」，产出**可审查/可迁移/可执行/可回滚/带证据**的资产。Node/TS pnpm monorepo，9 包 ~6500 LOC（`core` 3384 / `connectors` 718 / `exporters` 700 / `cli` 884 / …）。管线（本机已跑通）：

```
scan → index → distill → review → compile → apply → eval → rollback
```

统一 IR = Event（[`packages/core/src/schemas.ts:57`](packages/core/src/schemas.ts)）/ Episode；核心单位 = WorkflowCard（[`schemas.ts:373`](packages/core/src/schemas.ts)）；导出目标 = CLAUDE.md / AGENTS.md / SKILL.md / hooks / OpenClaw / Hermes，经 marker 区域打补丁（[`packages/exporters/src/index.ts`](packages/exporters/src/index.ts)）。

### 2.2 它的 canonical 产物长什么样（本机实测）

我用合成 fixture 跑通管线，`compile` 产出的 pack 是一个**目录**：

```
asset-store/packs/<pack_id>/
├── workflow-pack.yaml                    # manifest（YAML）：install_matrix / hook_trust / permissions / source_snapshots
├── workflow-cards/
│   ├── truthful_test_reporting.json      # ← 每张卡是一个 JSON 文件
│   └── instruction_sha256_13e528d9d.json
└── evidence/
    └── export-evidence.jsonl             # hash 链（prev_row_hash/row_hash），只留 path_hash，无明文/raw_pointer
```

一张真实卡片（节选，JSON）：

```json
{
  "id": "truthful_test_reporting",
  "kind": "quality_gate",
  "scope": { "level": "project", "target": "sha256:cdf6ec18…" },
  "statement": "未实际运行测试/构建时，不得声称测试或构建已通过",
  "trigger": ["代码改动完成", "最终总结", "测试/构建声明"],
  "steps": ["检查 tool_result_summary", "只报告实际运行过的命令", "明确未验证项"],
  "fallback": ["无法验证时写明未运行"],
  "lifecycle": { "status": "draft", "first_seen": "2026-05-10…", … },
  "evidence_strength": "source_backed",
  "evidence": [ { "evidence_id": "5cc525f7…", "excerpt_redacted": "提交前一定要先跑测试再 commit…", … } ]
}
```

**观察**：这张卡片里人和 LLM 真正要读的是 `statement` / `steps` / `trigger` / `fallback`（散文），却被埋成 JSON 字符串值；而真正适合机器查询/过滤的是 `kind` / `scope` / `lifecycle.status` / `evidence_strength` / `scoring`。**这恰好是 OKF「frontmatter（可查询） + body（散文）」要分开的两类东西，但 OctoPerson 现在把它们一锅塞进 JSON。**

### 2.3 OctoPerson 已经活在 markdown+frontmatter 的世界——只差 canonical 这一层

- **输入端**已读 frontmatter：OpenClaw `wiki/**/*.md`（frontmatter 带 `confidence/sources/status`）、各平台 `SKILL.md`（frontmatter）、`CLAUDE.md`/`AGENTS.md`/`USER.md`。
- **输出端**已写 markdown+frontmatter：CLAUDE.md / AGENTS.md（marker 区块）、Agent Skill（`renderAgentSkill` 产 `description`/`when_to_use`/`## Steps`）。
- **schema 里甚至已有 `markdown_kb` 导出旗标**（[`schemas.ts:369`](packages/core/src/schemas.ts)，`strategy.ts` 里 `markdown_kb = recommended_carrier === "references"`）——但它只是个 boolean，**没有真正的 markdown_kb 导出器实现**，canonical 仍是 JSON。

换言之：OctoPerson 的两端都是 markdown+frontmatter，唯独**中间的 canonical 卡片是 JSON**，存在明显的 impedance mismatch。OKF 给出的正是「让 canonical 本身就是 markdown+frontmatter」的完整论证与工程范例。

### 2.4 OctoPerson 比 OKF 成熟/领先的地方（别在借鉴时丢掉）

- **严格 schema 即契约**：Zod `.strict()` + `superRefine`（如「active 卡必须有 scoring」「pre_action_block 必须 tool_checkable」「阻断型门禁必须有 hook_safety」），`compile` fail-closed（lint 不过不出包，[`workflow.ts:243`](packages/cli/src/workflow.ts)）。
- **证据 Local↔Export 双类 + hash 链**：`LocalEvidenceRecord`（含 `raw_pointer`+明文路径，仅本地）→ `ExportEvidenceRecord`（只 `path_hash`，无明文），`assertNoExportLeakage` fail-closed（[`assetStore.ts:38`](packages/exporters/src/assetStore.ts)）。
- **15 态生命周期机** + 冲突优先级 + `superseded_by`。
- **marker 区域打补丁 + 冲突检测 + 只回滚 marker 区**（保留用户手改，[`exporters/src/index.ts:256`](packages/exporters/src/index.ts)）。
- **隐私/脱敏**（secret 扫描、tool_result 只取结构化摘要、Privacy Modes）、**回放评估**、**能力降级矩阵**（每平台 hook 能力不同）。

这些都是 OKF **完全没有**的（也不需要——catalog 元数据本就公开、不可执行）。它们是 OctoPerson 的护城河。

---

## 3. 同与不同（核心对照分析）

### 3.1 理念层：OKF 几乎逐字背书了 OctoPerson

把 OKF「Why OKF」与 OctoPerson 的价值主张并排，重合度惊人：

| OKF「Why OKF」 | OctoPerson 对应主张 | 结论 |
|---|---|---|
| Human- and agent-readable（无 SDK 隔在读者与内容之间） | 「可审查」「LLM 可 ingest」 | **同**——但 OctoPerson 用 JSON 部分自我违背 |
| Version-controllable out of the box（git diff/blame/PR） | 「git-backed versioning / 可回滚」（`assetStore` 真的 `git init/commit`） | **同** |
| Portable and lock-in free（一个目录 = 一个 bundle） | 「可迁移 pack / 跨工具」 | **同** |
| Mixes structured & unstructured deliberately（frontmatter 查询字段 + body 散文） | —— | **OKF 想得更透**，OctoPerson 可借 |
| Minimally opinionated, freely extensible | OctoPerson 反而**强 opinionated**（严格 schema） | **正交**（见 §3.2） |
| Progressive disclosure（index.md 逐层） | 「context budget 编译器」高度关注 | **同方向，OctoPerson 缺 index.md 落地** |
| Graph-shaped, not just tree（cross-link 表达关系） | `conflicts_with`/`superseded_by`（但用 ID） | **同方向，OctoPerson 缺链接化** |

**含义**：你不是在赌一个冷门方向——一个大厂新标准独立地证明了「编译知识/工作方式成可 git、可审、可移植的 markdown 资产」是真趋势。这对立项叙事、对外沟通都是强背书素材。

### 3.2 不同层：定位正交，契约强度相反

- **OKF = 百科（知道什么），OctoPerson = 契约（怎么协作 + 强制）**。OKF 刻意「不可执行、永不拒绝」；OctoPerson 的 quality_gate / hook / policy 必须「可机器验证、可执行前阻断、fail-closed」。
- **表达力 vs 普适性的两极**：Egeria（800+ 类型强 schema）↔ OKF（1 个必填字段）是光谱两端；OctoPerson 在「严格 Zod 契约」一端，**比 OKF 更靠近 data contract**。这正好印证 OctoPerson 既有的「producer 最小脱敏 + 严格导出 schema」决策是对的。
- **typed vs untyped 关系**：OKF 用「无类型有向边 + prose」换简单（被 HN 批评）；OctoPerson 表达工作流依赖/门禁触发/工具分工**必须 typed**。

> 一句话区分：**OKF 偏「知道什么」，OctoPerson 偏「该怎么协作并被强制执行」。** 借鉴 OKF 的格式工程，但不要把 OctoPerson 降级成「又一个 markdown 知识库」——那会丢掉人审/生命周期/回滚/冲突优先级/证据脱敏这条护城河。

---

## 4. 借鉴清单（每条：洞察 → 证据 → 在 OctoPerson 哪里改/怎么改 → 风险与边界）

### 4.1 【A1·最高价值】Workflow Card 的 canonical 存储改为 markdown + frontmatter

**洞察**：OctoPerson 的卡片把「可查询字段」与「人/LLM 读的散文」一锅塞进 JSON；OKF 证明把它们拆成 frontmatter + body 能同时拿到「人 cat 即读 / git diff 干净 / Obsidian-Notion-MkDocs 直接渲染 / LLM verbatim 摄取 / review 直接读」五项收益——而这五项正是 OctoPerson 自己宣称要的。

**怎么改**（以 §2.2 那张真实卡片为例，给出目标形态）：

```markdown
---
id: truthful_test_reporting
type: quality_gate              # ← OctoPerson 的 kind 即 OKF 的 type
scope: project                  # 可查询/过滤字段 → frontmatter
scope_target: sha256:cdf6ec18…
status: draft                   # lifecycle.status
evidence_strength: source_backed
confidence: 0.72
enforcement: advisory
tags: [testing, honesty, quality-gate]
conflicts_with: []
superseded_by: null
schema_version: "1.0"
---

# 未实际运行测试/构建时，不得声称测试或构建已通过

**触发**：代码改动完成 · 最终总结 · 测试/构建声明

**步骤**
1. 检查 `tool_result_summary`
2. 只报告实际运行过的命令
3. 明确标注未验证项

**兜底**：无法验证时写明「未运行」

**证据**：来自 3 个 session 的显式指令（`user_explicit`），见 [evidence ledger](../evidence/export-evidence.jsonl)。
```

落点：[`packages/exporters/src/assetStore.ts`](packages/exporters/src/assetStore.ts)（`writeWorkflowPackAssets` 把 `${id}.json` 改/加成 `${id}.md`）、`packages/core/src/schemas.ts`（保留 Zod 作为 frontmatter 校验器：YAML frontmatter → parse → `WorkflowCardFrontmatterSchema.parse`，body 自由）。

**关键设计——别丢掉 schema 强度**：OKF 用「宽容」是因为它是百科；OctoPerson 应做「**frontmatter 仍走 Zod `.strict()` 校验，body 自由**」。这恰好对应 OKF「frontmatter 少量可查询 + body prose」——只是 OctoPerson 的 frontmatter 是**强契约**版。`assertNoExportLeakage` 继续在序列化前跑（现在要扫 frontmatter + body 两段）。

**渐进路径（低风险）**：先做「**双写**」——canonical 仍保 JSON，`compile` 额外产出 `${id}.md` 镜像（frontmatter 从 JSON 投影、body 由 `statement/steps/...` 渲染）。让人/LLM/Obsidian 先能读；待稳定后再把 md 提为 canonical、JSON 降级为可选机器镜像。

**风险/边界**：长结构化数组（完整 `evidence[]`、`scoring.factors`、`platform_impl`）不必塞进正文——它们留在 frontmatter 的少数键 + 旁挂的 `evidence/*.jsonl`。即「卡片 = 人读的 md，台账 = 机器读的 jsonl」混合，而非全 markdown 化（见 §5）。

### 4.2 【A2·最高价值】把「Personal Workflow Pack」提升为命名的、有 SPEC 的开放格式

**洞察**：OKF 最深的产品哲学是「**格式才是贡献，agent 和 viewer 只是 PoC**」——格式独立于任何 producer/consumer。OctoPerson 现在的 `workflow-pack.yaml` 是**内部产物**，没有对外 spec；这意味着只有 OctoPerson 自己能 produce、只有 OctoPerson 自己能 consume。

**怎么改**：仿 OKF SPEC 写一份 **`PERSONAL-WORKFLOW-PACK-SPEC.md`**（建议放仓库根，给个版本号如 `pwp_version: "0.1"`），明确：① bundle 目录结构（`workflow-pack.yaml` + `workflow-cards/*.md` + `evidence/*.jsonl` + `index.md`）；② frontmatter 必填/推荐键；③ **conformance 段**（仿 OKF 的三条：可解析 frontmatter / 必填 `id`+`type` / 保留文件名结构）；④ 扩展规则（producer 可加键、consumer 保留未知键）。这样第三方工具能 produce（别的历史分析器导出成 PWP）或 consume（别的 agent runtime 直接读 PWP）。

**与 OKF 的差异化**：借 OKF 的「最小必填 + 自由扩展 + consumer 宽容」**外壳**，但内核保留 typed/executable——即你的 conformance 比 OKF 多两条：关系边带类型、阻断型门禁必须可机器验证。**甚至可以让 PWP「向下兼容」OKF**：一个 PWP bundle 同时是合法 OKF bundle（`type` 字段双关），这样任何 OKF consumer（含 Google Knowledge Catalog viewer、Obsidian）都能浏览你的工作方式包——这是巨大的生态杠杆。

**落点**：新建 `PERSONAL-WORKFLOW-PACK-SPEC.md`；`docs/06_EXPORT_TARGETS.md` 增一节「PWP 作为一等开放导出目标」；`ExportsSchema` 增 `pwp_bundle: boolean`。

**风险/边界**：对外开放格式 = 承诺稳定性。先标 `0.1 Draft`、明确 breaking 政策；不要过早冻结（OKF 自己也是 v0.1 Draft）。

### 4.3 【A3·高价值】给 pack 加 `index.md` 逐层导航（progressive disclosure）

**洞察**：OctoPerson 蓝图反复强调 context budget（CLAUDE.md ≤200 行、skill 列表 ~2% 上下文、分批蒸馏），但 pack 本身没有「先给最小索引、按需深入」的导航层。OKF 的 `index.md` 正是这件事的落地：`regenerate_indexes()` 每遍末**自底向上**重建每层 index.md（按 type 分组、`* [Title](link) - desc`、子目录归 `# Subdirectories`），每层一句话摘要由模型合成、失败有确定性兜底。

**怎么改**：`compile` 末尾对 pack 生成 `index.md`（根）+ 每个 scope 目录一个 index.md。摘要可由本地 provider 合成（OctoPerson 已有 `ModelProvider` 抽象，[`packages/providers`](packages/providers)），失败回退「Contains N cards: …」。这让一个 agent/人能逐层加载你的工作方式包，而不是一次性吞掉整包——直接服务 OctoPerson 的「最小够用」原则。

**落点**：新增 `packages/exporters/src/packIndex.ts`（移植 OKF `bundle/index.py` 的自底向上逻辑）；`workflow.ts` 的 `runCompile` 末尾调用。

**风险/边界**：index.md 不进 lint 的「证据泄漏」误报（它只含 title/desc）；摘要走 provider 时遵守现有 egress/sensitivity 规则（secret 卡不外发给云 provider）。

### 4.4 【A4·高价值】卡片关系：从 ID 引用升级为 markdown 链接 + backlinks（但保留类型）

**洞察**：OctoPerson 已有 `conflicts_with: string[]` / `superseded_by_id`，但用**裸 ID** 引用——任何外部 markdown 工具都无法跟随、无法画图、无法算反向链。OKF 用普通 markdown 链接表达关系，**任何 markdown 工具都能跟随**，visualizer 前端一行反转 edges 就得到 backlinks。但 OKF 的链接**无类型**（HN 头号批评）。

**怎么改**：卡片正文里把关系写成 markdown 链接（`与 [快速迭代-跳过测试](fast_iteration_skip_tests.md) 冲突`），**同时**在 frontmatter 保留 typed 字段（`conflicts_with: [fast_iteration_skip_tests]`）。即「**人/通用工具看链接，机器看 typed frontmatter**」双轨——比 OKF 多一层类型，正好补 OKF 的短板。可视化器（见 4.5）按类型给边上色（红=conflict、灰=supersede、蓝=depends）。

**落点**：`schemas.ts` 的关系字段语义不变（仍是 typed），但 `assetStore` 渲染卡片正文时把关系渲成链接；可视化器边按类型着色。

**风险/边界**：坐实「断链容忍」——被 supersede 的卡片可能已 archived/删除，渲染与可视化都要容忍坏链（学 OKF 的硬容忍）。

### 4.5 【B1·最高 ROI】照搬 OKF 单 HTML 可视化器范式做 Review UI

**洞察**：OctoPerson 的 review-ui 现在是 TUI（Ink，[`packages/review-ui`](packages/review-ui) 196 LOC）。OKF 的 `viz.html` 范式——**单文件、无后端、可离线分享、Cytoscape 力导向图 + 点开看详情 + backlinks + 搜索/过滤**——与 OctoPerson 的「propose → diff → 人审」环节天然契合，且实现成本极低（几乎照搬）。让用户在浏览器里直观看「我的工作方式被编译成了什么」，比 TUI 列表强太多。

**怎么改**：加 `octoperson visualize --out review.html` 子命令，移植 OKF `viewer/generator.py` 的**四占位符内联打包**（`/*__VIZ_CSS__*/`、`/*__VIZ_JS__*/`、`__BUNDLE_NAME__`、`__BUNDLE_DATA__` 字符串替换）+ `viz.js` 的 backlinks 前端反转。OctoPerson 特有的增强：
- 节点按 `kind` 着色（quality_gate / preference / workflow / skill_candidate…）；
- 边按关系类型着色（conflict / supersede / depends）；
- detail 面板展示 `statement` + `steps` + **证据摘录**（`excerpt_redacted`）+ **生命周期态** + **打分**（confidence/impact/risk）+ **推荐载体**（carrier_rationale）；
- 过滤维度：scope（global/project/...）、`lifecycle.status`、sensitivity、是否冲突；
- 每张卡给 accept/edit/reject/scope/automation_level 的按钮（OKF viz 是只读，OctoPerson 可做可交互——`sendPrompt` 式回写）。

**落点**：新增 `packages/review-ui/src/htmlViz.ts`（生成器）+ `static/{viz.js,viz.css,viz.html}`（移植 + 改造）；`packages/cli/src/index.ts` 注册 `visualize` 命令。

**风险/边界**：可视化器是 OKF/PWP 的 **consumer**——它应只消费 PWP 的公开契约（frontmatter + md + 链接），不碰 connector/redaction 内部，保持解耦（这正是 OKF viz 的优雅之处：只靠三件公开契约重建全图）。**敏感卡片**（sensitivity≠low）在 HTML 里要遵守现有脱敏（只显示 `excerpt_redacted`、不含 raw_pointer）。

### 4.6 【B2·中价值】LLM-as-crawler 的工具内硬护栏（九门），用于未来的联网取证

**洞察**：OctoPerson 蓝图设想过「web pass 补充规则来源/取证」（如核验某条规则对应的官方文档），但当前 provider 抽象只规定了 contract（egress allowlist / no tools / no side effects / audit log，[`packages/providers/src/types.ts` 语义](packages/providers)）。OKF 的 `fetch_url` 九门给出了把「LLM 自主决策 + 不可绕过的硬上限」落地的具体工程模式。

**怎么改**（当且仅当 OctoPerson 真要做联网取证时）：照搬 `WebState` + 九门（scheme/host/allowed-hosts/path-prefix/denied-substring/visited/max-pages/depth-reachability/max-depth），尤其这三点：① **计数器在 fetch 之前自增**（防失败重试绕过预算）；② **只允许 seed 可达图内的 URL**（LLM 凭空构造的 URL 被拒）；③ **策略层（工具）与 I/O 层（fetcher）彻底分离**（I/O 层无策略）。这与 OctoPerson「provider contract 在能力检测失败时禁用、每次调用写 audit」是同一防御哲学，OKF 提供了可直接落地的代码骨架。

**落点**：未来的 `packages/providers/src/web/`（若立项）。当前可作为 provider contract 文档的实现参考写进 `docs/04_SECURITY.md`。

**风险/边界**：OctoPerson 的隐私基线比 OKF 高——联网取证只能用**脱敏后**的片段做 query，secret/sensitive 卡强制禁用，且默认 opt-in（与现有 Host CLI/BYOK 默认保守一致）。

### 4.7 【B3/B4·中价值】Source 抽象互证 + 防退化增量护栏

- **Source 可插拔**：OKF 的 `Source(ABC)` + `ConceptRef`（源无关中间表示 + `hint` 不进产物只供 agent）。OctoPerson 的 connectors（4 平台、宽容解析、版本嗅探、未知桶）**已比 OKF 成熟**——这里 OctoPerson 领先，可作互证。可借的小点：OKF 的 `hint`（源特有信息不进 OKF、仅供 agent 推理）这个干净分层，呼应 OctoPerson「Event raw vs derived 分离」，可用于 connector 把「源特有但不该进 IR 的元信息」显式归到 hint 而非污染 Event。
- **防退化增量护栏**：OKF 的 `write_concept_doc` 在 web pass 拒绝「让既有文档变瘦（schema 字段/citation 变少）」的写入；增量写要求「frontmatter 必须含每个现有 key、body 必须保留每个现有 heading 原序原词」。这与 OctoPerson「先存原文证据、异步派生、artifact 版本化、marker 冲突检测」同源。可借：卡片 **re-distill / merge** 时加「不得无故减少 evidence 数 / 不得丢失已审 review.note」的退化守卫，呼应已有的 `previousRegionHash` 冲突检测。

**落点**：`packages/connectors/src/common.ts`（hint 分层，可选）；`packages/core/src/consolidation.ts` / `review.ts`（merge 退化守卫）。

### 4.8 【C·代码可直接借走的片段清单】

| OKF 源文件 | 可直接借走的东西 | 移植到 OctoPerson |
|---|---|---|
| `viewer/generator.py` | 单 HTML 四占位符内联打包（CSS/JS 内联 + 数据 JSON 内嵌） | `packages/review-ui/src/htmlViz.ts` |
| `viewer/static/viz.js` | backlinks 前端反转（`for edge: backlinks[target].push(source)`）+ marked 渲染 + 搜索/过滤/布局切换 | review HTML 前端 |
| `bundle/index.py` | `regenerate_indexes` 自底向上重建每层 index.md | `packages/exporters/src/packIndex.ts` |
| `tools/web_tools.py` | `fetch_url` 九道 guard + `WebState` | 未来 `packages/providers/src/web/` |
| `bundle/document.py` | `serialize()` 的 `---\n<yaml>\n---\n\n<body>` 序列化 + `parse()` 逆向 | 卡片 md 读写 |
| `prompts/web_ingestion_instruction.md` | 「enrich / mint reference / skip」三选一决策框架 + 四道 reference 准入门 | 若做 LLM 提炼的 prompt 设计 |

---

## 5. 明确不该照搬的（边界与反面教训）

1. **「consumer 永不拒绝 + 仅 type 必填」**——OKF 的极宽容是因为它是**百科**，错一点不致命。OctoPerson 是**契约**：fail-closed lint（[`workflow.ts:243`](packages/cli/src/workflow.ts)）、Zod `.strict()`、enforceable hooks 必须保留。借 OKF 的「frontmatter+body 分层」，**不借**它的「宽容到没有契约」。
2. **无类型有向边**——HN 对 OKF 的头号批评。OctoPerson 表达工作流依赖/门禁触发/工具分工**必须 typed**。用「正文 markdown 链接（给通用工具）+ frontmatter typed 字段（给机器）」双轨，比 OKF 多一层。
3. **一切 markdown 化**——`install_matrix`、hash 链 `export-evidence.jsonl`、`scoring.factors`、`platform_impl` 等机器台账，markdown 表达力不够、且会破坏强 schema 校验。正确形态是**混合**：卡片正文 md、机器台账 jsonl/yaml。
4. **把 OctoPerson 降级成「又一个 markdown 知识库」**——OKF 证明的是「格式」的价值；OctoPerson 的价值是「格式 **+** 人审 + 生命周期 + 回滚 + 冲突优先级 + 证据脱敏 + 可执行门禁」。借格式，别丢闭环。OKF 自己只做到「自动生成 + 可 diff」，**人审/生命周期/回滚/冲突优先级全是空白——那正是 OctoPerson 的护城河**（生态调研结论）。

---

## 6. 落地建议（最小改动 → 完整路径）

按「ROI 从高到低、风险从低到高」排序，可独立增量上线：

1. **`octoperson visualize` 单 HTML 卡片图**（§4.5）——纯增量、几乎照搬 OKF viz、立刻提升 review 体验。**先做这个**。
2. **卡片双写 md 镜像**（§4.1 渐进路径）——`compile` 在 JSON 旁产 `${id}.md`（frontmatter 投影 + body 渲染），让人/LLM/Obsidian 先能读，零破坏。
3. **pack 加 `index.md` 逐层导航**（§4.3）——服务 context budget。
4. **关系链接化 + backlinks**（§4.4）——配合可视化器边着色。
5. **卡片 canonical 切到 md**（§4.1 终态）——JSON 降级为可选机器镜像，frontmatter 仍走 Zod。
6. **写 `PERSONAL-WORKFLOW-PACK-SPEC.md` 并对外公开**（§4.2）——format-as-product，考虑「PWP 向下兼容 OKF」拿生态杠杆。
7. **（条件性）联网取证九门**（§4.6）——仅当立项 web pass 时。

---

## 7. 一句话总括

> OKF 给了 OctoPerson 一面镜子：**OctoPerson 一直在「把知识/工作方式编译成可 git、可审、可移植的资产」这条路上，OKF 用大厂标准证明了这条路是对的，还顺手把「markdown+frontmatter 作 canonical、index.md 逐层、链接成图、单 HTML 消费」这几块工程做成了可抄的样板。**抄它的格式哲学与消费端工程；但 OctoPerson 要的是**契约不是百科**——保留 typed 关系、严格 schema、可强制门禁、人审、生命周期、回滚、证据脱敏，这些 OKF 没有、也不该有，正是 OctoPerson 不可被 OKF 替代的理由。

---

## 附录 A · 来源清单

**OKF 一手**
- [okf/SPEC.md（规范本体）](https://github.com/GoogleCloudPlatform/knowledge-catalog/blob/main/okf/SPEC.md)
- [Google Cloud Blog：How the Open Knowledge Format can improve data sharing](https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing/)
- [Knowledge Catalog（原 Dataplex）for AI agents](https://docs.cloud.google.com/dataplex/docs/ai-overview) · [build agent to enrich metadata](https://docs.cloud.google.com/dataplex/docs/build-agent-to-enrich-metadata)
- 源码（仓库内）：`okf/src/enrichment_agent/{cli,agent,runner}.py`、`sources/{base,bigquery}.py`、`tools/{web_tools,bundle_tools,source_tools,context}.py`、`web/fetcher.py`、`bundle/{document,index,paths,synthesizer}.py`、`viewer/{generator.py,static/viz.js}`、样例 `bundles/ga4/{index.md,tables/events_.md,references/joins/events___ads_clickstats.md}`

**OKF 二手 / 社区**
- [MarkTechPost 报道](https://www.marktechpost.com/2026/06/16/google-cloud-introduces-open-knowledge-format-okf-a-vendor-neutral-markdown-spec-for-giving-ai-agents-curated-context/) · [the-decoder](https://the-decoder.com/google-clouds-open-knowledge-format-turns-scattered-docs-into-markdown-files-for-ai-agents/) · [TechTimes](https://www.techtimes.com/articles/318416/20260615/google-cloud-open-knowledge-format-turns-scattered-org-knowledge-agent-ready-bundles.htm)
- [Hacker News 讨论 id=48517735](https://news.ycombinator.com/item?id=48517735)

**谱系 / 同类**
- [llms.txt 提案（Answer.AI）](https://www.answer.ai/posts/2024-09-03-llmstxt.html) · [llmstxt.org](https://llmstxt.org/)
- [AGENTS.md 官网](https://agents.md/) · [OpenAI Codex AGENTS.md](https://developers.openai.com/codex/guides/agents-md)
- [Anthropic Agent Skills（三级渐进披露）](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview) · [Equipping agents with Skills](https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills) · [Effective context engineering](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- [Jekyll YAML Front Matter](https://github.com/jekyll/jekyll/wiki/YAML-Front-Matter) · [Hugo front matter](https://gohugo.io/content-management/front-matter/) · [Obsidian Properties](https://obsidian.md/help/properties)

**元数据 / 数据契约 / 自动 enrichment**
- [Egeria 标准](https://egeria-project.org/standards/overview/) · [Apache Atlas](https://cwiki.apache.org/confluence/display/ATLAS/Open+Metadata+and+Governance) · [ODCS 数据契约](https://github.com/bitol-io/open-data-contract-standard)
- [Databricks 开源 Unity Catalog](https://www.databricks.com/company/newsroom/press-releases/databricks-open-sources-unity-catalog-creating-industrys-only-open) · [Databricks AI 自动文档（>80%）](https://www.databricks.com/blog/creating-bespoke-llm-ai-generated-documentation) · [AWS Glue + Bedrock 元数据](https://aws.amazon.com/blogs/big-data/enrich-your-aws-glue-data-catalog-with-generative-ai-metadata-using-amazon-bedrock/) · [DataHub：AI 数据 catalog](https://datahub.com/blog/ai-assisted-data-catalogs-an-llm-powered-by-knowledge-graphs-for-metadata-discovery/)

**未核实标注**：① OKF 发布日期媒体间 6/12 vs 6/13（Google 博客标 6/13），属报道时差；② 针对「OKF / markdown-bundle 自动 enrichment」的同行评审学术论文本轮检索未直接命中，建议后续单独查 arXiv（"metadata enrichment LLM" / "automated data documentation"）。

---

## 附录 B · OctoPerson 涉及文件速查（本报告引用）

| 主题 | 文件 |
|---|---|
| 卡片/IR schema（Zod） | [`packages/core/src/schemas.ts`](packages/core/src/schemas.ts) |
| pack 序列化（目录 = yaml + cards/*.json + evidence.jsonl） | [`packages/exporters/src/assetStore.ts`](packages/exporters/src/assetStore.ts) |
| marker 打补丁 / 回滚 / 各平台导出 | [`packages/exporters/src/index.ts`](packages/exporters/src/index.ts) |
| 管线编排（scan→…→eval） | [`packages/cli/src/workflow.ts`](packages/cli/src/workflow.ts) |
| Review UI（现为 TUI/Ink） | [`packages/review-ui/src/index.ts`](packages/review-ui/src/index.ts) |
| Provider 抽象（local/host-cli/byok） | [`packages/providers/src/providers.ts`](packages/providers/src/providers.ts) |
| 脱敏 / 证据双类 / 防泄漏 | [`packages/redaction/src/index.ts`](packages/redaction/src/index.ts) |
| 蓝图 / 工程文档 | [`OctoPerson.opus.md`](OctoPerson.opus.md) · [`docs/`](docs/) |
