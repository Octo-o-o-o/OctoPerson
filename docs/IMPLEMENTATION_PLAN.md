# OctoPerson · 分步骤实施计划（Implementation Plan）

> 目标状态：**一次把所有值得实施的部分做完，最终是一个完整、可用、自洽的 OctoPerson**。分 Phase **只为开发与提交（commit）便利，不分期上线、不发布半成品**。
> 上游：[`../OctoPerson.opus.md`](../OctoPerson.opus.md) + 本目录各专题文档（README 列出术语约定，务必遵守）。
> 技术栈：**Node/TypeScript，pnpm monorepo**；核心 `octoperson-core`（DI 库）。

## 0. 全局约定

- **执行顺序铁律**：复用审计 + core 骨架 → schema → 连接器(CC/Codex) → 脱敏/索引 → 抽取 → 合并/打分/生命周期 → 策略+预算 → Review → 导出(marker)+linter → 版本/Install Matrix/回滚 → Eval → CLI/cold-start → OpenClaw adapter → Hermes adapter → MCP/安全加固/端到端。
- **每个 step 完成后**：① 自测（单测 + 关键路径手测）；② 修复发现的疏漏/不足/错误/不一致/过度设计，再次 review；③ 通过后 commit（语义化 message）。
- **每个 Phase 开始前**：回看已实施内容，重评本 Phase 计划是否仍值得做、是否需调整、调整是否影响后续 Phase；有明确建议就按建议继续，否则必须与发起人确认（给出完整问题描述 + 修正建议）。
- **质量门禁（贯穿）**：`pnpm typecheck && pnpm lint && pnpm test` 必须绿；不引入未脱敏的真实 secret 到测试 fixture；不向外发送原始 transcript。
- **Definition of Done 拆两层（据 Codex 复审：7 天真实信号无法在单次实施内验证）**：
  - **Pre-merge DoD（= 实施完成判定，本次必须达成）**：在作者本机真实历史上跑通 `scan→…→apply→rollback→eval` 全链路；产出 ≥10 张可审查卡、用户无重大改写接受 ≥5 张；导出到 CC/Codex（marker 写入、可回滚），OpenClaw/Hermes dogfood 可产出 draft；**replay 中 ≥3/8 指标优于 baseline（指标集见 P10）、shadow 误触发率 <20%**（人工接受用 review log 作为证据，非自动指标）；导出文件不泄露 secret/private excerpt、rollback 能恢复所有 marker region；安全检查通过。
  - **Post-apply success（导出后 7 天真实反馈，非实施阻塞、单独度量）**：重复提示/纠错次数下降。

---

## Phase 0 — 工程地基 + Octo 家族复用审计 + core 骨架

**目标**：可构建的 monorepo + `octoperson-core` DI 骨架 + 复用决策落地。

**步骤**：
1. 初始化 pnpm monorepo：`packages/{core,connectors,redaction,index,providers,exporters,linter,cli,review-ui}` + 根 `tsconfig`、`eslint`/`biome`、`vitest`、CI（typecheck/lint/test）。**建立薄 CLI shell + stub commands（据 Codex 复审：P7/P8/P10 都需用户路径，CLI 不能等 P11；每 phase 扩展对应命令）**。
2. **执行 07_OCTO_REUSE 的可复用性审计**：实地核对 OctoAudit `audit-core`/assistant-pack loader/exportGate/propose-apply 的许可、依赖、可抽取边界；产出 `docs/REUSE_AUDIT_RESULT.md`（逐项：直接复用/改造/不用）。
3. 抽 `octoperson-core` 骨架：定义 DI 接口 `OctoCoreDeps { db, config, logger, modelProvider, packResolver, traceSink, clock, uuid, historyReader }`（仿 audit-core），各模块留空实现 + 类型。
4. 移植/重写 **assistant-pack loader**（按 manifest.version sync 到 runtime，只读 runtime）作为 pack 基础设施。**P0 只支持 local/builtin 来源（remote source 延后，避免供应链/安全复杂度，据 Codex 复审）**。

**交付物**：可 `pnpm build` 的空骨架 + 复用审计结果 + DI 接口 + pack loader。
**自测/验收**：monorepo typecheck/lint/test 绿；core DI 接口可用 in-memory stub 实例化；pack loader 能加载一个最小 fixture pack。

---

## Phase 1 — Schemas（数据模型）

**目标**：全部 Zod schema 落地（03_DATA_MODEL）。

**步骤**：
1. `Event`（含 cwd/gitBranch/sessionId/uuid/parent_uuid/event_type/content_redacted/sensitivity/metadata + `tool_result_summary`）。
2. `Episode`（user_goal/task_type/outcome/events[]/privacy_class）。
3. `Candidate / WorkflowCard`（trigger/preconditions/steps/postconditions/fallback/not_applicable/**scoring(单源)**/evidence_strength/**content_hash(卡片去重)**/stability/lifecycle 双时间轴/automation_level/recommended_carrier/exports/review/**provenance + schema_version**）。
4. `Evidence`（含 `evidence_role: supporting|counter|failure|override`）+ lineage（append-only + hash 链）类型。
5. `workflow-pack.yaml` 清单 schema（pack manifest + 子文件结构，profile.yaml 为成员）。
6. `Policy / QualityGate`（可验证性五类 + 四类执行语义 + `enforcement_strength`）。
7. 打分类型 `confidence_score/impact_score/risk_score/export_priority`（**全加权加法，含 impact 不 ×outcome_rate、排序不连乘**）。
8. `RuntimeFeedbackEvent`（03 §5b，§5.10/§5.11 闭环唯一事件契约）+ `ExportEvidenceRecord`（导出投影，`.strict()` 拒本地字段）。

**收口（据 Codex 复审，见 03 附录 B）**：confidence 单源（只 `scoring.confidence_score`）；状态三层（`lifecycle.status` 权威 / `install_matrix` per-target 通道含 canary/stable/stale / `review.status` 只读投影）；evidence 拆 `dedupe_hash`(幂等) 与 `row_hash`(链) + `source_authority` + 摘录策略；每个持久对象带 `schema_version`。
**自测/验收**：每个 schema 有 valid/invalid fixture 单测 + **migration fixtures**（旧 schema_version → 新）；序列化 round-trip 一致；打分纯函数单测（加权加法、单因子缺失只降分不清零、无连乘排序）；**CI 对 03 文档中每个「valid 示例」跑 `parse()` 必通过**（防文档示例与 schema 漂移，据 Codex 复审 P1-5）；**ExportEvidenceRecord `.strict()` 漏字段测试**：含 raw_pointer/明文路径的对象 parse 必失败。

---

## Phase 2 — 连接器 + 宽容解析 + Episode Segmenter（CC + Codex）

**目标**：从真实 JSONL →（连接器阶段最小脱敏）→ Event → Episode。
> ⚠️ **脱敏前移到连接器（据 Codex 复审，解决与 P3 的顺序冲突）**：`RawEvent`（仅内存、**永不持久化**）→ 最小脱敏 + 源头排除（.env/credentials/auth.json…）+ tool_result_summary → `Event`（**落库前必为脱敏态，content_redacted 已填**）。P3 在此基础上做**深度** secret 扫描 + 索引，不是首次脱敏。

**步骤**：
1. `claude-code` connector：读 `~/.claude/projects/**/*.jsonl` + `history.jsonl`；映射真实字段；**宽容解析**（未知 type 进未知桶，不报错）；用 `version` 路由。
2. `codex` connector：读 `~/.codex/sessions/**/*.jsonl`（+ `history.jsonl`）；处理解析坑（agent_message vs response_item 去重、token 累计、IDE 注入剥离、session_meta 首行、多版本）。
3. `episode-segmenter`：按用户目标/时间间隔/compact 边界/tool burst/文件集/final summary/任务类型切分；一 session 可多 episode；失败保留 parent_uuid 链。

**自测/验收（每 connector 必备 golden fixtures）**：`sample-claude.jsonl` / `sample-codex.jsonl` / **unknown-format / corrupted-session / long-mixed-topic / tool-result-heavy** fixture；每 parser 保证：不崩溃、能降级、未知 type 进 unknown 桶（带 raw_type/parse_warnings）、不静默丢证据；segmenter 在长 session 上产出合理多段且 `boundary_reason`/`segmentation_confidence` 正确。

---

## Phase 3 — 深度脱敏扫描 + 索引（扩展 P2 的连接器最小脱敏）

**目标**：在 P2「连接器最小脱敏」基础上，加**深度** secret/PII 扫描 + 索引（**不是首次脱敏**）（04_SECURITY）。

**步骤**：
1. 脱敏层：gitleaks/trufflehog 子进程 + detect-secrets 或等价 + 自定义 regex（AI key/JWT/DB URI/SSH/邮箱/手机号）；熵+结构过滤；命中→带类型占位符。
2. `tool_result_summary`：默认只摄取结构化摘要（command/exit_code/output_class/files_created/evidence_usable_for_gate/可选脱敏摘录），不摄取原文。
3. 源头排除（.env/credentials/*.pem/auth.json…）+ sensitivity/privacy_class 分级 + Privacy Modes。
4. SQLite(better-sqlite3) + FTS5 索引（仅存脱敏摘录 + 指针，不复制原文）。

**自测/验收（redaction 回归套件，安全是正确性的一部分）**：synthetic secrets corpus + real-history scrubbed fixtures 上跑 redaction recall（含「粘贴代码里的邮箱」模式）+ **false-negative 跟踪**；**export leakage test**（导出包/证据里不得出现 secret、明文路径、未授权摘录）；redaction 版本化（`redaction_version`）；索引/pack 中无原始 secret、仅 path_hash；FTS 检索可用；`no_export`/sensitive 项不进可外发集合。

---

## Phase 4 — 抽取引擎（规则信号 + LLM）+ Provider 抽象

**目标**：从 Episode 产出候选（含证据）。

**步骤**：
1. 规则信号抽取：重复指令、用户纠错、重复命令/文件路径、approval 拒绝、final artifact 类型。
2. `model-provider` 抽象：`local`(Ollama,默认) / `host-cli`(experimental，能力检测+失败降级) / `byok`；provider contract（no tools / **egress allowlist——仅打配置的模型端点** / no side effects / JSON-only / timeout / audit log / **能力检测失败则禁用该 provider**）。
   - **Host CLI 必须在可验证沙箱 runner 内执行（据 Codex 复审 P1-6，仅版本嗅探不够，见 04_SECURITY）**：env scrub（剥离 API key/token 环境变量）+ 只读文件系统白名单 + 网络代理 egress 白名单（只放模型端点）+ 资源/超时限制 + 审计证据落 audit log；**任一 guard 无法证明 → 禁用 Host CLI provider，降级到 local/规则模式**。
3. LLM 抽取器（schema 约束、强制 JSON、附 evidence id）：profile/workflow/scope/conflict + 反证识别；分批蒸馏（按项目→跨项目→全局→冲突）。
4. **本地降级**：无 Ollama/JSON 不稳→纯规则模式仍产「重复指令候选」，不阻断。

**自测/验收**：offline 纯规则模式无模型可跑；本机真实历史产出候选；候选都带 evidence + 来源；host-cli 在不满足契约时正确降级。

---

## Phase 5 — 合并 / 冲突 / 作用域 / 打分 / 生命周期 / 证据模型

**目标**：候选→可信卡片。

**步骤**：
1. dedupe（卡片 `content_hash` + 证据 `dedupe_hash` 幂等）；conflict（双时间轴，新证据 supersede，标 superseded_by，不静默覆盖）；scope 判定（跨项目→global、单项目→project…）。
2. 打分：confidence/impact/risk/export_priority（加权加法）；correction 权重最高。
3. 生命周期状态机（draft→eval_pending→evaluating→review_pending→approved→active→superseded/...）+ 改进提案。
4. 证据模型落地（supporting/counter/failure/override）；冲突进 review queue 并解释。

**自测/验收**：dedup/conflict/scope 单测；打分单调、无清零；生命周期非法转移被拒；override 证据能压制对应卡片触发。

---

## Phase 6 — 编译策略选择器 + 上下文预算编译器

**目标**：决定「每条 → 哪类载体」并装箱（§5.7/§5.8）。

**步骤**：
1. usage-shape 画像 + carrier 决策表 + `carrier_score`（加权）；最小够用原则。
2. context budget compiler：短规则→CLAUDE/AGENTS、长流程→skill、强门禁→hook/policy、低频→references；各载体长度预算（CLAUDE ≤200 行、Codex 32KiB、Hermes 字符上限…）。

**自测/验收**：给定候选→推荐载体+理由，可一键改；预算超限被拆分/降级；专才型用户不被塞过多 skill。

---

## Phase 7 — Review UI + propose/apply 审查流

**目标**：review-first 落地（仿 OctoAudit proposePatch）。

**步骤**：
1. Review 界面（TUI=Ink 或本地 web=React）：卡片列表 + 证据面板 + accept/edit/reject/demote/convert-to-skill/mark-sensitive/调自动化等级/改载体；顶部「使用形态总览 + 推荐策略」。
2. `propose → {afterPreview, diff, validation} → 用户确认 → apply`，AI 永不静默落库。

**自测/验收**：审查一组 fixture，决策持久化；propose 的 diff/validation 正确；拒绝项不进导出。

---

## Phase 8 — 导出器 + Marker/Patch 契约 + 导出 Linter + 最小 manifest/rollback（CC/Codex）

**目标**：Public MVP 可导出、可审查、不破坏用户文件、**可安全回滚**。
> ⚠️ **最小 `backup + export manifest + rollback` 在本 phase（据 Codex 复审：没有 manifest 的 apply 不能安全回滚，不能等 P9）**；P9 只扩展 git-backed 版本、Install Matrix、channel 灰度。

**步骤**：
1. exporters：`claude`（CLAUDE.md/.claude/rules/.claude/skills/hooks/settings）、`codex`（AGENTS.md/~/.agents/skills/hooks/config）、`agent-skill`（SKILL.md 两式模板）。
2. Marker/Patch 契约：① Markdown 三模式（replace_marker_region/append_versioned_block/external_pack_only，`OCTOPERSON:BEGIN/END`，marker 外不动、无 marker 只 patch、被改进 conflict）；② **JSON/TOML 专用 patch 契约**（hooks.json/settings.json/config.toml）：只写 `octoperson` managed key、schema validate、三路 diff、备份+manifest 精确 key 路径、disable switch、**默认不改全局 approval_policy/sandbox_mode**。
3. 导出 Linter + 就绪门禁（矛盾/过长/敏感/项目规则误升全局/危险表达/skill 过宽/覆盖手写/缺证据）；`enforcement_strength` + 四类门禁语义。
4. **hook 发布闸在本 phase 落地（fixture/shadow/disable/rollback，据 Codex 复审前移）**：P8 **只产 advisory/guardrail draft + shadow 配置**；**任何 enforceable/active 阻断型 hook 不在 P8 启用**（激活留到 P14 加固，且必须先过本 phase 的 fixture+shadow）。

**自测/验收**：导出到临时目录；Markdown marker 与 JSON/TOML patch 写入/重写/冲突路径都对、不动用户其它键、不改全局 approval/sandbox；linter 命中坏样例；不覆盖 marker 外内容；占位符未填阻断 final；P8 不产出任何 active 阻断型 hook。

---

## Phase 9 — 版本治理扩展（git 版本 + Install Matrix + channel 灰度）

**目标**：在 P8 的最小 manifest/rollback 上，扩展 git-backed 版本、Install Matrix、canary/stable 灰度通道（05_VERSIONING_EVAL）。

**步骤**：
1. git-backed 资产目录；artifact/pack 版本；channel(draft→canary→active→stable→archived)。
2. export manifest（写了哪些文件/哪段 marker/pack 版本）；一键回滚（按 pack/卡/工具）。
3. Install Matrix（artifact×target 状态：not_exported/draft/canary/active/stale/conflict/rolled_back）。

**自测/验收**：apply→manifest→rollback 精确恢复（只动 marker 段）；Install Matrix 反映真实状态；canary→active 灰度可用。

---

## Phase 10 — Eval / Replay Harness

**目标**：证明导出真的有用，非「模型自评」。

**步骤**：
1. 时间切分回放（T 前归纳、T 后测试）；4 组 baseline（无资产/现有 CLAUDE/手写规则/OctoPerson pack）。
2. labeling 协议（哪些 episode 算成功/失败/纠错/重复提示，用户少量确认）；shadow mode（只记录会触发什么，估 false positive）。
3. 指标集：plan_before_action/evidence_cited/file_link_present/tests_truthfully_reported/real_device_not_overclaimed/destructive_action_confirms/user_correction_needed/trigger_precision；每 pack 出 eval 报告（含 promote 门槛）。
4. **运行反馈事件（§5.10 闭环，本 phase 只本地记录，不依赖 7 天数据）**：复用 P1 已定义的**唯一** `RuntimeFeedbackEventSchema`（03 §5b：`workflow_triggered/trigger_mode/user_overrode/user_correction_after/false_positive/tests_evidence_present/real_device_test_claimed/final_user_feedback` + `card_id/episode_ref`），落本地 append-only 日志；与 shadow mode 共用记录通道、`false_positive` 与 shadow 误触发率**统一口径**；消费端（自动调 confidence/automation_level）接 P5 打分，**实际自动调整跑在 Post-apply 数据上**（非本次阻塞）。MCP `record_feedback`（P14）与 hook 是该事件的两个写入口（字段名全部以 03 §5b 为准）。

**自测/验收**：在本机历史用 2026-04 切分跑回放，产出对照报告；shadow mode 不影响真实 agent；运行反馈事件 schema 有 valid/invalid fixture，记录→读取 round-trip 一致。

---

## Phase 11 — Cold-start / 低数据路径 + UX polish

**目标**：新用户可用 + 体验收尾（CLI 薄壳已在 P0 建立、逐 phase 扩展命令；本 phase 不是首次装配 CLI）。
> Cold-start 先做 **CLAUDE.md/AGENTS.md Markdown 反向解析**（借鉴 OctoAudit 安全校验思想；Word→模板导入范式属可选增强，不在 MVP 关键路径，据 Codex 复审）。

**步骤**：
1. CLI（clipanion/commander）：`scan/index/distill/review/compile/apply/lint/rollback/eval/report`（`--local`默认、`--host-cli`/`--byok`/`--airgap` opt-in）。
2. Cold-start：反向导入现有 CLAUDE.md/AGENTS.md/skills（复用 OctoAudit Word→模板导入范式）；问卷生成初始 pack；模板库；shadow 一周后再提炼；低数据封顶置信度。

> **实现状态（v0.1.0）**：已实现命令面为 `scan / index / distill / review / compile / apply / lint / rollback / eval / report / cold-start / export-vault / status / channel promote / doctor`（见 `packages/cli/src/index.ts`）。相对本步清单，多出 `cold-start` / `export-vault` / `status` / `channel promote` / `doctor`；`eval` 为顶层命令（无 `replay` 子命令、无 `--split`）。

**自测/验收**：在真实数据跑通完整 CLI 闭环；在空/低数据账户跑 cold-start 不产高置信结论。

---

## Phase 12 — Private Dogfood：OpenClaw adapter

**目标**：作者本机 OpenClaw dogfood 跑通。

**步骤**：
1. `openclaw` connector：读 workspace 文件 + `memory/YYYY-MM-DD-HHMM.md` + wiki + skills + per-agent sqlite；6 级 skill 优先级；mcp serve（可选结构化数据源）。
2. exporters 分离：`openclaw-official`（workspace MEMORY/USER/AGENTS/skills）与 `openclaw-custom-wiki`（用户自建 wiki，经其 CLI）；append_versioned_block 写入；exec-approvals/plugin-hook 感知。

**自测/验收**：在作者真实 OpenClaw 上产出 workspace draft（不自动覆盖）；官方 vs 自建 wiki 两条路径正确分离。

---

## Phase 13 — Hermes adapter（纳入「全部值得实施」）

**目标**：Hermes dogfood（读 + distribution draft）。

**步骤**：
1. `hermes` connector：读 `memories/{MEMORY,USER}.md` + `state.db`(FTS5) + `SOUL.md` + skills + config。
2. `hermes` exporter：USER/MEMORY（字符预算 2200/1375、frozen snapshot 提示、默认只 patch 不自动 append）；profile distribution draft（强制排除 auth/.env/memories/sessions/state.db/logs/workspace/plans/home/*_cache/local）；blocklist/approval/Tirith 感知（无 PreToolUse hook）。

**自测/验收**：在作者真实 Hermes 读取并产出 distribution draft；不超字符预算、不含排除项。

---

## Phase 14 — MCP server（可选）+ 安全加固 + 端到端集成

**目标**：收口为完整状态。

**步骤**：
1. Personal Workflow MCP server（**读为主 read-mostly**：profile/workflows/explain_trigger 为只读资源；`record_feedback` 是唯一写工具，**append-only + 审计**，写入 03 §5b `RuntimeFeedbackEvent`）——**非阻塞延期项，不影响整体「完成」判定**（据 Codex 复审）。
2. 安全加固：生成型 hook 发布闸（generated→audit→fixture→shadow→canary→active，L5 必备 fixture/超时/失败策略/回滚/disable）；六类威胁缓解（历史注入扫描/成功率过滤/存储隔离/URL 白名单/MCP 校验/skill 审计）；append-only + hash 链审计日志。
3. **端到端集成测试**：在作者真实历史上 `scan→连接器最小脱敏(RawEvent内存→Event)→Episode→深度扫描/索引→extract→consolidate→score→review→strategy→compile→export(marker)→apply→Install Matrix→rollback→eval` 全跑通（脱敏在 Episode 之前，落库即脱敏态）。

**自测/验收（= 整体 Pre-merge DoD，见 §0）**：端到端绿；安全检查通过；产出 ≥10 张卡（≥5 张无重大改写接受）+ CC/Codex 导出可回滚 + OpenClaw/Hermes draft + **replay ≥3/8 指标优于 baseline、shadow 误触发 <20%**；enforceable hook 已过发布闸。（7 天真实下降信号属 Post-apply success，单独度量、非本次阻塞。）

---

## 依赖关系（DAG 摘要）

P0 → P1 → P2 → P3 → P4 → P5 → P6 → P7 → P8 → P9 → P10 → P11 →（P12, P13 并行可）→ P14。
其中 P6/P7 依赖 P5；P8 依赖 P6/P7；P9 依赖 P8；P10 依赖 P2+P8（回放需连接器+导出）；cold-start(P11) 先做 CLAUDE/AGENTS markdown 反向解析（Word 导入属可选增强）。

## 风险与重评点

- **P4 抽取质量**：若本地模型 JSON 不稳，先用规则信号 + host-cli opt-in 验证抽取价值，再回头优化。
- **P8 enforcement 误判**：hook 发布闸（fixture/shadow/disable/rollback）在 **P8 即落地**；P8 只产 advisory/guardrail draft + shadow，**任何 enforceable/active 阻断型 hook 的启用延后到 P14**，且必须先过 P8 的 fixture+shadow。JSON/TOML 写入默认不改全局 approval/sandbox。
- **P12/P13 平台漂移**：OpenClaw/Hermes 版本变化大，connector 版本化 + 宽容解析；dogfood 不进公开 MVP 验收。
- 每 Phase 前按「全局约定」重评：若上游 Phase 暴露设计问题，先修 schema/core 再继续，避免返工。
