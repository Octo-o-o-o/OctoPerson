# OKF / Enrichment Agent 对 OctoPerson 的借鉴价值研究报告

日期：2026-06-16  
本地项目：`/Users/wangyixiao/WorkSpace/OctoPerson`  
调研对象：`GoogleCloudPlatform/knowledge-catalog/okf`（本地临时 clone：`/tmp/knowledge-catalog-okf/okf`，commit `2d0bb3f547b847fcbd1c7611bdab8a9e2ccb098f`）

## 0. 结论先行

OKF 这个项目的核心贡献不是 enrichment agent，也不是 BigQuery crawler，而是一个非常克制的知识交换格式：**一个目录、一组 Markdown 文件、YAML frontmatter、普通 markdown 链接、可选 index/log 文件**。Google Cloud 官方发布说明也把它定位成“format, not platform”：没有新 runtime、没有必须安装的 SDK、没有中心 schema registry。[1][2]

对 OctoPerson 的借鉴价值很高，但方向要拿准：

1. **不要把 OctoPerson 的 canonical IR 从 `workflow-pack.yaml` 改成 OKF。** OctoPerson 的核心是行为资产编译、证据、生命周期、审查、回滚、门禁；这些需要强 schema。OKF v0.1 刻意宽松，不适合作为内部治理层。
2. **应该把 OKF 作为 OctoPerson 的“发布 / 交换 / 浏览 / agent-readable knowledge bundle 层”。** 也就是：内部仍用 `WorkflowCardSchema`、`WorkflowPackManifestSchema`、evidence ledger；对外或对 agent 读取时，额外导出一个 `okf/` 目录，里面每张 Workflow Card、Skill、Policy、Evidence summary 都是一个 markdown concept。
3. **最值得直接借鉴的是理念和消费端形态：producer/consumer 解耦、渐进式 `index.md`、图谱化链接、自包含 HTML viewer。** 这能补上 OctoPerson 目前“资产可浏览、可讲解、可交叉引用”的产品面。
4. **OKF 代码可以参考，但不能照搬无审查地引入。** 当前 OKF 实现里有几处和规范不一致的点：规范只强制 `type`，代码 validator 还要求 `title/description/timestamp`；规范推荐 bundle-root absolute link，agent prompt 和 Python graph extractor 偏向 relative link；JS detail panel 的内部链接重写又只识别 absolute link。这些需要在 OctoPerson 里重新定约束。

我的建议优先级：**P0 做 OKF exporter + OKF linter + 静态 viewer；P1 再考虑 bounded web enrichment；不要 P0 引入 LLM crawler。**

## 1. 我实际阅读和验证了什么

### 1.1 OKF 项目范围

只聚焦 `knowledge-catalog/okf` 子目录，不把仓库里的其它 Knowledge Catalog 示例混入结论。该子目录包含：

- `SPEC.md`：Open Knowledge Format v0.1 draft。
- `README.md`：enrichment agent、sample bundles、visualizer 说明。
- `src/enrichment_agent/`：Python reference producer/consumer。
- `bundles/{ga4,stackoverflow,crypto_bitcoin}/`：三个已生成 OKF bundle。
- `tests/`：33 个 pytest，覆盖 source、document、index、web fetch/tool、viewer。

### 1.2 本地测试结果

OctoPerson：

```bash
pnpm test
# 24 test files passed, 57 tests passed

pnpm typecheck
# passed
```

OKF：

```bash
cd /tmp/knowledge-catalog-okf/okf
python3 -m venv .venv
.venv/bin/pip install --index-url https://pypi.org/simple/ -e '.[dev]'
.venv/bin/python -m pytest tests
# 33 passed

.venv/bin/python -m enrichment_agent visualize --bundle bundles/crypto_bitcoin --out /tmp/crypto_okf_viz.html --name 'Bitcoin OKF'
# Wrote 5 concept(s), 13 edge(s), 28053 bytes

.venv/bin/python -m enrichment_agent visualize --bundle bundles/ga4 --out /tmp/ga4_okf_viz.html --name 'GA4 OKF'
# Wrote 11 concept(s), 9 edge(s), 50529 bytes
```

## 2. OKF 项目到底是干什么的

### 2.1 格式层：Open Knowledge Format

OKF v0.1 定义的是知识 bundle：

```text
bundle/
  index.md       # 可选：渐进式目录
  log.md         # 可选：更新时间线
  datasets/foo.md
  tables/bar.md
  references/baz.md
```

每个非保留 `.md` 文件是一个 concept。concept id 是文件路径去掉 `.md`，例如 `tables/users.md` -> `tables/users`。每个 concept 文件由两部分组成：

```markdown
---
type: BigQuery Table
title: Orders
description: One row per completed order.
resource: https://...
tags: [sales, revenue]
timestamp: 2026-05-28T14:30:00Z
---

# Schema
...

# Examples
...

# Citations
...
```

规范上的硬合规很少：

- 每个非 `index.md` / `log.md` 的 `.md` 文件有可解析 YAML frontmatter。
- frontmatter 有非空 `type`。
- reserved filenames 遵守对应结构。

其它都是软约束。消费者必须宽容处理未知 type、未知 frontmatter key、缺少 optional 字段、broken link、缺少 index。这一点和 OctoPerson 连接器的“宽容解析 + unknown bucket”很像，但 OKF 把宽容性放在知识交换层。

### 2.2 生产端：Enrichment Agent

OKF repo 里的 enrichment agent 是 proof of concept producer，不是 OKF 的必要组成部分。它的流程是：

1. BigQuery pass：`BigQuerySource` 列出 dataset/table concept，按 BigQuery metadata 生成每个 concept 的初始 OKF doc。
2. Web pass：LLM 作为受限 crawler，从 seed URL 开始，调用 `fetch_url` 读取页面，决定是否 enrich existing docs、mint `references/<slug>` docs、或 skip。
3. Regenerate indexes：生成目录级 `index.md`，支持 agent/human 渐进式读取。

工程上，agent 用 Google ADK 和 Gemini。Google ADK 官方定位是 open-source agent development framework，用于构建、调试、部署 agent。[5] BigQuery source 当前直接用 `google-cloud-bigquery` client 取表列表、schema、partitioning、sample rows；这和 BigQuery 官方 `INFORMATION_SCHEMA`/metadata 能力属于同一类信息源。[6][7]

### 2.3 消费端：静态可视化器

`enrichment_agent visualize` 会把任意 OKF bundle 解析成一个自包含 HTML：

- Cytoscape.js 画 directed graph。
- marked 渲染 markdown body。
- node 颜色按 type。
- detail panel 展示 frontmatter、body、backlinks。
- search/type filter/layout switch。

这个 viewer 是 OKF 对 OctoPerson 最直观的产品借鉴点：**只要 OctoPerson 能导出 OKF bundle，就能拥有一个不依赖后端的 Workflow Card/Skill/Policy graph browser。**

## 3. OKF 和 OctoPerson 的本质差异

### 3.1 OctoPerson 是“行为资产编译器”，OKF 是“知识交换格式”

OctoPerson 当前定位非常明确：从 Claude Code / Codex / dogfood OpenClaw/Hermes 历史里反向提炼用户工作方式，编译成 Workflow Card / Skill / Policy / Hook / AGENTS.md / CLAUDE.md 等资产，并且所有输出要带证据、可审查、可迁移、可回滚。

当前代码也已经按这个方向落地：

- `packages/core/src/schemas.ts`：强 schema，包括 Event、Episode、Evidence、WorkflowCard、WorkflowPackManifest、Policy、RuntimeFeedbackEvent。
- `packages/connectors/src/{claudeCode,codex,openclaw,hermes}.ts`：平台 JSONL/历史连接器。
- `packages/redaction/src/*`：摄取即脱敏、tool result summary、export leakage 检查。
- `packages/core/src/extraction.ts`：规则信号抽取，当前已有 `plan_then_implement`、`research_with_sources`、`truthful_test_reporting`、`file_link_present` 等固定模式和 explicit instruction 抽取。
- `packages/core/src/strategy.ts`：按 usage shape / card 属性选择 carrier。
- `packages/linter/src/index.ts`：缺证据、敏感导出、冲突导出、public MVP target 越界、hook release gate 等检查。
- `packages/exporters/src/index.ts`：marker region、apply manifest、rollback、managed JSON/TOML key、capability degradation。
- `packages/exporters/src/assetStore.ts`：写 `workflow-pack.yaml`、workflow-card JSON、evidence jsonl，并做 export leakage fail-closed。
- `packages/cli/src/workflow.ts`：scan -> index -> distill -> review -> compile -> apply -> eval -> report 的本地流水线。

这些都比 OKF 要强。OKF 不能承载 OctoPerson 的全部治理语义，至少不能直接承载。

### 3.2 但 OKF 正好补 OctoPerson 现在较弱的一层

OctoPerson 现在内部模型强，但“可读、可浏览、可交叉引用、可让其它 agent 直接消费”的外层还比较薄。当前导出主要是：

- `CLAUDE.md` / `AGENTS.md` 这类目标平台 instructions。
- workflow pack assets：`workflow-pack.yaml` + cards JSON + evidence JSONL。
- review panel / report JSON。

这些适合机器治理和目标平台写回，不适合人长期浏览，也不适合外部 agent 逐级读取。OKF 的价值就在这里：

- `index.md` 给渐进式入口。
- 每张卡变成一个 markdown concept。
- evidence / skill / policy / export target 通过普通链接连接。
- 静态 HTML 变成“Workflow Knowledge Graph”。
- bundle 可以放进 git，PR/diff/blame 自然可用。

## 4. 可直接借鉴的理念

### 4.1 “格式优先”，不是“平台优先”

OKF 说得最有价值的一点是：缺的不是另一个知识服务，而是一个能被不同 producer/consumer 交换的格式。[1] 这对 OctoPerson 很关键。

OctoPerson 不应把价值锁死在某个 UI、某个 agent、某个 runtime 里。它真正的护城河是：

- 从真实历史提炼行为资产；
- 带证据和生命周期；
- 能编译到多平台；
- 能被人审查、被 agent 读取、被 git 管理。

所以内部强 schema + 外部 OKF projection 是合理分层。

### 4.2 “同一份文件同时给人和 agent 读”

OctoPerson 现在的 `WorkflowCard` JSON 对机器很友好，但对人不够自然。OKF 的 Markdown body 可以承载：

- statement 的人类解释；
- trigger / preconditions / steps / not_applicable；
- evidence summary；
- export behavior diff；
- links to related cards/policies/skills；
- citations/source ledger。

这比只把 cards 渲染成 AGENTS.md bullet 更适合审查和长期维护。

### 4.3 渐进式 disclosure

OKF 的 `index.md` 是很适合 agent context budget 的设计。OctoPerson 当前已有 `compileContextBudget()`，但输出层还可以进一步做成：

```text
okf/
  index.md
  workflow-cards/index.md
  workflow-cards/plan_then_implement.md
  policies/index.md
  skills/index.md
  evidence/index.md
```

Agent 先读 root `index.md`，再按需打开某一类卡，而不是一次性加载所有 workflow cards。

### 4.4 图谱是 markdown 链接自然长出来的

OctoPerson 的关系不是简单树：

- card 支持 evidence；
- card 被 skill 汇总；
- card 生成 policy/hook；
- card 之间有冲突或 supersedes；
- policy 降级到不同 target；
- evidence 可能同时支持多个 cards；
- eval feedback 指回 card。

OKF 的“links as directed graph”虽然没有 typed edge，但足够作为轻量浏览层。强类型关系仍保留在 JSON/YAML 内部。

## 5. 可借鉴的功能设计

### 5.1 新增 `octoperson export okf`

建议新增命令：

```bash
octoperson export okf --out .octoperson-work/okf
```

或作为 `compile` 后的默认可选产物：

```text
.octoperson-work/
  workflow-pack-manifest.json
  packs/...
  okf/
    index.md
    workflow-cards/
    skills/
    policies/
    evidence/
    exports/
    references/
```

最小可行映射：

```markdown
---
type: Workflow Card
title: 复杂任务先方案后执行
description: 在多文件修改、架构调整、发布等复杂任务中，先给方案和验证计划，确认后再执行。
tags: [workflow, plan-before-action, claude, codex]
timestamp: 2026-06-16T00:00:00Z
okf_version: "0.1"
card_id: plan_then_implement
card_kind: workflow
scope_level: global
automation_level: L2
evidence_strength: source_backed
stability: stable
recommended_carrier: skill
---

# Statement
复杂任务先输出方案和实施计划，用户确认后再执行。

# Trigger
- 多文件代码修改
- 架构调整
- 重构
- 打包发布

# Workflow
1. 先输出方案。
2. 列实施计划和验证方式。
3. 等待用户确认。
4. 执行。
5. 总结测试和未验证项。

# Evidence
- See [evidence summary](../evidence/plan_then_implement.md).

# Exports
- [Claude export](../exports/claude/plan_then_implement.md)
- [Codex export](../exports/codex/plan_then_implement.md)

# Related
- [truthful_test_reporting](truthful_test_reporting.md)
```

### 5.2 新增 Workflow Graph Viewer

可直接复刻 OKF viewer 的消费端形态，但建议用 TS 重写，不直接拷 Python 生成器：

- 输入：OctoPerson OKF bundle。
- 输出：`okf/viz.html`。
- node types：Workflow Card / Skill / Policy / Evidence / Export Target / Reference。
- edge 来源：markdown links + frontmatter fields。
- detail panel：frontmatter、body、evidence summary、install matrix。
- filter：type、status、scope、target、sensitivity、carrier。

隐私注意：OKF viewer 当前 HTML 模板从 CDN 加载 Cytoscape/marked。OctoPerson 有 `--airgap` 目标，最好内联依赖或本地打包，不依赖外部 CDN。

### 5.3 将 Source Ledger 也做成 OKF references

OctoPerson 已有 `docs/SOURCE_LEDGER.md`，但它是一个长表。OKF 可以把来源拆成第一等 concept：

```text
references/
  platform-docs/
    codex_hooks.md
    claude_code_hooks.md
    openclaw_exec_approvals.md
  papers/
    awm.md
    reuseit.md
  security/
    prompt_injection.md
```

这样 Workflow Card 里的“为什么这条规则可执行 / 不可执行”可以链接到具体 source concept。

### 5.4 给 Review UI 增加“knowledge bundle preview”

现在 `renderReviewPanel()` 更偏 queue。OKF 可以做成 review 附件：

- card 页面：看 statement、trigger、证据。
- backlinks：哪些 skills/policies 会使用它。
- cited by：哪些 export targets 会包含它。
- conflicts：链接到冲突卡。

这会比纯 JSON/report 更适合人工审查。

### 5.5 可选 web enrichment，但只用于公开资料，不用于私有历史

OKF web pass 有价值，因为它把 seed URL、allowed host、path prefix、denied substring、max depth、max pages 都放在 tool 内部强制执行。这个设计可以借鉴到 OctoPerson 的“公开资料补全”里：

- 补全平台能力矩阵；
- 补全 source ledger；
- 补全 exporter 注意事项；
- 检查 docs 里的外部 claim 是否过期。

但不建议 P0 用 web pass enrich 用户历史提炼结果。OctoPerson 的核心资产来自本地私人历史，默认 local-first；外部网页最多补公开事实，不应把私有 evidence 送给 web/LLM crawler。

## 6. 可借鉴的代码点

### 6.1 OKFDocument parser/serializer

参考文件：`okf/src/enrichment_agent/bundle/document.py`

它做了：

- parse YAML frontmatter；
- preserve body；
- serialize frontmatter + body；
- validate required keys。

OctoPerson 可以用 TS 写一个等价模块，例如：

```text
packages/exporters/src/okf/document.ts
```

但 validator 要分两层：

- `validateOkfConformance()`：只强制规范要求，即 frontmatter parseable + non-empty `type`。
- `validateOctoOkfProfile()`：OctoPerson 自己强制 `title/description/timestamp/card_id/...`。

不要重复 OKF 当前实现里“规范要求”和“生成器内部质量要求”混在一起的问题。

### 6.2 Path/concept id 安全

参考文件：`okf/src/enrichment_agent/bundle/paths.py`

`concept_id_to_path()` 用 segment regex 限制 concept id，避免任意路径写入。这点适合直接迁移：

- card id -> safe filename；
- concept id 不允许 `..`、slash 注入、空 segment；
- reserved filename 不能作为 concept doc。

OctoPerson 当前 `safeFileName()` 已在 `assetStore.ts` 做了导出文件名替换，但 OKF exporter 需要更强的 path-level contract。

### 6.3 Index regeneration

参考文件：`okf/src/enrichment_agent/bundle/index.py`

它扫描目录下 concept frontmatter，按 type 分组生成 `index.md`，并给子目录合成描述。OctoPerson 可以做更确定性的版本：

- 不用模型合成目录描述；
- 用 manifest/card counts 生成目录说明；
- 对 type/status/scope 分组；
- index 里只放短 description，避免 context 膨胀。

### 6.4 Bounded web tool

参考文件：`okf/src/enrichment_agent/tools/web_tools.py`

最有价值的是这几个 guard：

- scheme 只允许 http/https；
- allowed hosts；
- path prefix allow-list；
- denied path substring；
- visited 去重；
- max pages；
- max depth；
- URL 必须从 seed graph 可达，拒绝模型凭空发明 URL。

如果 OctoPerson 将来做联网 source-ledger refresh，这套 guard 值得复用为设计，不建议直接复用 Python。

### 6.5 Augmentation guard

参考文件：`okf/src/enrichment_agent/tools/bundle_tools.py`

OKF web pass 写回已有 BigQuery Table 时，会拒绝删掉旧 `# Schema` 字段或减少 citations。这是一个重要模式：**模型可以 augment，但不能破坏 source-of-truth 内容。**

OctoPerson 可以更进一步：

- Workflow Card augmentation 不能删除 evidence ids；
- Policy augmentation 不能提升 automation level；
- Hook draft augmentation 不能从 advisory 变 blocking；
- Export target augmentation 不能扩大 scope；
- Evidence augmentation 不能把 `can_export_excerpt=false` 改成 true。

这些都应该是代码 invariant，不靠 prompt。

### 6.6 Static viewer generator

参考文件：`okf/src/enrichment_agent/viewer/generator.py` 和 `viewer/static/viz.js`

值得借鉴：

- 一次生成静态 HTML；
- bundle data JSON 嵌入页面；
- backlinks 由 edge 反向计算；
- 搜索、type filter、layout 切换。

需要修正：

- 内部链接解析规则必须统一。
- 避免 CDN 或提供 `--offline`。
- 对 markdown body 做安全渲染策略；当前 marked 直接 innerHTML，适合 trusted local bundle，但 OctoPerson 如果支持导入第三方 OKF，需要 sanitize。

## 7. 不建议照搬的地方

### 7.1 不要让 OKF 的宽松性削弱 OctoPerson 治理层

OKF 的合规模型是“消费者尽量读”。OctoPerson 的 apply/export 则必须 fail-closed：敏感泄漏、冲突导出、active blocking hook、marker conflict 都不能软处理。

所以 OKF 只能是投影层：

```text
Local strict store / registry / workflow-pack.yaml
  -> export-safe projection
    -> OKF markdown bundle
      -> viewer/search/agent-readable docs
```

### 7.2 不要把 evidence 原文写进 OKF

OKF 样例 bundle 主要是 public data，所以可以把 schema、query、citation 写得很完整。OctoPerson 的 evidence 来自私人历史，必须遵守现有 `ExportEvidenceRecord`：path hash、redacted/summary/no excerpt，不带 raw pointer，不带明文路径，不带敏感原话。

OKF evidence concept 应该是：

```markdown
---
type: Evidence Summary
title: Evidence for plan_then_implement
description: Redacted evidence summary for the workflow card.
tags: [evidence, redacted]
card_id: plan_then_implement
excerpt_policy: summary_only
---

# Summary
- 7 supporting signals across 4 sessions.
- 2 signals came from explicit corrections.
- No raw transcript text is included in this bundle.
```

### 7.3 不要把 web crawler 放进默认 pipeline

OKF agent 的 web pass 是合理的，因为它处理公开 BigQuery docs。OctoPerson 处理的是本地私人历史和工作方式，默认应继续 airgap/local-first。联网只适合 source ledger 和公开平台文档核验。

### 7.4 不要照搬 OKF 当前链接策略

观察到三处不一致：

- `SPEC.md` 推荐 absolute bundle-relative links：`/tables/customers.md`。
- `enrichment_instruction.md` 要求 relative links，理由是 GitHub 渲染更好。
- `viewer/generator.py` 建图只提取 relative `.md` links，跳过 `target.startswith("/")`。
- `viewer/static/viz.js` detail panel 内部链接重写却只处理 `href` starts with `/`。

OctoPerson 要先定一个自己的 link contract。我的建议：

- 文件内链接统一 relative，优先 GitHub 和本地 markdown 可读性；
- viewer 同时支持 relative 和 `/` absolute；
- linter 对 broken link 给 warning；
- 对 self-link、unsafe path 给 error。

## 8. OKF 对 OctoPerson 数据模型的映射建议

### 8.1 目录结构

```text
okf/
  index.md
  workflow-cards/
    index.md
    plan_then_implement.md
    truthful_test_reporting.md
  skills/
    index.md
    research_with_sources.md
  policies/
    index.md
    no_unverified_test_claims.md
  evidence/
    index.md
    plan_then_implement.md
  exports/
    index.md
    claude/
      index.md
      plan_then_implement.md
    codex/
      index.md
      plan_then_implement.md
  references/
    index.md
    platforms/
      codex_hooks.md
      claude_code_hooks.md
```

### 8.2 Concept type 列表

OKF 不要求中心注册 type，但 OctoPerson 自己可以用固定值：

- `Workflow Card`
- `Skill`
- `Policy`
- `Quality Gate`
- `Evidence Summary`
- `Export Target`
- `Source Reference`
- `Eval Report`
- `Runtime Feedback Summary`

### 8.3 Frontmatter 字段

通用字段：

```yaml
type: Workflow Card
title: ...
description: ...
tags: [...]
timestamp: ...
okf_version: "0.1"
octoperson_schema_version: "1.0"
```

Workflow Card 扩展字段：

```yaml
card_id: plan_then_implement
card_kind: workflow
scope_level: global
scope_target: null
automation_level: L2
recommended_carrier: skill
evidence_strength: source_backed
stability: stable
sensitivity: low
lifecycle_status: approved
artifact_version: 1
source_snapshot_id: snapshot-2026-06-16
```

Policy 扩展字段：

```yaml
policy_id: truthful_test_reporting
verifiability: tool_checkable
gate_semantics: final_response_continue
enforcement_strength: guardrail
failure_action: warn
```

Evidence Summary 扩展字段：

```yaml
evidence_for: plan_then_implement
excerpt_policy: summary_only
can_export_excerpt: false
source_count: 7
from_correction_count: 2
cross_project: true
```

## 9. 与当前 OctoPerson 实现的结合点

### 9.1 `packages/exporters`

新增：

```text
packages/exporters/src/okf/
  document.ts
  paths.ts
  renderWorkflowCard.ts
  renderPolicy.ts
  renderEvidenceSummary.ts
  index.ts
  linter.ts
  viewer.ts
```

在 `writeWorkflowPackAssets()` 之后生成 OKF bundle。注意复用 `toExportCard()`，不要从 local card 直接拿 raw evidence。

### 9.2 `packages/linter`

新增 `lintOkfBundle(root)`：

- 所有 concept frontmatter 可 parse；
- `type` 非空；
- OctoPerson profile 必需字段齐全；
- no export leakage；
- links 不越界；
- broken links warning；
- index files 可 parse；
- reserved filenames 不作为 concept；
- CDN/offline 模式检查。

### 9.3 `packages/cli`

新增命令：

```bash
octoperson export okf --out .octoperson-work
octoperson visualize --bundle .octoperson-work/okf
```

或者：

```bash
octoperson compile --okf --viz
```

### 9.4 `docs`

新增 `docs/09_OKF_EXPORT.md`，说明：

- OKF 是 export format，不是 canonical IR；
- sensitive/evidence 导出策略；
- concept type 和 frontmatter profile；
- link contract；
- viewer 的 offline/CDN 策略；
- conformance 与 OctoPerson profile validation 的区别。

## 10. 风险和开放问题

### 10.1 OKF v0.1 仍是 draft

Google Cloud 官方说明也强调 OKF v0.1 是 starting point，不是 finished standard。[1] GitHub issues 里已经有：

- conformance corpus/runner；
- ontology integration；
- provenance fields；
- OKF scope 是否覆盖 single conceptual atom 之外的文档；
- OpenAPI producer；
- org/adoc 支持；
- Doclang 等相邻格式讨论。[8]

这意味着 OctoPerson 不能把 OKF 当稳定核心依赖，只能做兼容投影。

### 10.2 Markdown 的表达能力有限

Hacker News 讨论里有两类典型意见：一类认为 Markdown 是人和 LLM 的最低公分母，另一类认为没有 typed/labeled graph 很难充分表达知识关系。[9] 对 OctoPerson 来说，解决方法不是选边站，而是分层：

- OKF markdown 表示人/agent 可读层；
- `workflow-pack.yaml` / JSON schema 表示强语义层；
- viewer 可从两者合成 richer graph。

### 10.3 OKF 现有 viewer 不是安全边界

当前 viewer 假设 bundle trusted，本地静态查看问题不大。但如果 OctoPerson 未来支持导入第三方 OKF，需要：

- markdown sanitize；
- 禁止 script/html 注入；
- 禁止 external link 自动加载；
- viewer offline；
- CSP。

### 10.4 样例 bundle 容易过长

GA4 `tables/events_.md` 非常长，适合完整 schema 但不适合直接塞进 agent context。OctoPerson 的 workflow card OKF body 应该更短，把大内容拆成 `references/`，并让 `index.md` 只放摘要。

## 11. 推荐实施计划

### P0：OKF exporter + linter + docs

目标：不引入 LLM，不引入 web crawler，只把现有 reviewed cards 导出成 OKF。

验收：

- `octoperson export okf` 生成 bundle。
- `lintOkfBundle()` 通过。
- `index.md` 自动生成。
- sensitive evidence 不泄露。
- `pnpm test` 增加 OKF exporter/linter 测试。

### P1：Workflow graph viewer

目标：生成 `okf/viz.html`，支持本地打开浏览 Workflow Card graph。

验收：

- nodes: cards/skills/policies/evidence/export targets。
- edges: card->evidence, skill->card, policy->card, export->card, conflicts/supersedes。
- search/filter: type/status/scope/target/sensitivity。
- offline mode 无 CDN。
- Playwright 或简单 DOM/JSON test 验证 bundle data 正确嵌入。

### P2：Source Ledger OKF 化

目标：把 `docs/SOURCE_LEDGER.md` 拆成 references concepts，让 cards/policies 能链接到平台能力事实。

验收：

- `references/platforms/codex_hooks.md` 等存在。
- policy docs 可链接到 source refs。
- report 中能列出 claim/source/certainty。

### P3：受限 web refresh

目标：只对公开平台文档/source ledger 做 bounded crawl，不碰本地私人 evidence。

验收：

- allowed host/path/depth/pages 硬限制。
- 所有 fetched URL 进入 audit log。
- 用户显式 opt-in。
- airgap 下禁用。

### P4：外部 OKF import

目标：可导入其它 OKF bundle，作为 cold-start 或 reference docs。

验收：

- 只导入为 references，不自动变 active workflow card。
- 所有 imported claim 标 `source_authority=external_content`。
- 必须 review 才能转化为 Workflow Card。

## 12. 最终判断

OKF 对 OctoPerson 的最大价值不是“提供新的 agent 技术栈”，而是提醒我们：**OctoPerson 编译出来的个人工作方式资产，应该同时是严格治理对象，也是可读、可 diff、可链接、可浏览、可被其它 agent 逐级消费的知识 bundle。**

最合适的定位是：

```text
OctoPerson internal core:
  Event / Episode / Evidence / WorkflowCard / Policy / Manifest
  strict schema, review-first, privacy-first, rollback/eval

OctoPerson OKF projection:
  markdown concepts + frontmatter + links + index + static viewer
  human-readable, agent-readable, git-friendly, portable
```

这能增强 OctoPerson 的产品表达力和迁移性，但不会削弱它真正重要的证据、生命周期和安全边界。

## 13. 关键来源

[1] Google Cloud Blog, “Introducing the Open Knowledge Format”, 2026-06-13. https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing  
[2] OKF specification, `okf/SPEC.md`. https://raw.githubusercontent.com/GoogleCloudPlatform/knowledge-catalog/main/okf/SPEC.md  
[3] OKF README / Enrichment Agent. https://raw.githubusercontent.com/GoogleCloudPlatform/knowledge-catalog/main/okf/README.md  
[4] GoogleCloudPlatform/knowledge-catalog OKF directory. https://github.com/GoogleCloudPlatform/knowledge-catalog/tree/main/okf  
[5] Google Cloud ADK docs. https://docs.cloud.google.com/gemini-enterprise-agent-platform/build/adk  
[6] BigQuery `INFORMATION_SCHEMA.TABLES` docs. https://docs.cloud.google.com/bigquery/docs/information-schema-tables  
[7] BigQuery `INFORMATION_SCHEMA.COLUMNS` docs. https://docs.cloud.google.com/bigquery/docs/information-schema-columns  
[8] knowledge-catalog GitHub issues list, accessed 2026-06-16. https://github.com/GoogleCloudPlatform/knowledge-catalog/issues  
[9] Hacker News discussion, “Google proposes Open Knowledge Format based on Markdown”. https://news.ycombinator.com/item?id=48517735  
[10] Karpathy LLM Wiki gist. https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f
