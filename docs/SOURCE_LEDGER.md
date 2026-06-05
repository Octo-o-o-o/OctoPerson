# OctoPerson · 证据台账与来源索引（Source Ledger）

> 把高价值事实按等级记录，区分 **实测 / 官方核验 / 第三方自述 / 推断**。来自 2026-06 三路联网 + 实机核验。详见蓝图附录 G、§13。
> **单条来源以各自页面当时状态为准**；repo 改名 / 论文撤稿 / 官方文档更新需复核（不做「全部存在」式聚合断言）。

## 1. 等级图例

🟢 官方/实测（高可信）｜🟡 第三方自述（需复核）｜🟠 产品判断/推断｜❓ 未能核实。

## 2. 事实台账（关键项）

| Claim | 等级 | 来源 | 状态 / 影响 |
|---|---|---|---|
| CC transcript `~/.claude/projects/{enc-cwd}/{uuid}.jsonl`，每事件挂 cwd/gitBranch/sessionId | 🟢 官方+实测 | code.claude.com + 本机 | ✅ connector/作用域归因 |
| CC hooks 多组事件（约 29+，PreToolUse 可阻断+改输入、Stop 等）；**guardrail 非完整 enforcement** | 🟢 官方 | docs/hooks | ✅ 早期「31」已更正 |
| CC CLAUDE.md 4 层作用域、@import 4 hops、≤200 行 | 🟢 官方 | docs/memory | ✅ 早期「5 层」改 4 层 |
| CC skills desc+when_to_use ≤1536、skillListingBudgetFraction 0.01 | 🟢 官方 | docs/skills | ✅ |
| 「SKILL.md ≤500 行」 | ❓ | 官方无此数 | ❓ 不作硬约束 |
| CC `SKIP_PROMPT_HISTORY` 禁用全部 transcript（issue #36091 Closed as not planned） | 🟢 官方 | issue/settings | ✅ 视为预期行为 |
| CC `/insights`、auto memory(200 行/25KB)、`claude -p --output-format json`（复用现有鉴权，非「免认证」）| 🟢 官方 | docs | ✅ |
| CC 数据训练：Consumer 可开(含 Claude Code)/商业默认不训 | 🟢 官方 | data-usage | ✅ §6.10 后端权衡 |
| Codex sessions `YYYY/MM/DD/rollout-*.jsonl`、AGENTS.md 32KiB、approval/sandbox、`codex exec` | 🟢 官方+实测 | developers.openai.com + 本机 | ✅ |
| Codex 用户级 skill = `~/.agents/skills/`（非 `~/.codex/skills/`） | 🟢 官方 | docs/skills | ✅ exporter |
| Codex hooks 10 事件、PreToolUse deny/`updatedInput`、仅 command handler；**guardrail，不拦非 shell/WebSearch、可并发** | 🟢 官方 | docs/hooks | ✅ 早期「无 hooks」已更正 |
| OpenClaw：workspace 文件全、daily `YYYY-MM-DD-HHMM.md`、skills **6 级**、mcp **9 工具** | 🟢 官方+实测 | docs.openclaw.ai + 本机 | ✅ 早期 5 级/8 工具/日期已更正 |
| OpenClaw 硬门禁：exec approvals(enforceable,仅 exec) + plugin `before_tool_call`(guardrail,需插件) + 通知型 hooks | 🟢 官方 | docs | ✅ 矩阵=部分 |
| Hermes：MEMORY 2200/USER 1375、frozen snapshot、SOUL slot#1、distribution exclude 清单 | 🟢 官方+实测 | docs + 本机 | ✅ exclude 已补全 |
| Hermes「SOUL.md 不放流程」 | 🟠 社区惯例 | 实践建议 | ⚠️ 非官方约束 |
| Hermes skill `description ≤60 字符` | ❓ | 官方未证实（name ≤64 有据）| ❓ 按「一行尽量短」 |
| Hermes 硬门禁：blocklist(enforceable,不可绕过) + approval + Tirith；**无可编程 PreToolUse hook** | 🟢 官方 | docs/security | ✅ 矩阵=有限 |
| 本机规模：CC 1203 session / Codex 870 / OpenClaw 18 agent；空 AGENTS.md；稀疏 USER.md；邮箱 PII×9；`/clear`×933 | 🟢 实测 | 本机只读(脱敏) | ✅ 支撑数据最小化与筛选 |
| 论文 arXiv ID 与竞品 repo（本轮抽样核验） | 🟢 核验(抽样) | arxiv.org / github.com | ✅ 抽样均可访问、未见编造；aizo/engram/moltis/CLIPR 定位已更正 |
| SpecStory 用户量/企业客户/规则数 | 🟡 第三方自述 | specstory.com | ⚠️ 需复核（措辞「商业化线索」非「证明」）|
| 「OpenClaw/Hermes 进 MVP」 | 🟠 产品判断 | 实测+用户现状 | ⚠️ 已收敛为双轨（Public=CC+Codex）|
| 「技术栈 Node/TS」 | 🟠 产品判断 | 家族复用一致性 | ⚠️ 决策，待原型验证 |

## 3. 一手来源索引

**官方文档**：Claude Code（memory / claude-directory / skills / hooks / settings / commands / data-usage / cli-reference）<https://code.claude.com/docs/>；Codex（cli / features / guides/agents-md / skills / config-reference / agent-approvals-security / **hooks** / noninteractive）<https://developers.openai.com/codex/>；OpenClaw <https://docs.openclaw.ai/>（concepts/agent-workspace · tools/skills · cli/mcp · plugins/memory-wiki · automation/hooks · tools/exec-approvals · gateway/security）；Hermes <https://hermes-agent.nousresearch.com/docs/>（memory · personality · profiles · profile-distributions · security · skills）；Agent Skills <https://agentskills.io/specification>；MCP <https://modelcontextprotocol.io/>。

**竞品/相邻**：skill-optimizer、SpecStory、skill-distillery、agent-skill-creator、skillkit、claude-memory-compiler、observational-memory、claude-self-reflect、claude-mem、claude-code-log、codex-trace、claude-tap、ccusage、Letta(Context Repositories)、Mem0/OpenMemory、LangMem、Graphiti、MemoryOS、aizo、engram-agent、agent-knowledge、agentic-stack、moltis、selfcore、Pieces。（URL 见蓝图 §13.2）

**论文**：AWM 2409.07429 · ReUseIt 2510.14308 · ALLOY 2510.10049 · ScribeAgent 2411.15004 · ECLAIR 2405.03710 · Trace2Skill 2603.25158 · PersonaMem 2504.14225 · LoCoMo 2402.17753 · User Preference Modeling 2603.20939 · MemGPT 2310.08560 · Mem0 2504.19413 · Zep/Graphiti 2501.13956 · MemoryOS 2506.06326 · AMemGym 2603.01966 · MCP Threat 2603.22489 · Zombie Agents 2602.15654 · A-MEM 2502.12110 · From Logs to Agents 2603.07609 · SkCC 2605.03353 · Agent Skills 综述 2602.12430。（"Don't Ask LLM to Track Freshness" 2606.01435；CLIPR 旧标注的 2605.12682 实为「Learning Transferable Latent User Preferences…」，已更正）

**安全工具**：gitleaks · trufflehog · detect-secrets · skill-audit；Unit 42 AI Memory Poisoning；OWASP LLM01。

**Octo 家族（本机一手）**：OctoAudit、UPersona、OctoDesk（详见 07_OCTO_REUSE.md）。
