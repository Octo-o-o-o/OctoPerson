# OctoPerson Post-Push Supplement Plan

日期：2026-06-05

## 1. 第一轮真实测试结论

测试输入：本机 Claude Code 与 Codex JSONL 历史，`--max-files 80 --max-lines 2000`。

测试链路：

- `scan`：39,189 events，0 warnings。
- `distill`：228 episodes，54 cards。
- `review --auto-accept`：approved=42，rejected=4，sensitive_hold=8。
- `compile`：ok=true。
- `eval`：passed=true。
- `apply --init-marker`：CLAUDE.md / AGENTS.md 均可写入并可 rollback。
- Browser 预览：review queue 可见，核心卡和状态摘要可读。

已修复问题：

- 私有路径只在 `index` 阶段深度脱敏，导致用户直接跑 `scan -> distill -> compile` 时 export asset 编译失败。
- `CLAUDE.generated.md` / `AGENTS.generated.md` 曾忽略 target export bit，把 `project_file` 卡错误写入目标 Markdown。

当前不足：

- 目标 Markdown 导出为空：真实数据中 `targetMarkdownExported=0`，用户拿到的是安全但基本无内容的 CLAUDE/AGENTS 模板。
- Review 队列噪声过高：54 张卡里有 47 张普通 preference、42 张 project_file；其中至少 3 张是图片/base64 类 statement，4 张 statement 过短，5 张过长。
- 核心高价值卡被 hold：`plan_then_implement`、`research_with_sources`、`truthful_test_reporting`、`file_link_present` 都是高置信卡，但因 evidence 冲突/敏感保护被 auto-review 置为 `sensitive_hold` 或 `none`，没有进入可导出资产。
- review 页面缺少决策解释：用户能看到 status/conflicts，但看不到为什么被 hold、为什么不导出、下一步应该怎么处理。
- 显式指令抽取过宽：一次性任务、图片 payload、窗口 hint、临时运行指令被当作长期 preference 候选。

## 1.1 第二轮基线测试补充

第二轮基线未改实现，仅重新按真实顺序执行 `scan -> distill -> review -> compile -> eval`，用于确认补充方案的指标。

结果：

- cards=54。
- status：sensitive_hold=8，approved=42，rejected=4。
- carrier：none=12，project_file=42。
- kind：workflow=1，quality_gate=3，preference=47，anti_preference=3。
- targetMarkdownExported=0。
- leakyEvidenceExcerpts=0。
- base64LikeStatements=3。
- shortStatements=4。
- longStatements=5。
- `AGENTS.generated.md` 只有模板头部，没有实际 workflow 内容。

结论：第一轮修复解决了安全和误导出问题，但产品主问题已经从“会泄漏/会误写”变成“过度保守且噪声过高”。后续实施应优先提升抽取质量、review 解释和低风险核心卡导出，而不是扩大自动化权限。

## 2. 补充目标

本轮补充不改变安全底线，目标是让真实用户首次运行后得到“少而准、可审查、可导出”的候选结果：

- 默认 review 队列减少明显噪声，不展示图片/base64、大段 JSON、窗口 hint 和过短碎片。
- 核心工作流卡在 evidence 摘录不可导出时仍能以 `summary_only` 或 no-excerpt evidence 进入 review，而不是整卡失效。
- 高置信、低风险、跨项目/跨工具的工作流可以进入 target Markdown 或 skill 草案；敏感 evidence 不导出摘录。
- Review 页面解释每张卡的 hold/export 原因，并显示哪些卡会写入 CLAUDE/AGENTS。
- CLI report 给出用户最关心的导出摘要，而不仅是 context budget。

## 3. 设计方案

### 3.1 指令噪声过滤

新增 instruction noise classifier，用于显式指令抽取前过滤：

- 丢弃图片/base64 payload：包含 `base64`、`iVBOR`、`/9j/`、`media_type`、大段 JSON 图片结构。
- 丢弃 UI/window hint：包含 `<cu_window_hints>`、`The user is pointing at` 等运行时上下文。
- 丢弃过短碎片：标准化后少于 12 字符或只剩编号/单词。
- 丢弃明显一次性执行命令：以 `Run:`、`node ... setup`、`AskUserQuestion` 这类工具安装/一次性操作为主，除非重复出现。
- 限制 statement 长度：展示层最多 160 字，原始 evidence 留在本地。

### 3.2 Evidence 降级而不是整卡 hold

调整 evidence 生成与 review 决策：

- 每条 evidence 独立判断 `can_export_excerpt`。
- 如果卡有敏感 evidence，但 statement/trigger/steps 是通用且低敏，则卡可保持 `approved` 或 `review_pending`，只把 evidence excerpt 降为 `summary_only` / `none`。
- `sensitive_hold` 仅用于 statement 本身敏感、包含 secret、或所有 evidence 都不可安全支持的卡。
- 冲突不再默认全量 reject/hold；固定模式卡与一次性 instruction 的冲突应标记为 `review_pending`，而不是阻断核心工作流。

> **实现状态（v0.1.0）**：冲突→`review_pending` 已落地（auto-review 的 `defer` 动作，见 `packages/core/src/review.ts` 与 `packages/cli/src/workflow.ts`：冲突卡进 review 队列并暂关导出，等人工解决而非终态 reject）。evidence 降级当前是**二态**：导出投影默认产出 `redacted` / `none`，`summary_only` 仅在 `privacy_mode=local_summary` 时由 `toExportEvidenceRecord` 产生（v0.1.0 无 LLM 摘要生产者，故摘要档只标策略、不带正文）。per-evidence 的 `can_export_excerpt` 基于事件 `sensitivity` 判定，未做"通用低敏 statement + 敏感 evidence 时整卡保留、仅 evidence 降级"的逐条精细化。

### 3.3 Target Export Eligibility

新增导出资格判断：

- `eligible_for_target_export=true` 条件：
  - lifecycle 为 `approved` 或 `active`。
  - statement 不含敏感/噪声。
  - evidence_strength 为 `source_backed`，或固定模式卡 evidence >= 2。
  - automation level 不超过 L3。
  - 无 P0 冲突；只有一次性 instruction 反证时可降级为 `review_pending`。
- 固定四类核心卡优先导出为 skill 或 CLAUDE/AGENTS 索引：
  - plan_then_implement
  - research_with_sources
  - truthful_test_reporting
  - file_link_present

> **实现状态（v0.1.0）**：未引入独立的 `eligible_for_target_export` 字段。导出资格由两处分散实现——`packages/core/src/strategy.ts` 的 `routeCarrier`（distill 期按 kind/automation/scope/stability 决定 `exports.*` 布尔）＋ `packages/review-ui` 的 `isTargetExportable`（`isReviewed && exports.claude_md`）。本节列举的 `automation≤L3`、`evidence_strength=source_backed 或固定模式 evidence≥2`、`无 P0 冲突` 等**未作为统一合取 gate**；四类核心卡的优先导出经由 `routeCarrier` 的载体路由达成，效果等价但实现更隐式。后续若要逐字段对齐本节，应新增显式资格判定器并把上述条件收敛为单一 gate。

### 3.4 Review UI 增强

Review panel 增加：

- `Exportable: claude=N, codex=N, skill=N, held=N`
- 每张卡显示 `export_reason` / `hold_reason`
- 每张卡显示 evidence policy 统计：`excerpt=3, summary_only=4, none=3`
- 噪声过滤统计：`filtered_noise=N`
- 目标导出预览区：列出会进入 `CLAUDE.generated.md` 和 `AGENTS.generated.md` 的卡。

### 3.5 Report 增强

`report` 增加：

- events / episodes / cards / reviewedCards。
- review status/carrier/kind 统计。
- target Markdown 导出数量。
- noise/sensitive/conflict 统计。
- top held cards 和 hold reason。
- generated Markdown 行数。

## 4. 实施步骤

1. 在 core extraction 中增加 instruction noise classifier，并为过滤行为补单测。
2. 调整 evidence export policy：敏感摘录降级，不让低敏通用卡因 evidence 路径而整卡 hold。
3. 调整 auto-review：区分 card sensitivity 和 evidence sensitivity；冲突默认进入 `review_pending`，仅 P0 风险 reject。
4. 增加 target export eligibility 和固定核心卡的保守导出策略。
5. 增强 review-ui 和 CLI report，输出可导出摘要、hold 原因和噪声统计。
6. 用真实 Claude/Codex 历史第二轮测试，对照第一轮指标更新本文件。
7. 完整跑 lint/typecheck/test/build，再提交并推送。

## 5. 验收标准

- 自动化：`pnpm lint`、`pnpm typecheck`、`pnpm test`、`pnpm build` 全部通过。
- 隐私：真实测试中 `leakyEvidenceExcerpts=0`。
- 噪声：真实 review 队列中 `base64LikeStatements=0`，明显短碎片不进入卡片。
- 产出：真实测试中至少 2 张核心卡进入 target Markdown 或 skill export。
- 安全：包含 secret/private path 的 evidence 不导出原文摘录。
- 可解释：review panel 能说明每张 held/rejected/exported 卡的原因。
- 可回滚：`apply --init-marker` 和 `rollback` 成功。

## 6. 实施后验证结果

最终真实测试目录：`.tmp/final-real-check`。

执行链路：

- `scan`：39,189 events，0 warnings。
- `distill`：228 episodes，54 cards。
- `review --auto-accept`：54 cards。
- `compile`：ok=true。
- `eval`：passed=true。
- `report`：输出 review、targetMarkdown、quality、heldCards、budget。
- `apply --init-marker`：CLAUDE.md / AGENTS.md 均 applied=true。
- `rollback`：rolledBack=2。
- Browser 预览：可见 `Exportable`、`Target Export Preview`、`decision`、`evidence_policy`。

指标对比：

| 指标 | 第二轮基线 | 实施后 |
|---|---:|---:|
| cards | 54 | 54 |
| approved | 42 | 40 |
| sensitive_hold | 8 | 11 |
| targetMarkdownExported | 0 | 3 |
| skillExported | 0 | 1 |
| leakyEvidenceExcerpts | 0 | 0 |
| base64LikeStatements | 3 | 0 |
| shortStatements | 4 | 0 |
| longStatements | 5 | 0 |
| generatedContainsWorkspacePath | 未检查 | false |

最终导出摘要：

- `AGENTS.generated.md`：包含 `plan_then_implement`。
- `CLAUDE.generated.md`：包含 `plan_then_implement`、`research_with_sources`、`file_link_present`。
- `truthful_test_reporting` 保持 hook carrier，不进入 active target Markdown；hook trust 仍需后续人工/平台信任流程。

结论：本轮补充达到验收标准。真实输出从“安全但空”改为“安全且有核心工作流内容”；明显 payload 噪声被过滤；`~/WorkSpace` 等本地路径不会进入生成导出。
