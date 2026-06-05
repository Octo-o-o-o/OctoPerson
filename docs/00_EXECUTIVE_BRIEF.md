# OctoPerson · 执行摘要（Executive Brief）

> 2 页决策摘要。详见 [`../OctoPerson.opus.md`](../OctoPerson.opus.md) 与本目录各专题文档。

## 1. 是什么

**OctoPerson = 个人 AI 工作方式编译器**。从用户长期使用 Claude Code / Codex（dogfood 阶段含 OpenClaw）的真实历史中，客观反向提炼「以后 AI 应该如何与这个用户协作」——工作流、质量门禁、工具分工、自动化边界——编译成**可审查、可迁移、可执行、可回滚、带证据**的资产（Workflow Card / Skill / Policy / CLAUDE.md / AGENTS.md / Codex hooks / OpenClaw workspace 文件）。

它**不是**：记忆库 / 聊天记录搜索 / 通用 RAG / AI 性格分析 / 新聊天入口 / agent runtime / 自动改用户配置的黑箱。

## 2. 为什么成立（证据）

- **数据源真实且稀疏待填**（本机实测，脱敏）：Claude Code 1203 session、Codex 870 session/9 个月、OpenClaw 18 agent；而 Codex 全局 `AGENTS.md` 为空、OpenClaw `USER.md` 仅 ~20 行——沉淀空间是真需求。
- **难点不是「总结」而是「编译」**：区分长期偏好 vs 一次性指令、全局 vs 项目作用域、时效与冲突、用证据背书、防错误固化——这正是差异化所在。
- **方法论有据**：AWM / ReUseIt / Zep-Graphiti / VARS 等（本轮 arXiv 抽样核验均真实存在）。
- **商业线索**：SpecStory 等已在做「从历史编译规则」（用户量据其官网、未独立核实），说明方向有市场；窗口在收窄。

## 3. 差异化（公开资料中暂未见被同时做到）

证据溯源 + 跨工具迁移 + 三层控制（建议/流程/门禁）+ 可回滚版本治理 + **输出载体由 AI 按使用形态决定（最小够用）**。直接相邻者（skill-optimizer 挖 skill、SpecStory 生成 Cursor Rules）各做其一，未同时覆盖。

## 4. 关键设计决策

1. **技术栈 Node/TypeScript**（pnpm monorepo），核心 `octoperson-core` DI 库——为复用 Octo 家族（OctoAudit `audit-core`/assistant-pack/exportGate/propose-apply、UPersona 生命周期+证据模型、OctoDesk 模板）。
2. **MVP 双轨**：Public(CC+Codex) 面向外部、范围可控；Private Dogfood(+OpenClaw) 服务作者本人；V1.5 再把 OpenClaw/Hermes 提一等。
3. **本地优先 + 数据最小化**：默认本地模型/纯规则、零网络；只摄取「指令/纠错/模式」，对 tool_result 只取结构化摘要不取原文；Host CLI（`claude -p`/`codex exec`）仅 experimental opt-in。
4. **hooks = best-effort guardrail**（非完整 enforcement）；质量门禁按可验证性分级，只有可机器验证且支持执行前阻断的才导为阻断型 hook。
5. **review-first 落到文件层**：marker/patch 契约（三种写入模式）+ Install Matrix + 一键回滚 + 回放评估（含 baseline/labeling/shadow）。

## 5. 风险与对策

| 风险 | 对策 |
|---|---|
| 竞品抢跑（skill-optimizer/SpecStory） | 用证据+跨工具+可回滚+三层控制差异化，快速出 Public MVP |
| JSONL schema 漂移（官方零承诺） | 连接器版本化 + 宽容解析 + 未知桶 |
| 抽取沦为「聪明的总结」 | 规则信号 + 证据绑定(含反证) + 人工审查 + 回放评估 |
| 隐私事故（历史含真实 PII/secret，已实测） | 数据最小化 + 三件套 secret 扫描 + Privacy Modes + 默认本地 |
| 规则膨胀/误触发 | 生命周期 + 上下文预算 + lint + 冲突优先级 + 版本治理 + 触发解释 |
| hooks 被高估为强约束 | enforcement_strength 分级 + 发布闸 + fail 策略 |

## 6. 下一步（执行顺序）

**先 Octo 家族可复用性审计 + 抽 `octoperson-core` 骨架 → 定 schema → 写 CC/Codex 连接器** → 脱敏 → 抽取 → Review UI + 导出(marker) → 最小回放评估。完整分步见 [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)。**一次做完所有值得实施的部分，不分期上线**；分步仅为开发与提交便利。
