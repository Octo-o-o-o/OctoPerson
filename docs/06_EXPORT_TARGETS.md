# 06 导出目标（Export Targets）

> **适用版本**：OctoPerson · opus-1.0  
> **技术栈**：Node/TypeScript  
> **canonical IR**：`workflow-pack.yaml`  
> **CLI**：`octoperson`  
> **MVP 双轨**：Public（CC + Codex） / Private + OpenClaw / V1.5 + Hermes  
> **核验日期**：2026-06（见蓝图附录 G Evidence Ledger）

---

## 1. 导出总则

### 1.1 架构第一原则：先转统一 IR，再适配各平台

（见蓝图 §6.1）

所有导出流程均以 `workflow-pack.yaml` 作为 canonical IR（中间表示）。**绝不把数据模型写死成某平台格式**（如 `claude_memory` / `codex_agents_md`），而是 `event / workflow_card / skill / policy / evidence`，由各平台 exporter 转换：

```
workflow-pack.yaml (canonical IR)
  ├── exporters/claude       → CLAUDE.md / .claude/rules / skills / hooks / settings
  ├── exporters/codex        → AGENTS.md / ~/.agents/skills / hooks / config
  ├── exporters/openclaw-official  → workspace patch (MEMORY/USER/skills)
  ├── exporters/openclaw-custom-wiki → wiki ingest via wiki-ingest.sh CLI
  └── exporters/hermes       → USER.md / MEMORY.md / SOUL 建议 / skills / distribution pack
```

这是「跨工具迁移」护城河的工程前提（见蓝图 §6.1）。

### 1.2 架构第二原则：先存原文证据，再异步派生

（见蓝图 §6.1 / §14.8 / OctoDesk QuickCapture 范式）

1. **解析后立即将脱敏原始证据落库**（append-only，带 `content_hash` SHA-256 幂等去重，不可变）。
2. **LLM 派生结果单独存储**，标 `generatedByAI / model / promptVersion / inputHash`。
3. 派生失败或重做，**不污染原始证据**。
4. 原始 transcript 保留原位，证据库只存 session id / event id / 脱敏摘录 / 时间 / 路径 hash / 敏感级别。

### 1.3 Marker 写入契约（review-first / rollback 落到文件层）

（见蓝图 §8.6）

所有写回均用标记区，**绝不碰用户手写内容**：

```md
<!-- OCTOPERSON:BEGIN workflow-compiler pack=pack_2026_06_04 -->
…（本工具生成的内容）…
<!-- OCTOPERSON:END -->
```

| 情况 | 行为 |
|---|---|
| marker 不存在 | 只生成 patch，不直接插入；等用户确认插入位置 |
| marker 存在且未被手改 | 替换 marker 内区域，保留外部用户内容 |
| marker 存在但被用户手改 | 进入 conflict，提示合并，**不覆盖** |
| 每次 apply | 写 export manifest（写了哪些文件、marker 段、对应 pack 版本） |
| rollback | 按 manifest 精确恢复，只动 marker 段，不碰其它 |

**三种写入模式**：

| 模式 | 适用场景 |
|---|---|
| `replace_marker_region` | CLAUDE.md / AGENTS.md：marker 内替换 |
| `append_versioned_block` | OpenClaw daily MEMORY / USER：带日期/版本的追加段 |
| `external_pack_only` | Hermes distribution：只产 pack 不写回（不注入 marker） |

> ⚠️ Hermes `USER.md`/`MEMORY.md` 字符预算敏感，**默认只生成 patch，不自动 append**。

**结构化文件（JSON/TOML）专用 patch 契约**（hooks.json/settings.json/config.toml，marker 注释不适用，见蓝图 §8.6）：只写 `octoperson` managed key、schema validate、三路 diff、备份+manifest 精确 key 路径、disable switch、**默认不改全局 `approval_policy`/`sandbox_mode`**。

### 1.3a Capability Degradation Manifest（每次导出产出，据 Codex 复审）

不同 agent 对 hooks/skills/rules/memory 支持差异大。每次导出生成一份降级清单，**可审计、能解释「为什么某条偏好没出现在目标文件里」**：

```yaml
target: codex
supported: [instruction, skill, hook_guardrail]
degraded:
  - { item: device_test_gate, from: enforceable, to: manual_attestation, reason: "目标不支持环境验证" }
lost_semantics:
  - { item: prompt_handler, reason: "Codex 仅 command handler 生效" }
```

### 1.4 先 diff / 备份 / patch，再写入

每次 apply 前：

1. 展示**文本 diff + 行为 diff**（新增了哪些触发条件、自动化等级是否提高、作用域是否扩大、是否从「建议」变成「门禁」、是否影响更多 agent、是否引入新权限）（见蓝图 §8.3）。
2. **自动备份**目标文件（覆盖前存快照）。
3. 默认模式 `--patch`（只生成 patch 文件），需 `--apply` 才实际写入。
4. 一键回滚到上一版（按 pack / 按卡 / 按工具）。

---

## 2. 能力矩阵（含 `enforcement_strength`）

（见蓝图 §6.7，全部据 2026-06 核验）

> **说明**：`enforcement_strength` 取值：`advisory`（仅提示）/ `guardrail`（尽力拦但有缝）/ `enforceable`（真正不可绕过）。

| 目标平台 | Hooks 能力 | Approval / 其它门禁 | `enforcement_strength` | 备注 |
|---|---|---|---|---|
| **Claude Code** | 多组事件（PreToolUse 可阻断+改输入；Stop 等，**约 29+**，2026-06 核验；早期「31」为误） | — | **guardrail**（不拦所有路径、hook 可并发） | 优先 hook；见蓝图 §6.3 |
| **Codex** | **10 个**事件（`SessionStart / SubagentStart / UserPromptSubmit / PreToolUse / PermissionRequest / PostToolUse / PreCompact / PostCompact / SubagentStop / Stop`）；PreToolUse 可 `deny` / `updatedInput` 改写；**仅 command handler 生效** | approval policy（untrusted / on-request / never）+ sandbox（read-only / workspace-write / danger-full-access）| **guardrail**（不拦非 shell / 非 MCP 工具如 WebSearch；多 hook 可并发） | hook + approval 兜底；见蓝图 §6.3 |
| **OpenClaw** | **exec approvals**（开箱即用，仅作用于 exec 工具，deny/allowlist/full + ask 超时 fail-closed）+ **Plugin SDK `before_tool_call`**（typed hook，可真正阻断任意工具调用，需写插件）+ 内部通知型 lifecycle hooks（command:new / session:compact 等，不阻断） | allowlist / tool policy | exec approvals = **enforceable（仅 exec）** / plugin `before_tool_call` = **guardrail** | **skills 6 级**优先级：workspace > 项目 `.agents/skills` > `~/.agents/skills` > `~/.openclaw/skills` > 内置 > 额外目录&插件；daily memory 格式 `YYYY-MM-DD-HHMM.md`（同日可多个）；MCP **9 个**工具 |
| **Hermes** | **blocklist**（硬编码 `rm -rf / / fork bomb / curl｜bash` 等，**YOLO/off 均拦，不可绕过**）+ approval（manual/smart/off，超时 fail-closed）+ Tirith 内容级扫描；**无可编程 PreToolUse hook**（plugin 仅 `transform_llm_output`） | config / toolsets | blocklist = **enforceable（仅黑名单）** / 其余 = **advisory** | MEMORY.md **~2200 字符**上限；USER.md **~1375 字符**上限；**frozen snapshot**（写入对当前 session 无效，下个 session 生效）；distribution **exclude 清单**（见下文 §4.4） |

### 2.1 质量门禁的四类执行语义

（见蓝图 §6.7，不统称 hard gate）

| 语义类型 | 含义 | 实现机制 |
|---|---|---|
| `pre_action_block` | 执行**前**阻断 | PreToolUse deny（CC/Codex）/ OpenClaw exec approvals / Hermes blocklist —— **唯一真正 enforceable 的子集** |
| `post_action_feedback` | 执行**后**反馈 | PostToolUse hook |
| `final_response_continue` | Stop hook = 让 agent **再跑一轮补做**，非「拒绝最终输出」 | CC / Codex Stop hook |
| `manual_review_required` | 只能要求人工确认 | checklist / approval 交互（如真机测试） |

### 2.2 Quality Gate 可验证性分类

（见蓝图 §6.7）

| 类型 | 说明 | 是否可导出为阻断型 hook |
|---|---|---|
| `tool_checkable` | 如是否跑了测试（可 hook 检测 exit_code） | ✅ 可导出 |
| `text_checkable` | 如是否列来源（可弱检查/提示） | ⚠️ 可作提示 hook，不适合阻断 |
| `environment_checkable` | 如真机测试（需环境证据） | ⚠️ 需人工确认，不适合自动阻断 |
| `manual_attestation` | 必须人工确认 | ❌ 不导出为阻断 hook |
| `not_machine_verifiable` | 无法机器判断 | ❌ 不导出为阻断 hook |

---

## 3. 降级策略

（见蓝图 §6.7）

**核心原则**：只有「可机器验证（`tool_checkable`）且目标支持 `pre_action_block`」的门禁，才导出为阻断型 hook；其余一律导出为提示 / 声明 / 人工确认，并标注 `advisory`。

```
能 hook 就 hook
  → 不能 hook（无 pre_action_block 支持）→ approval / allowlist
    → 不能 approval → AGENTS.md / Skill 明确提醒
      → 任何情况 → 标注 enforcement_strength=advisory，提示用户
```

**降级决策树**：

```
[候选规则]
  │
  ├─ tool_checkable + 目标支持 pre_action_block？
  │     YES → 导出为阻断型 hook（PreToolUse / exec approvals）
  │     NO  →
  │         ├─ 目标支持 approval？
  │         │     YES → 导出为 approval 规则
  │         │     NO  →
  │         │         ├─ text_checkable → 导出为提示 hook（advisory）
  │         │         └─ 其它 → 写入 AGENTS.md / SKILL.md 说明段（advisory 文本）
  │
  └─ 生成型 hook 必经发布闸：
       generated → static audit → fixture test → dry-run/shadow → user trust → canary → active
       （任一 L5/阻断型 hook 必须有：测试 fixture、超时、fail-open/closed 明确、回滚脚本、一键 disable 开关）
```

**Hermes 特殊处理**：无可编程 PreToolUse hook，硬门禁只能靠 blocklist（不可配置）+ approval + 提醒文本。OctoPerson 对 Hermes 的「门禁」只能导出为 USER.md / MEMORY.md 提醒段 + skill 中 Hard rules 段。

---

## 4. 每平台 Exporter 规格

### 4.1 Claude Code Exporter

（见蓝图 §6.3 / §14.10）

**写回目标（均先备份，marker 契约见 §1.3）**：

| 文件 / 路径 | 内容 | 注意 |
|---|---|---|
| `CLAUDE.md`（项目级 / 全局 `~/.claude/CLAUDE.md`） | Profile 摘要 + Working agreements + 行为规范段（「Never」/ 「Always」） | 建议 ≤200 行；冻结区域保留；更新日志带日期前缀 |
| `.claude/rules/` | 项目级规则文件（按类型分文件） | 与 CLAUDE.md `@import` 配合 |
| `~/.claude/skills/<name>/SKILL.md` | 用户级技能（`description + when_to_use ≤1536 字符`） | 触发描述含场景关键词；有可执行步骤；有真实输出模板 |
| `.claude/hooks/`（或 `~/.claude/hooks/`）| Stop hook / PreToolUse hook（JSON 配置） | 阻断型 hook 必须经发布闸 |
| `~/.claude/settings.json` | hook 注册 / 能力开关 | 写前备份 |

**CLAUDE.md 结构参考**（以 OctoDesk 为范本，见蓝图 §14.10）：

```md
<!-- OCTOPERSON:BEGIN workflow-compiler pack=pack_YYYY_MM_DD -->
## Working Agreements（OctoPerson 生成）

### Profile
- 中文优先；要求可验证来源；不接受未验证声称

### 关键工作流
- 复杂任务先方案后执行（→ 见 skill: plan-then-implement）
- 生成文件必须给下载链接

### Never
- 不要直接改，先读后分析
- 未跑测试不能声称「测试通过」

### Always
- 调研必须有来源
- 真机测试未完成必须明确标注「未验证」
<!-- OCTOPERSON:END -->
```

**写回约束**：无官方写回 API；**不改 transcript**（注入 JSONL 有破坏 session 风险）；写回只动 CLAUDE.md / skills / hooks / settings。

### 4.2 Codex Exporter

（见蓝图 §6.3 / §14.10）

**写回目标**：

| 文件 / 路径 | 内容 | 注意 |
|---|---|---|
| `~/.codex/AGENTS.md`（全局）/ 项目级 `AGENTS.md` | CLAUDE 的 bullet 速查版；边界引用不重复；语气更强、适合机器读 | **预算 `project_doc_max_bytes` 默认 32 KiB** |
| `~/.agents/skills/<name>/SKILL.md` | 用户级技能（**路径为 `~/.agents/skills/`，非 `~/.codex/skills/`**，2026-06 核验） | 同 CC skill 模板 |
| `~/.codex/hooks.json` / `config.toml [hooks]` 表 | 10 个 hook 事件配置；PreToolUse deny / updatedInput | **仅 command handler 生效**；Stop hook 语义是「再跑一轮」不是「拒绝输出」；**需用户 `/hooks` 信任后才生效（非 managed hooks 需 review/trust，据 Codex 复审）** |

> ⚠️ **Hook trust 生命周期（据 Codex 复审）**：Install Matrix 为 hook 增加 trust 状态 `pending_trust → trusted_shadow → active`；**未检测到 trusted（用户未走 `/hooks` 信任）前，shadow 根本不会运行，不得计入 shadow/eval**；导出报告明确提示用户执行信任步骤。来源：<https://developers.openai.com/codex/hooks>。
| `~/.codex/config.toml` | approval_policy / sandbox_mode 调整 | 写前备份 |

**AGENTS.md 结构参考**（以 OctoDesk AGENTS.md 95 行为范本）：

```md
<!-- OCTOPERSON:BEGIN workflow-compiler pack=pack_YYYY_MM_DD -->
# Working Agreements

- 复杂任务：先方案后执行，方案经用户确认后方可实施
- 生成文件：必须给下载路径/链接
- 调研：必须列出可验证来源
- 破坏性操作（push/deploy/delete）：执行前必须确认

# Skills（按需加载）
- plan-then-implement：复杂代码/重构/发布任务
- release-checklist：打包/合并分支/发布前
<!-- OCTOPERSON:END -->
```

**Codex hooks 注意**：

- `Stop` hook 不是「拒绝输出」，是让 Codex **再跑一轮**补做检查（适合做「检查是否包含测试结果/下载链接」类质量门禁）。
- `PreToolUse` 可 deny 或 `updatedInput` 改写命令——适合拦截破坏性 shell 命令。
- `PermissionRequest` 可自动批/拒——适合 approval 规则。

### 4.3 OpenClaw Exporter（官方 workspace vs 自建 wiki，分开处理）

（见蓝图 §6.3，**两个 exporter 分开**）

#### 4.3.1 官方 workspace exporter

**写回目标**：

| 文件 / 路径 | 内容 | 注意 |
|---|---|---|
| `workspace-<name>/MEMORY.md` | 追加带日期前缀的条目（`append_versioned_block` 模式） | 不覆盖原有内容 |
| `workspace-<name>/memory/YYYY-MM-DD-HHMM.md` | daily memory（**带时间戳，同日可多个**，2026-06 核验格式） | 新建追加 |
| `workspace-<name>/USER.md` | 用户画像补全（稀疏时填充，约 20 行基线极低） | 追加方式，保留原有 |
| `workspace-<name>/skills/<name>/SKILL.md` | 技能文件（触发热重载）| **skill frontmatter `metadata` 必须单行 JSON** |

**硬门禁写回（据 Codex 复审收紧：无稳定写回格式时只导 advisory/template）**：OctoPerson **不自动写 OpenClaw exec-approvals 配置**（exec approvals 是用户在 `openclaw.json` 自管的 enforceable 机制，OctoPerson 仅在 AGENTS.md/导出说明里**建议**对应规则）；Plugin `before_tool_call` 需用户自行写插件，OctoPerson 只导出插件**模板**（non-blocking 示例代码）。若未来要直接写 approval 配置，须先补 OpenClaw approval 配置 schema + dry-run + 回滚 + disable，再启用。

**技能 6 级优先级**（exporter 写入路径按用途选择）：

```
workspace > 项目 .agents/skills > ~/.agents/skills > ~/.openclaw/skills > 内置 > 额外目录&插件
```

OctoPerson 默认写入 `workspace-<name>/skills/`（workspace 级，最高优先级，仅对该 agent 生效）；跨 workspace 通用技能写 `~/.openclaw/skills/`。

#### 4.3.2 自建 wiki exporter（`~/.openclaw/wiki/`）

（见蓝图 §6.3，官方 memory-wiki 插件 `.openclaw-wiki/` 与用户自建 `~/.openclaw/wiki/` 是两套）

**写回方式**：**必须经 `wiki-ingest.sh` CLI**（否则 `_index.json` 不同步）。

```bash
# OctoPerson 自建 wiki exporter 实现方式
wiki-ingest.sh --type decisions --file <generated-decision.md>
wiki-ingest.sh --type lessons --file <generated-lesson.md>
```

**写回目标**（自建 wiki 结构）：

| 目录 | 内容 | frontmatter 字段 |
|---|---|---|
| `~/.openclaw/wiki/concepts/` | 工作方式概念 | confidence / sources / status（draft/active） |
| `~/.openclaw/wiki/decisions/` | 工作决策 / policy | confidence / sources / contradictions |
| `~/.openclaw/wiki/lessons/` | 从历史学到的规律 | confidence / sources / status |
| `~/.openclaw/wiki/projects/` | 项目级规范 | confidence / sources / status |

### 4.4 Hermes Exporter

（见蓝图 §6.3）

**写回目标**：

| 文件 / 路径 | 内容 | 注意 |
|---|---|---|
| `profiles/<name>/memories/USER.md` | 用户画像（稳定偏好、沟通方式）| **≤1375 字符**硬上限；写前查当前长度；**frozen snapshot**，下个 session 生效 |
| `profiles/<name>/memories/MEMORY.md` | 工作流要点、门禁提醒 | **≤2200 字符**硬上限；frozen snapshot；**不要把 SOUL/AGENTS 内容写进 MEMORY**（官方禁止） |
| `SOUL.md` | 人格定义（建议只放人格，不放流程——**社区惯例非官方约束**） | 下个 session 生效 |
| `skills/<category>/<name>/SKILL.md` | 技能文件 | `description` 尽量短（name ≤64 字符有据） |
| **Distribution pack**（`distribution.yaml` 打包） | SOUL.md + config.yaml + skills/ + cron/ + mcp.json | **必须 exclude**：`auth.json / .env / memories/ / sessions/ / state.db* / logs/ / workspace/ / plans/ / home/*_cache / local/`（2026-06 核验补全） |

**字符预算处理流程**：

```
1. 读取当前 USER.md / MEMORY.md 字符数
2. 计算剩余预算
3. 按重要性排序候选内容
4. 在预算内装箱（Context Budget Compiler §5.8）
5. 生成 patch（默认不自动 append）
6. 用户确认后才写入
```

**frozen snapshot 处理**：OctoPerson 在导出报告中明确标注「以下内容将在**下一个 Hermes session**生效」，不误导用户认为即时生效。

**Distribution exclude 清单实现**：OctoPerson 的 Hermes exporter 直接借鉴 Profile Distribution 的 include/exclude 契约，作为「可迁移 pack 不含隐私」的工程标准。

---

## 5. 编译策略选择器 + 载体决策表

（见蓝图 §5.7 / §5.8）

### 5.1 使用形态画像（Usage Shape Profile）

先分析，再决定输出载体。维度：

| 维度 | 说明 |
|---|---|
| 内容量 / 去重后模式数 | 多→需 skill 库；少→简短全局规则 |
| 场景多样性 vs 集中度 | 集中→CLAUDE.md 几行；分散→Skill 库 |
| 跨项目 vs 单项目 | 跨项目→全局；单项目→项目级 |
| 偏好稳定 vs 演化 | 稳定→全局常驻；演化→Collection 追加 |
| 工具分散度 | 多工具→跨工具 pack + policies |
| 确定性需求 | 软偏好→文本建议；硬门禁→hook / policy |
| 常驻上下文预算压力 | 压力大→长流程走 Skill，不常驻 |

### 5.2 用户原型 → 默认策略

（见蓝图 §5.7.2，建议而非标签，可混合，需用户确认）

| 原型 | 特征 | 默认输出策略 |
|---|---|---|
| **专才 Specialist** | 场景集中、基本就干一件事 | 极简全局 CLAUDE.md / AGENTS.md + 少量规则，几乎不做 skill |
| **通才 Generalist** | 场景分散、多项目多任务 | Skill 库 + 薄索引 CLAUDE.md + 项目级规则 |
| **编排者 Orchestrator** | 多 agent / 多工具（📂 用户属此型） | 跨工具 pack + policies + 触发路由 + skill 库 |
| **守门人 Gatekeeper** | 质量强迫、反复纠错 | 偏重 hooks / 质量门禁 + 短规则 |

### 5.3 载体决策表（pattern → carrier）

（见蓝图 §5.7.3 / §5.4 三层控制）

| 信号 | 推荐主载体 | 层 |
|---|---|---|
| 跨项目、稳定、短的偏好 | 全局 CLAUDE.md / AGENTS.md / USER.md（短） | 第一层 Profile |
| 高频、多步、场景多样的流程 | Skill（CLAUDE.md 只留一行索引） | 第二层 Workflow/Skill |
| 反复纠错的硬性要求（tool_checkable） | hook / policy / 质量门禁 | 第三层 Policy/Hook |
| 反复纠错但不可机器验证 | CLAUDE.md「Never」段 + Skill「Hard rules」段 | 第三层（advisory） |
| 只在某 repo 出现 | 项目级 CLAUDE.md / AGENTS.md | 项目作用域 |
| 低频 / 参考性知识 | references / memory-wiki / 证据库（不常驻） | 可检索层 |
| 一次性 / 临时 | 不导出，或临时 scope | — |
| 同时命中多条 | 主载体 + 交叉引用（CLAUDE.md 一行索引 → skill → stop hook 兜底） | 组合 |

**最小够用原则**：能用三行全局规则解决，就不做 skill；可以不导出的临时项，就不导出。防止「过度生产」（见蓝图 §5.7）。

### 5.4 上下文预算编译器

（见蓝图 §5.8）

| 内容 | 载体 | 预算依据（2026-06 核验） |
|---|---|---|
| 短规则 / 偏好 | CLAUDE.md（全局/项目） | 建议 ≤200 行 |
| Codex 全局指令 | AGENTS.md | ≤32 KiB（`project_doc_max_bytes`） |
| Hermes 用户画像 | USER.md | ~1375 字符上限 |
| Hermes 工作流要点 | MEMORY.md | ~2200 字符上限 |
| 长流程（多步工作流） | Skills（progressive disclosure） | CC desc+when_to_use ≤1536 字符；技能列表预算约 2% 上下文 |
| 强制门禁 | hooks / approval / policy | — |
| 低频知识 | references / memory-wiki | 不常驻 |
| 项目命令 | 项目级 CLAUDE.md / AGENTS.md | — |

**两步编译**：先路由（哪类载体），再装箱（载体内如何排布控长）。

---

## 6. 真实模板

（见蓝图 §14.10，以 OctoDesk 为范本）

### 6.1 CLAUDE.md 模板

```md
# [Project Name] · CLAUDE.md
> 更新：YYYY-MM-DD（octoperson pack=pack_YYYY_MM_DD）

<!-- OCTOPERSON:BEGIN workflow-compiler pack=pack_YYYY_MM_DD -->

## Profile（OctoPerson 生成）
- 语言：中文优先
- 来源要求：调研/声明必须有可验证来源
- 输出要求：生成文件必须给下载路径/链接

## 关键工作流（OctoPerson 生成）
- 复杂任务（多文件修改/重构/发布）：先输出方案 → 实施计划 → 确认 → 执行 → 总结
  （完整流程见 skill: plan-then-implement）
- 调研任务：带来源的 Markdown 报告（见 skill: research-with-sources）

## Never（OctoPerson 生成）
- 不要不读就直接改
- 未跑测试不能声称「测试通过」
- 未真机测试不能声称「真机验证通过」
- 未生成下载链接不能说「文件已生成」

## Always（OctoPerson 生成）
- 调研必须列来源
- 复杂改动先说明影响范围和测试情况
- 高风险操作（push/deploy/删除）前明确确认

<!-- OCTOPERSON:END -->

---
<!-- 以下为用户手写内容，OctoPerson 不修改 -->
```

### 6.2 AGENTS.md 模板

```md
# [Project Name] · AGENTS.md
> 同 CLAUDE.md 规则，精简为机器可读版本。完整版见 CLAUDE.md。

<!-- OCTOPERSON:BEGIN workflow-compiler pack=pack_YYYY_MM_DD -->

# Working Agreements
- 复杂任务先方案后执行，确认后方可实施
- 生成文件给下载路径/链接
- 调研必须列来源（格式：[来源名](URL)）
- 破坏性操作（push/deploy/delete/send）执行前必须确认

# Available Skills
- plan-then-implement：复杂代码/架构/重构/发布
- release-checklist：打包/合并分支/发布前检查
- research-with-sources：调研报告
- cross-agent-review：交叉 review 流程

<!-- OCTOPERSON:END -->
```

### 6.3 SKILL.md 模板（两式）

**设计系 SKILL.md**（`user-invocable: true`，用户显式调用）：

```md
---
name: plan-then-implement
description: 复杂任务先输出方案和实施计划，确认后执行
user-invocable: true
metadata: {"version":"1.0","source":"octoperson","pack":"pack_YYYY_MM_DD"}
---

# plan-then-implement

适用场景：多文件代码修改、架构调整、重构、打包发布、合并主分支前。

## References
- [OctoDesk release-checklist](../release-checklist/SKILL.md)（发布场景联动）

## Hard rules — do not violate
- 未读取相关文件/上下文/diff 前，不输出方案
- 用户未确认方案，不开始执行
- 执行完成后，必须说明：改动文件、测试/构建结果、失败命令、未验证项

## Instructions

1. **Read**：读取相关文件、diff、CLAUDE.md 项目规则
2. **Plan**：输出方案（含风险、影响范围、依赖）
3. **Implementation plan**：输出逐步实施计划（含验证方式）
4. **Confirm**：等待用户确认
5. **Execute**：按计划执行
6. **Summary**：总结改动文件、测试结果、未验证项

## When NOT to use
- 简单翻译、一句话文案修改、用户明确说「直接改」
```

**内置（Built-in）SKILL.md**（agent 自动识别调用）：

```md
---
name: research-with-sources
description: 调研任务生成带可验证来源的 Markdown 报告
metadata: {"version":"1.0","source":"octoperson","pack":"pack_YYYY_MM_DD"}
---

# research-with-sources

## Instructions

1. 搜索/查询相关资料（联网或本地文档）
2. 对每项关键事实，记录来源 URL / 文档名 / 章节
3. 输出 Markdown 报告，格式：
   - 结论先行（Executive Summary）
   - 分项说明（附来源引用）
   - 未能核实的内容明确标注「未核实」或「据 X 自述」
4. 最终报告末附完整来源列表

## Examples

输出格式模板：
```

> **[结论摘要]**
>
> **背景**：…（来源：[Name](URL)）
>
> **详细说明**：…（来源：[Name](URL)）
>
> **未核实**：…（据 X 官网自述，未独立核实）
>
> ---
> **来源**：
> 1. [Name](URL)
> 2. [Name](URL)

```

```

---

## 7. 多 Agent 交叉 review 的导出边界

（见蓝图 §10.5）

**MVP 策略**：cross-agent-review 是用户高频工作流，但 **Public MVP 不真的编排 Claude/Codex 互调**。

| 版本 | 导出方式 | 说明 |
|---|---|---|
| **Public MVP** | 只导出为 Skill / Checklist | 提示「该让另一个 agent review」，由用户手动触发 |
| **Private Dogfood** | 可手动触发多 agent | 用户自行操作 OpenClaw 流水线 |
| **V2+** | 自动编排（未来） | 真正的多 agent 自动互调 |

**cross-agent-review SKILL.md 示例**（MVP 导出形态）：

```md
---
name: cross-agent-review
description: 重要改动完成后，在另一个 agent 中进行交叉 review
user-invocable: true
metadata: {"version":"1.0","source":"octoperson"}
---

# cross-agent-review

## Instructions

1. 当前 agent（Claude Code 或 Codex）完成初步实现后
2. 将以下内容传递给另一个 agent（Codex 或 Claude Code）：
   - 改动文件的 diff
   - 任务目标
   - 已做的验证
3. 请另一 agent 检查：潜在 bug、遗漏场景、安全风险、更好的实现方式
4. 汇总两方意见后，决定是否需要修改

## When to use
- 重要功能实现后
- 多方案比较时
- 用户明确说「让 Codex/Claude 再 review 一遍」
```

---

*本文档据蓝图 §6.3 / §6.7 / §5.4–5.8 / §13–14 / 附录 B/C 起草，2026-06 核验。*
