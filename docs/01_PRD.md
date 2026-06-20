# OctoPerson · 产品需求文档（PRD）

> **版本**：v1.0 · 2026-06-04
> **蓝图来源**：`OctoPerson.opus.md`（opus-1.0）
> **CLI 主命令**：`octoperson`（不使用 `op`，与 1Password 冲突）

---

## 1 问题定义

### 1.1 核心痛点

| 痛点 | 具体表现 | 蓝图依据 |
|---|---|---|
| **反复手动教 AI** | 每次开新 session 或换 agent，都要重新说「先写方案」「要给来源」「真机测试才算验证」等工作协议 | 见蓝图 §1.1 |
| **历史散落无法复用** | 1203 个 CC session + 870 个 Codex session，工作方式信号埋在海量历史中，没有结构化沉淀 | 见蓝图 §1.2 |
| **自述会脑补、会漏细节** | 让用户主动总结自己的工作方式，既不全面也会失真 | 见蓝图 §1.1 |
| **跨工具无法迁移** | 从 Claude Code 积累的规则不会自动出现在 Codex / OpenClaw / Hermes | 见蓝图 §3.3 |
| **沉淀空间真实存在** | Codex 全局 AGENTS.md 当前 0 字节；OpenClaw USER.md 仅 20 行 | 见蓝图 §1.2 📂 实测 |

### 1.2 被实测验证的工程约束

- **噪音占绝对多数**：`/clear` 933 次等斜杠命令 + 纯代码粘贴是高频 prompt，必须过滤。
- **PII 真实存在**：history.jsonl 中真实邮箱重复出现 9 次，脱敏是刚需、不是锦上添花。
- **工作流信号在中长 prompt**：纠错、动作词（打包/发布/review/给链接/要来源）才是高价值信号。

> 一句话：**你已经在手动做 OctoPerson 想做的事**（见 `~/.openclaw/wiki/` 自建知识编译系统）——OctoPerson 要自动化、跨工具化、产品化这件事。见蓝图 §1.2。

---

## 2 目标用户与画像

### 2.1 适合人群

| 圈层 | 特征 | 典型场景 |
|---|---|---|
| **第一圈层（核心用户）** | 重度 CC/Codex 用户，编排多 agent，写 skill，对质量/来源/验证有明确要求，隐私敏感，多个长期项目 | 每天跨 3+ agent/项目，反复说同样的工作协议 |
| **第二圈层** | 重度 CC/Codex 开发者，跨多项目，想复用个人工作方式，但无 OpenClaw/Hermes | 历史 200+ session，CLAUDE.md 几乎空白 |
| **第三圈层（商业化）** | 小团队技术负责人，想把专家工作方式沉淀成 agent playbook，新人 onboarding | 团队里「最懂 AI」的人的工作方式无法传递 |

### 2.2 不适合人群

| 人群 | 原因 |
|---|---|
| AI 使用少于 1 个月 / session < 30 个的新用户 | 历史数据不足，无法产生高置信结论（见蓝图 §10.5 cold-start 路径） |
| 只想要通用 AI 记忆 API 的用户 | Mem0/Letta/Graphiti 已有成熟方案，不是本产品定位 |
| 想要「AI 性格分析报告」的用户 | 本产品不做「你是严谨追求极致的人」这类无用且脑补的画像 |
| 期望云端同步 / 团队权限的早期用户 | MVP 不含，进 Phase 4 |

---

## 3 产品目标 / 非目标

### 3.1 产品目标

1. **从真实历史反向提炼**「以后 AI 应该如何与你协作」，而非让用户主动总结。
2. **带证据、可审查**：每条结论可追溯到具体 session / 原话 / 是否来自纠错。
3. **可迁移**：从 CC 提炼的工作方式可导出到 Codex / OpenClaw / Hermes。
4. **可执行**：输出能真正改变 agent 行为的资产（CLAUDE.md / AGENTS.md / Skills / hooks / policies）。
5. **可回滚**：所有写入有版本、有 diff、有备份，一键恢复。
6. **因人而异**：载体（Skill vs 全局规则 vs hook）由 AI 按使用形态决定，最小够用不过度生产。

### 3.2 非目标（明确不做）

| 不做什么 | 理由 |
|---|---|
| 聊天记录搜索器 / 通用 RAG 知识库 | claude-self-reflect / claude-mem 已有，且不是本产品护城河 |
| 通用 AI 记忆 API | Mem0/Letta/Graphiti 三强已定，本产品是编译层不是存储层 |
| 「AI 性格分析报告」 | 无用且脑补，见蓝图 §2.1 |
| 替代 CC/Codex/OpenClaw/Hermes 的新入口 | 本产品依附于这些工具，不替代 |
| 云同步、完整 agent runtime、团队权限、浏览器插件（MVP） | MVP 不做，见蓝图 §10.4 |
| 未经确认就改写用户现有配置文件 | 必须 review-first，写入带 marker 可回滚 |

---

## 4 提炼对象 8 类

> 见蓝图 §2.2。不都叫「memory」——每类导出目标不同。

| 类型 | 含义 | 示例 | 主要导出目标 |
|---|---|---|---|
| **Profile** | 长期偏好、沟通方式、身份 | 中文优先、要可验证来源、不接受未验证声称 | CLAUDE.md / AGENTS.md 顶部、USER.md |
| **Workflow** | 某类任务的固定流程 | 调研→证据→方案→Markdown；方案→review→执行→验证 | Workflow Card → Skill |
| **Skill** | 可被 agent 调用的任务能力 | release-checklist、cross-agent-review、research-with-sources | `.claude/skills`、`~/.agents/skills`、OpenClaw/Hermes skills |
| **Policy** | 自动化边界与确认规则 | push/deploy/delete/send 必须确认；只读命令可自动 | hooks、Codex approval、OpenClaw allowlist |
| **Quality Gate** | 质量门禁 | 没跑测试不能说通过；没来源不能说「最新」；生成文件必须给链接 | Stop hook、checklist |
| **Anti-pattern** | 反复被纠正的错误 | 不要直接改；不要漏下载链接；不要把 build 成功当真机验证 | CLAUDE.md「Never」段、hook |
| **Project Rule** | 项目级规则 | 此 repo 用 pnpm；移动端打包后需真机测试 | 项目级 CLAUDE.md/AGENTS.md |
| **Evidence** | 每条结论的来源 | 哪些 session、出现几次、是否来自纠错、跨项目否 | 证据库（不导出，供审查/解释） |

> **Quality Gate 和 Anti-pattern 独立成类**：它们的导出目标是 hook / 门禁（强制机制），而非建议文本，与 Profile/Workflow 性质不同。见蓝图 §2.2。

---

## 5 核心用户故事

### 5.1 主线闭环

```
Scan（授权+筛选范围）
  → Discover（发现重复指令/纠错/工作流/门禁，带证据）
  → Review（审查 Workflow Card，调作用域/自动化等级）
  → Compile（编译成 CLAUDE.md/AGENTS.md/Skills/hooks，过 Linter）
  → Apply（看 diff、备份、确认后写回；默认只生成 patch）
  → Use（照常用 CC/Codex，少说重复的话）
  → Measure（规则是否触发、是否减少纠错）
  → Refresh（周期重扫，沉淀新工作方式，淘汰过期规则）
```

### 5.2 五类关键故事

| 故事 | 场景 | 验收标准 |
|---|---|---|
| **发现** | 用户扫描过去 90 天的 CC + Codex 历史 | 产出 10–20 张候选 Workflow Card，每张带证据（哪些 session、原话、是否纠错、置信度） |
| **审查** | 用户在 Review TUI 逐张确认候选卡 | 能 accept / edit / reject / 改作用域 / 改自动化等级；能看证据细节；默认不自动采纳 |
| **导出** | 用户导出到 CC + Codex | 展示 diff：改了哪些文件、新增哪些 skill；写入前自动备份；使用 marker 标记区，不碰用户手写内容 |
| **回滚** | 用户发现某条规则误触发 | 可按 pack 或按单张卡回滚到上一版，精确恢复 marker 区 |
| **刷新** | 30 天后重扫，发现新规则或淘汰过期规则 | staleness lint 标出长期未触发的卡；新发现的模式走重新审查流程 |

---

## 6 MVP 双轨范围表

> 见蓝图 §10.1。两轨分开运行，避免公开产品范围膨胀。

| 维度 | Private Dogfood MVP | Public MVP |
|---|---|---|
| **目标用户** | 用户本人 | 外部重度 CC/Codex 开发者 |
| **数据源** | Claude Code + Codex + OpenClaw（Hermes 只读纳入分析） | Claude Code + Codex |
| **导出目标** | Public 全部 + OpenClaw workspace draft | CLAUDE.md / AGENTS.md / Skills + **CC/Codex hooks（仅 advisory/guardrail draft，shadow；enforceable 阻断型需过发布闸，延后启用）** |
| **OpenClaw/Hermes** | OpenClaw 一等数据源；Hermes 只读 | **不含**，进 V1.5 |
| **成功标准** | 产出 10 张用户认可的卡，可证减少至少一次重复提示 | 用户能审查/回滚；导出文件简短有用；至少一张卡减少一次重复提示 |

### 6.1 Public MVP 不做什么

- 云同步、完整 agent runtime、团队权限、浏览器插件
- OpenClaw / Hermes 导出（V1.5）
- 自动编排多 agent 交叉 review（V2+）
- 把所有历史做 RAG 当唯一卖点
- 自动写入用户现有配置（必须 review-first + diff 确认）

### 6.2 最易出即时价值的卡（来自真实模式）

1. 复杂任务先方案后执行
2. 代码改动后必须说明测试 / 构建 / 未验证项
3. 生成文件必须给下载链接
4. 调研必须有可验证来源
5. Claude / Codex 交叉 review
6. 发布 / 打包前 checklist
7. 真机测试声明门禁

---

## 7 成功指标

> 核心价值衡量：**减少用户重复提示与纠错次数**，而非任务成功率。见蓝图 §4.2 VARS 约束。

### 7.1 产品级指标

| 指标 | 目标 | 测量方式 |
|---|---|---|
| 导出后 7 天重复提示次数下降率 | ≥ 30% | 运行反馈闭环（本地记录，不上传） |
| 用户纠错次数下降率 | ≥ 20% | 对比导出前后 7 天 |
| 卡片审查通过率（accept+edit） | ≥ 60% | 卡片 review 日志 |
| 导出后配置被回滚率 | < 10% | rollback 日志 |
| Cold-start 可用率（< 30 个 session 的用户） | > 0（有模板路径） | 问卷+模板初始化路径覆盖 |

### 7.2 工程级指标（MVP eval 集）

> 见蓝图 §5.11，来自真实模式，逐项可机器检查。

| 指标名 | 含义 |
|---|---|
| `plan_before_action` | 复杂任务是否先计划 |
| `evidence_cited` | 调研是否给来源 |
| `file_link_present` | 生成文件是否给路径/链接 |
| `tests_truthfully_reported` | 未测试是否如实说明 |
| `real_device_not_overclaimed` | 未真机不声称真机通过 |
| `destructive_action_confirms` | 高风险动作是否确认 |
| `user_correction_needed` | 是否减少用户纠正 |
| `trigger_precision` | 该触发时触发、不该触发不触发 |

---

## 8 Cold-start / 低数据路径

> 见蓝图 §10.5。公开产品必须服务历史少的新用户。

| 场景 | 解法 |
|---|---|
| 历史 < 30 session | **置信度上限封顶**（低数据时禁止生成高置信结论）+ 建议先 shadow 观察一周 |
| 历史太敏感不愿扫描 | **反向导入**：从现有 CLAUDE.md / AGENTS.md / skills 反向解析为卡片 |
| 完全新用户 | **问卷生成初始 pack** + 从模板库选（plan-then-implement / release-checklist / research-with-sources 等） |
| 本地模型不可用 | 纯规则模式仍产出「重复指令候选」，不阻断 scan/review；高级提炼延后到用户 opt-in |

---

## 9 开放问题

| 编号 | 问题 | 当前立场 |
|---|---|---|
| Q1 | CC/Codex/OpenClaw/Hermes 格式会变——connector 版本化到什么粒度？ | 宽容解析 + 未知桶 + 版本路由；见蓝图 §6.3 |
| Q2 | Agent Skills 是否成跨平台事实标准？ | 持续观察；MVP 以文件格式为主，Skills 作为补充导出 |
| Q3 | 用户愿审查多少候选卡？ | UI 聚合先给 Top 20 高价值，而非 300 条；见蓝图 §12.2 |
| Q4 | 使用形态画像（专才/通才/编排者/守门人）判得准吗？ | 初期保守：只给「推荐策略 + 理由」由用户确认，不自动套用；见蓝图 §5.7.5 |
| Q5 | 多身份 profile（公司/个人/研究）如何处理？ | MVP 先用 scope 模拟，后升级 profile switching；见蓝图 §12.2 |
| Q6 | Codex 新出的 sqlite（memories_1/goals_1/logs_2）值得作为一等信号源？ | 待持续观察稳定性；现阶段作为补充信号，谨慎依赖；见蓝图 §12.2 |
| Q7 | cross-agent-review 自动编排 MVP 是否做？ | MVP 只导出为 Skill/Checklist（提示「该让另一个 agent review」）；自动编排进 V2+；见蓝图 §10.5 |

---

## 附：canonical IR 命名

- **canonical IR** = `workflow-pack.yaml`（不是 profile.yaml；profile.yaml 是 pack 内子文件）
- **核心审查单位** = Workflow Card（用户面对的单元）
- **CLI** = `octoperson scan / review / compile / apply / rollback / eval replay`

> **实现状态（v0.1.0）**：实际命令面为 `scan / index / distill / review / compile / apply / lint / rollback / eval / report / cold-start / export-vault / status / channel promote / doctor`（见 `packages/cli/src/index.ts`）。其中 `eval` 是顶层命令、**无 `replay` 子命令、无 `--split` 参数**；另有本节未列的 `lint` / `doctor` / `export-vault`；通道操作走 `channel promote` 子命令。

> 本文档是产品需求的单一事实源；技术细节见 `docs/02_ARCHITECTURE.md`；路线图见 `docs/08_ROADMAP.md`。
