# 04 安全与隐私威胁模型

> **适用版本**：OctoPerson opus-1.0+
> **规范来源**：见蓝图 §9.1–9.6、§6.4–6.5、§6.7、§6.10
> **核心立场**：本地优先；evidence-first；hooks = best-effort guardrail；敏感数据强制留本机。

---

## 1. 数据最小化（核心原则）

### 1.1 行为挖掘器 vs 内容挖掘器

OctoPerson 是**行为挖掘器**，不是内容挖掘器。

| 维度 | 信号所在（摄取） | Secret 所在（结构性丢弃） |
|------|-----------------|--------------------------|
| 你怎么**指挥** AI | 用户指令、纠错、重复要求、approval 拒绝 | AI 处理的代码/文件内容 |
| 你的**工作流模式** | 重复工具调用序列、反复的 shell 命令 | 命令 stdout / stderr 原文 |
| 你的**质量门禁** | plan/summary 文本、结构化摘要 | tool_result 完整输出 |
| 你的**偏好证据** | compact summary、最终交付类型信号 | `.env`、credentials、粘贴代码 |

从前者抽取、结构性丢弃后者——绝大多数隐私在**架构层**就被绕开，Secret 扫描只是兜底，不是主防线。（见蓝图 §9.5）

### 1.2 最大杠杆点：tool_result 结构化摘要

对 `tool_result` / 命令 stdout / 文件内容 / `pastedContents`，**默认不摄取原文**，只摄取结构化摘要：

```yaml
tool_result_summary:
  command: npm test
  exit_code: 1
  output_class: test_failure | build_ok | lint_error | diff_present | file_created | ...
  files_created: [...]
  evidence_usable_for_gate: true
  redacted_excerpt: optional   # 仅在脱敏后且对门禁有用时保留
```

这样既规避 Secret 高发区，又保留 eval / 质量门禁所需信号（是否跑了测试、build 是否失败、git diff / 文件是否生成、exit code / error class）。

### 1.3 十层纵深防御（见蓝图 §9.5）

按「越早越好」排序，前层失效后层兜底：

| 层级 | 机制 | 说明 |
|------|------|------|
| **L1 源头排除** | 默认不读敏感路径 | `.env`、`credentials/`、`*.pem`、`id_rsa`、`secrets.json`、`~/.codex/auth.json`、`~/.claude/.credentials.json` |
| **L2 按角色/类型最小化摄取（最大杠杆）** | 只摄取指令/纠错/元数据 | 默认摄取 `user_message` + plan/summary 文本 + tool_call 元数据；tool_result 只取结构化摘要 |
| **L3 摄取即脱敏** | Secret 扫描器三件套 + 自定义 regex | 命中 → 替换为 `<REDACTED:openai_key>` 等占位符；原文永不进索引/证据库 |
| **L4 熵 + 结构过滤** | 捕捉未知格式 Secret | 高熵 token、`KEY=value` 行、base64 / 长 hex 块默认隔离 |
| **L5 证据最小化** | 只存指针 + 脱敏摘录 | session id / event id / 脱敏摘录 / 时间 / 路径 hash；绝不复制全文 |
| **L6 敏感分级 + no_export 档** | 标 sensitivity: secret | privacy_class: no_export → 不送云/CLI、不进导出，仅本地纯规则处理或直接排除 |
| **L7 本地推理兜底** | 敏感材料强制本地模型 | 见 §6.10；secret 级 Episode 绝不经 CLI/云 |
| **L8 送云前人工确认** | 显式展示将发送的脱敏内容 | 「将发送 N 条片段给 <model>，已脱敏如下」；不确认默认拒发 |
| **L9 导出端二次扫描** | 防漏网/模型回显 | 生成的卡片/导出文件再扫一遍 Secret 才允许写入；复用 OctoAudit exportGate |
| **L10 可度量 + 全离线** | 持续监控 + 零网络选项 | 跟踪 redaction recall / false-negative；`--airgap` 零网络 |

---

## 2. Privacy Modes（证据/外发分级）

见蓝图 §9.6。四档逐级更保守，敏感项目可整体提升至更保守档：

| 模式 | 证据存储方式 | 适用场景 |
|------|-------------|---------|
| `hash_only` | 证据只存 SHA-256 hash 指针，不存任何摘录 | 极高敏感项目；完全不想留痕 |
| `redacted_snippet`（**默认**）| 脱敏短摘录 + 指针 | 绝大多数项目的合理平衡点 |
| `local_summary` | 只存本地模型生成的语义摘要 | 需要语义搜索但不想存原话 |
| `no_evidence_export` | 导出包完全不含证据，仅规则本体 | 向外部分发 pack 时；不想暴露原始证据 |

**配置示例（workflow-pack.yaml）**：

```yaml
privacy:
  default_mode: redacted_snippet
  project_overrides:
    ~/Work/client-a: hash_only
    ~/Work/internal: local_summary
  no_export_paths:
    - "**/.env"
    - "**/credentials/**"
```

---

## 3. Secret / PII 扫描

### 3.1 扫描工具组合

见蓝图 §6.4。三工具互补，缺一不可：

| 工具 | 特长 | 集成方式 |
|------|------|---------|
| **gitleaks** | 快速 pre-commit 拦截；正则 + 熵分析 | 子进程调用，快筛 |
| **trufflehog** | 800+ 凭证类型；深扫历史；熵分析 | 子进程调用，深扫 |
| **detect-secrets** | 27 检测器 + 基线白名单；可维护 allowlist | 子进程或等价实现 |

**流程**：gitleaks 快筛 → trufflehog 深扫 → detect-secrets 基线对比 → 自定义 regex 补充。

### 3.2 自定义 Regex 覆盖范围

```
AI Key          : sk-[a-zA-Z0-9]{48}  (OpenAI) | sk-ant-[...] (Anthropic) | ...
JWT             : eyJ[A-Za-z0-9+/=]{20,}
Bearer Token    : Bearer\s+[A-Za-z0-9\-_.~+/]{20,}
DB URI          : (postgres|mysql|mongodb|redis):\/\/[^@\s]+@
SSH 私钥        : -----BEGIN (RSA|EC|OPENSSH) PRIVATE KEY-----
GitHub Token    : ghp_[A-Za-z0-9]{36} | github_pat_[...]
AWS Key         : AKIA[0-9A-Z]{16}
邮箱地址        : [a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}
手机号（中国）  : 1[3-9]\d{9}
.env 内容行     : ^[A-Z_]+=.{8,}$
```

> 📂 实测：你的 `history.jsonl` 里邮箱地址重复出现 9 次，均在粘贴代码中。自定义 regex 是发现此类泄露的关键。

### 3.3 三阶段扫描覆盖

| 阶段 | 触发时机 | 扫描目标 |
|------|---------|---------|
| **读取阶段** | Connector 解析原始 JSONL/sqlite | 每条 Event 的 `content` 字段 |
| **证据阶段** | 写入 Evidence 库之前 | 脱敏摘录是否仍含残留 Secret |
| **导出阶段** | 生成 export pack / 写回目标文件之前 | 最终输出文本（防模型回显重建 Secret）|

---

## 4. LLM 后端隐私

见蓝图 §6.10。本地优先，外发需显式 opt-in。

### 4.1 三后端分级默认

| 后端 | 需要 API Key | 数据去向 | 默认策略 |
|------|-------------|---------|---------|
| **本地模型/纯规则**（Ollama） | 否 | 不出本机 | ✅ **默认**；secret / sensitive 级**强制**走此路径 |
| **Host CLI**（`claude -p` / `codex exec`） | 否（复用现有登录）| 经厂商，按其数据政策 | ⚠️ 显式 opt-in（`--host-cli`），只发脱敏+最小化片段 |
| **BYOK / 自带 Key** | 是 | 用户自控端点 | ⚠️ 显式 opt-in（`--byok`），想自控厂商/端点时使用 |

**`--airgap` 模式**：零网络、仅本地模型 + 纯规则。

### 4.2 Host CLI = Experimental Opt-in

`claude -p` / `codex exec` 本质可能是 agentic runner，不保证能稳定退化为「纯补全 API」。**仅靠版本嗅探 + 测试 prompt 不足以证明 no-tool/no-side-effect（据 Codex 复审）**——必须把子进程放进**可验证的 sandbox runner**：

- **env scrub**：清空/白名单环境变量（去掉可能触发工具/联网的配置）；
- **只读文件白名单**：进程对文件系统只读、仅限白名单目录，**无写权限**；
- **网络代理 + egress allowlist**：出站只许走代理到「配置的模型端点」，其余拒绝（不是「零网络」）；
- **超时 + 资源限额**；
- **审计**：记录子进程命令行、env、网络目的地。

启用条件：① 上述 sandbox 可建立且 CLI 在其中可正常返回 JSON-only 补全；② **任一条件无法保证 → 禁用 Host CLI，只保留「手动导出后的外部评审」**。

**重要权衡**：本项目缘起之一是「把你的 AI 使用历史变成你自己的资产」——走 Host CLI 等于把内容再次送回厂商。Consumer 账户（Free/Pro/Max）若开了训练同意，经 `claude -p` 的内容可能被用于训练。因此**每次外发前展示 redacted sample 供确认**，不静默发送。

### 4.3 Provider Contract（所有后端必须满足）

所有 LLM 后端无论类型，均须满足以下合约：

```
no_tools          : 禁止启用任何工具/浏览器/联网工具调用（防 agent 化）
egress_allowlist  : 仅允许连接「配置的模型端点」——本地 Ollama 也走 HTTP，
                    故不是「零网络」，而是「只许打模型端点」；其余出站一律拒绝
no_side_effects   : 无文件写入/无其它网络副作用
json_only_output  : 强制结构化 JSON 输出（schema 约束）
timeout           : 必须设超时（默认 30s，可配）
audit_log         : 每次调用写 audit log（模型版本/输入 hash/输出 hash/时间）
capability_check  : 启用前检测 provider 是否可验证 read-only/no-tool/egress 受限/JSON-only；
                    检测失败 → 禁用该 provider（Host CLI 尤其需要，见 §4.4）
```

> ⚠️ 据 Codex 复审：早期 `no_network` 不可执行（Host CLI/BYOK/Ollama 必然外发到模型端点）。改为 **egress allowlist**。

### 4.4 能力降级策略

```
用户无 Ollama / 模型弱 / JSON 不稳
  → 纯规则模式：仍产出「重复指令候选」
  → 不阻断 scan / review
  → 高级提炼延后到显式 opt-in
```

---

## 5. 六类威胁模型

见蓝图 §9.2。每类均经学术文献核验，缓解措施对应具体实现点。

| # | 威胁类型 | 描述 | 缓解措施 |
|---|---------|------|---------|
| **T1** | **历史提示注入**（Prompt Injection in History）| 历史中残留的伪装指令被当成合法偏好持久化（ChatGPT 记忆 2024 已被利用） | ① 提炼管道加内容扫描层检测伪装指令；② 结构化 schema 约束输出（非自由文本规则）；③ 新规则做语义一致性校验；④ 永不把历史 `user_message` 当系统提示等权。参考 OWASP LLM01 / Unit 42 |
| **T2** | **错误固化**（Error Solidification）| 把出错轨迹归纳成 workflow，错误反复触发 | ① 归纳前按成功率过滤（>3/5 成功才提炼）；② 每条 workflow 带置信度字段；③ 连续失败 N 次自动降级为候选。参考 AWM / ReUseIt |
| **T3** | **跨 Profile 污染** | A 项目规则被误升 global 污染 B；多租户 A 的记忆被 B 检索到（AgentPoison 攻击成功率 >80%）| ① **存储层**（非仅检索层）按用户/项目隔离命名空间；② 禁止共享 embedding 索引；③ 审计跨 session 访问 |
| **T4** | **证据/信息外泄**（Evidence Exfiltration）| 恶意指令把历史编码进 URL 外发；自我进化中被强化（Zombie Agents）| ① 对外请求 URL 白名单；② 禁止执行历史里的 URL；③ 自我更新时对保留内容二次扫描 |
| **T5** | **MCP 工具投毒 / 权限提升** | tool description 里藏恶意指令、OAuth token 混淆提权（CVE-2025-49596 CVSS 9.4）| 四层防护：① 注册校验（schema + 签名 + description 关键词扫描 + 白名单）；② 决策路径分析；③ 运行时沙箱隔离；④ 高风险操作前展示完整工具描述并显式确认。参考 arXiv:2603.22489 |
| **T6** | **Skill 供应链** | 第三方 skill 含注入/危险代码/隐藏权限 | ① 引入前过静态审计（skill-audit 类）；② 来源限可信命名空间；③ 定期 diff 扫描检测恶意更新 |

---

## 6. 生成型 Hook 发布闸

见蓝图 §9.6。任何自动生成的 hook / policy 必须经过以下完整发布流程，防止「自动生成的 hook 误伤正常使用」。

### 6.1 七阶段发布流水线

```
generated
  → static_audit          # 危险表达式检查 / 过宽匹配检测
  → fixture_test          # 正反样例测试（见 6.2）
  → dry_run_shadow        # 只记录会触发什么，不阻断 agent，估计 false positive
  → user_trust            # 用户明确确认该 hook 策略
  → canary                # 单项目灰度，监控 false positive / 漏报
  → active                # 全面启用
```

### 6.2 L5 阻断型 Hook 必备要素

任何 L5 / 阻断型 hook 在进入 `active` 前必须具备：

| 要素 | 说明 |
|------|------|
| **测试 fixture** | 正例（应触发）× ≥3 个；反例（不应触发）× ≥3 个；边界例 × ≥2 个 |
| **超时配置** | 明确的最大执行时长，防 hook 本身阻塞 agent |
| **失败策略** | 明确声明 `fail-open`（失败时放行）或 `fail-closed`（失败时阻断） |
| **回滚脚本** | 一键恢复到 hook 不存在前的状态，配合 §8 marker 契约 |
| **一键 disable 开关** | 不需要回滚 pack，可单独关闭单个 hook |

### 6.3 Shadow Mode 说明

在 `dry_run_shadow` 阶段：

- hook 逻辑正常运行，**但不实际阻断 / 修改任何 agent 行为**；
- 每次「本应触发」的事件写入结构化日志；
- 导出 false positive 估计报告（「以过去 7 天的 session 为样本，该 hook 会额外阻断 X 次」）；
- 用户审查后再决定是否进入 `user_trust` 阶段。

---

## 7. Enforcement Model

见蓝图 §6.7。hooks 是 best-effort guardrail，不是完整 enforcement boundary。

### 7.1 三级执行强度

| 强度 | 定义 | 示例 |
|------|------|------|
| **advisory** | 仅提示，不拦截 | AGENTS.md 中的规则建议；Hermes blocklist 以外的策略 |
| **guardrail** | 尽力拦但有缝（hook 可被并发绕过/仅覆盖部分路径）| Claude Code hooks（约 29+ 事件）；Codex hooks（10 事件，仅 command handler）|
| **enforceable** | 真正不可绕过 | OpenClaw exec approvals（仅 exec 路径）；Hermes blocklist（仅黑名单命中）|

**原则**：只有「可机器验证且目标支持 `pre_action_block`」的门禁，才导出为阻断型 hook；其余导出为提示/声明/人工确认，并标注 advisory。能 hook 就 hook，不能就 approval，再不能就 AGENTS.md/Skill 明确提醒。

### 7.2 质量门禁四类执行语义

| 语义 | 触发时机 | 示例门禁 | 能否 enforceable |
|------|---------|---------|----------------|
| `pre_action_block` | 执行前阻断 | PreToolUse deny / OpenClaw exec approvals / Hermes blocklist | ✅ 唯一真正 enforceable 的子集 |
| `post_action_feedback` | 执行后反馈 | PostToolUse 提示「未列来源」 | ❌ guardrail |
| `final_response_continue` | Stop hook = 让 agent 再跑一轮补做 | 「生成文件后给下载链接」 | ❌ guardrail（非拒绝，是补做） |
| `manual_review_required` | 只能要求人工确认 | 真机测试声明 | ❌ advisory |

### 7.3 Quality Gate 可验证性分类

| 类别 | 定义 | 可导出为阻断型 hook |
|------|------|:-----------------:|
| `tool_checkable` | 可机器验证（如是否跑了测试） | ✅ |
| `text_checkable` | 弱检查（如是否列了来源） | ⚠️ 提示为主 |
| `environment_checkable` | 需环境证据（如真机测试） | ❌ 需证据声明 |
| `manual_attestation` | 必须人工确认 | ❌ |
| `not_machine_verifiable` | 无法机器验证 | ❌ |

### 7.4 各目标平台 Enforcement 矩阵

| 目标 | hooks 能力 | approval 机制 | enforcement_strength | 降级路径 |
|------|-----------|--------------|---------------------|---------|
| **Claude Code** | 多组事件（Stop / PreToolUse 可阻断+改输入；约 29+）| — | guardrail（不拦所有路径、hook 可并发）| 优先 hook |
| **Codex** | 10 事件（PreToolUse deny / `updatedInput` 改写；仅 command handler）| approval + sandbox | guardrail（不拦非 shell / 非 MCP 工具如 WebSearch）| hook + approval 兜底 |
| **OpenClaw** | exec approvals（开箱）+ plugin `before_tool_call`（需写插件）| allowlist / tool policy | exec approvals = enforceable（仅 exec）/ plugin = guardrail | exec approvals + plugin |
| **Hermes** | blocklist + approval + Tirith；**无可编程 PreToolUse hook** | config / toolsets | blocklist = enforceable（仅黑名单）/ 其余 advisory | blocklist + approval + 提醒 |

---

## 附录：安全相关 CLI 标志

```bash
octoperson scan --airgap                  # 零网络，仅本地模型+纯规则
octoperson distill --local                # 本地模型蒸馏（默认）
octoperson distill --host-cli             # 显式 opt-in Host CLI
octoperson distill --byok                 # 显式 opt-in 自带 Key
octoperson compile --privacy-mode hash_only  # 覆盖默认隐私模式
octoperson apply --dry-run                # 不写文件，只展示 diff
octoperson rollback --pack <id>           # 按 pack 回滚所有写入
```

所有 secret 级 Episode 无论用户选择何种后端，均强制本地推理，不可覆盖。
