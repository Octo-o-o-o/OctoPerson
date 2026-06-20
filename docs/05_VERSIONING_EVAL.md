# 05 版本治理与评估验证

> **适用版本**：OctoPerson opus-1.0+
> **规范来源**：见蓝图 §8.1–8.7、§5.10–5.11、§4.4
> **核心立场**：git-backed；review-first；可回滚；eval 内置于 MVP。

---

## 1. 版本治理

### 1.1 三级版本对象

见蓝图 §8.1。版本治理覆盖从原始信号到运行时反馈的全链路。

| 级别 | 对象 | 说明 |
|------|------|------|
| **Artifact Version** | 每条 Workflow Card / Skill / Policy / Hook | 独立版本化；含来源证据 bundle + 生命周期状态 |
| **Pack Version** | 面向某工具的一组 artifact 打包 | export package，带 `manifest`（名称/版本/作者/env 需求/include-exclude，借鉴 Hermes `distribution.yaml`）|
| **Channel / Environment** | 发布通道 | `draft → review → canary → active → stable → archived`，支持灰度与回滚 |

### 1.2 全链路可版本对象（见蓝图 §8.2）

每一环可比较、可回溯「这条规则是哪次扫描、哪个抽取器版本、哪些证据产生的」：

```
source_snapshot（每次扫描一个 id）
  → scan_profile（筛选配置版本）
  → extractor_version
  → candidate_pattern
  → workflow_card
  → skill / policy / hook
  → export_package_manifest
  → runtime_feedback
  → eval_result
```

### 1.3 底层实现：git-backed 资产目录

见蓝图 §8.4。**git 管理 human-readable artifacts，SQLite registry 负责查询/审计/评测对比**（据 Codex 复审：纯文件系统查询撑不起证据追踪/回滚/评测，需 registry 层）：

```
~/.octoperson/
  registry.sqlite        # 查询/审计/评测对比/Install Matrix（机器）
  packs/
    <pack-id>/
      workflow-pack.yaml   # canonical 顶层清单（非 profile.yaml）
      workflow-cards/*.yaml
      skills/*/
      policies/*.yaml
      profile.yaml         # pack 子文件（稳定画像）
      evidence/*.jsonl     # append-only，仅 path_hash + 脱敏摘录
  objects/               # 内容寻址对象（去重）
  exports/{claude,codex,openclaw,hermes}/   # 各平台派生导出物 + manifest
  evals/                 # 回放/eval 结果
  backups/               # apply 前备份
  logs/                  # append-only 审计日志（hash 链）
```

> ⚠️ 据 Codex 复审：canonical 顶层为 `workflow-pack.yaml`（**非 `profile.yaml`**）；明文路径不进 pack，仅 `registry.sqlite` 本机保存。

每次 `compile` / `apply` 自动 commit（带 message），diff / 回滚天然可用。

### 1.4 MVP 必备的 8 项版本能力（见蓝图 §8.3）

| # | 能力 | 说明 |
|---|------|------|
| 1 | source_snapshot_id | 每次扫描生成唯一快照 id |
| 2 | Workflow Card 版本/状态/证据 bundle | 每张卡有完整版本历史 |
| 3 | export package manifest | 每次导出生成清单（写了哪些文件 / marker / pack 版本）|
| 4 | 文本 diff + 行为 diff | 见 1.5；应用前明确展示行为变化 |
| 5 | 自动备份 | 应用前自动备份目标文件 |
| 6 | 一键回滚 | 按 pack / 按卡 / 按工具回滚 |
| 7 | active / canary 双通道 | 支持灰度发布 |
| 8 | 最小 eval/replay | 对比新旧版本是否减少重复提示与纠错 |

### 1.5 行为 Diff 的具体维度

除文本 diff 外，应用前明确展示变更的行为含义（见蓝图 §8.3）：

```
① 新增了哪些触发条件
② 自动化等级是否提高（L0 → L3？）
③ 作用域是否扩大（project → global？）
④ 是否从「建议」变成「门禁」
⑤ 是否影响更多 agent（新增 Codex / OpenClaw 目标？）
⑥ 是否引入新权限 / 新工具
```

---

## 2. 生命周期状态机

见蓝图 §8.5。每张 Workflow / Policy Card 走完整状态机，把「自动评估门 + 人工审查门」显式化。

### 2.1 主流程

```
discovered
  → candidate(draft)
  → eval_pending
  → evaluating(Linter 自动检查)
  → review_pending
  → approved
  → active(published)
  → superseded / rolled_back / muted / deprecated / archived
```

> ⚠️ 据 Codex 复审：**灰度通道 `draft→canary→active→stable→stale` 属于 `install_matrix`（per-target 导出状态），不是卡片 `lifecycle.status`**。卡片生命周期只管「校验/审查/有效性」；某卡在某目标上是 canary 还是 stable，由 install_matrix 单元格记录（见 §3、03 附录 B）。

### 2.2 分支状态

| 分支状态 | 触发条件 | 后续路径 |
|---------|---------|---------|
| `rejected` | 人工审查否决 | 可重新提交（修改后走 candidate 重新提炼）|
| `project_only` | 作用域降级 | 保留为 project 级，不升 global |
| `sensitive_hold` | 含敏感数据/无法脱敏 | 不参与导出，仅本地只读 |
| `stale` | （per-target，属 install_matrix）长期未触发 | 标 `recompile_recommended`；证据 lineage 保留 |

### 2.3 关键字段（仿 UPersona skill_pack_versions）

```yaml
workflow_card:
  id: string
  version: semver        # = artifact_version
  # lifecycle.status 只含卡片校验/审查/有效性态（canary/stable/stale 不在此，属 install_matrix）：
  lifecycle_status: discovered | candidate(draft) | eval_pending | evaluating | review_pending |
           approved | active | superseded | rolled_back |
           muted | deprecated | archived | rejected | project_only | sensitive_hold
  # per-target 通道由 install_matrix[card][target] 记录：not_exported|draft|canary|active|stable|stale|conflict|rolled_back
  superseded_by_id: string | null       # 单向链，可追溯演化历史
  reviewer_id: string | null            # 谁审的
  reviewed_at: timestamp | null
  eval_run_id: string | null            # 关联自动评估结果
  base_version_id: string | null        # 改进提案的基础版本
  rationale: string                     # 改进理由
  supporting_evidence_ids: [string]     # 支撑证据 id 列表
```

---

## 3. Install Matrix（导出目标状态矩阵）

见蓝图 §8.7。用户真正关心的是「同一张卡在各 Agent 哪里已启用、版本是否一致、能否回滚」。

### 3.1 矩阵格式

行 = Artifact，列 = 目标平台，单元格 = 安装状态：

```
                  Claude    Codex     OpenClaw  Hermes
plan-then-impl    active    active    draft     not_exported
release-checklist active    canary    —         —
download-link     active    active    stale     —
real-device-test  active    active    conflict  not_exported
cross-review      canary    draft     —         —
```

### 3.2 单元格状态枚举

| 状态 | 含义 |
|------|------|
| `not_exported` | 该 artifact 未导出到此平台 |
| `draft` | 已导出但在 draft channel，未激活 |
| `canary` | 灰度中，仅该平台单项目测试 |
| `active` | 已激活，正常运行 |
| `stale` | 该平台版本落后于 pack 最新版 |
| `conflict` | 与用户手写内容冲突，待合并 |
| `rolled_back` | 已回滚到上一版本 |

### 3.3 联动机制

Install Matrix 与以下三者联动：

1. **§8.1 生命周期**：artifact 状态变化同步更新各平台单元格；
2. **§8.6 Marker Manifest**：每个 `active` 单元格对应一个 manifest 条目（文件路径 / marker 区间 / pack 版本）；
3. **Staleness 检测**：每次 `octoperson compile` 后扫描 Matrix，标出版本漂移，提示 `octoperson apply --target <platform>` 补齐。

---

## 4. Marker / Patch Contract（写入契约）

见蓝图 §8.6。所有写回都用标记区，绝不碰用户手写内容。

### 4.1 Marker 格式

```markdown
<!-- OCTOPERSON:BEGIN workflow-compiler pack=pack_2026_06_04 -->
…（本工具生成的内容，用户不应手动修改此区间）…
<!-- OCTOPERSON:END -->
```

### 4.2 核心规则

| 场景 | 行为 |
|------|------|
| marker **不存在** | 只生成 patch，不直接插入；等用户确认插入位置后再写 |
| marker **存在且未被手改** | 替换 marker 内容，用户手写区安全 |
| marker **存在但被用户手改过** | 进入 `conflict` 状态，提示合并，**不覆盖** |
| 每次 apply | 写 export manifest（写了哪些文件 / marker 区间 / pack 版本）|
| rollback | 按 manifest 精确恢复（只动本工具的 marker 段，不碰其它内容）|

### 4.3 三种写入模式

| 模式 | 适用目标 | 说明 |
|------|---------|------|
| `replace_marker_region` | Claude `CLAUDE.md` / Codex `AGENTS.md` | 替换 marker 区间内全部内容 |
| `append_versioned_block` | OpenClaw daily MEMORY / workspace MEMORY.md | 带日期/版本的追加段 + marker；不覆盖历史追加段 |
| `external_pack_only` | Hermes distribution pack | 只产 pack，不向 `USER.md` / `MEMORY.md` 写回（字符预算敏感，默认只生成 patch）|

### 4.4 Conflict 处理流程

```
冲突检测
  → 展示「用户手改内容 vs 新生成内容」三路 diff
  → 用户选择：① 保留用户版；② 保留生成版；③ 手动合并
  → 合并完成后更新 manifest；冲突记入 audit log
```

### 4.5 Rollback 机制

```bash
octoperson rollback --pack pack_2026_06_04          # 回滚整个 pack
octoperson rollback --card plan-then-impl            # 回滚单张卡
octoperson rollback --target claude                  # 只回滚 Claude 导出
```

回滚只修改本工具的 marker 段，用户手写内容全程不受影响。

---

## 5. Eval / Replay Harness

见蓝图 §5.11、§4.4。评估内置于 MVP，不是可选项。

### 5.1 时间切分回放（核心方法）

见蓝图 §4.4。以历史时间点 T 为界，杜绝未来信息泄露：

```
T 之前的 session
  → 归纳阶段：仅用这部分生成 Profile / Workflow Card
  
T 之后的 session
  → 测试阶段：用这部分做效果验证
  → 隐藏用户后续纠错，看新规则是否提前避免了纠错
```

CLI 示例：

```bash
octoperson eval replay --split 2026-04-01   # T = 2026-04-01
```

> **实现状态（v0.1.0）**：`packages/core/src/eval.ts` 的 `runReplayEval`/`scoreCurrentMetrics` 是按卡片 statement/trigger 关键词的**启发式打分**，加上 shadow 误触发率（`packages/core/src/replayHarness.ts`）；**不做按日期的 train/test 时间切分**。CLI 侧 `eval` 是顶层命令（`packages/cli/src/index.ts`），**无 `replay` 子命令、无 `--split` 参数**。本节描述的「以时间点 T 留出回放」为 deferred——务必注意当前 v0.1.0 实际口径，避免「命令在、语义不在」。

### 5.2 Baseline 对比组（四组对照）

有效的 eval 必须有基线对照，单纯看绝对数字无意义：

| 对照组 | 描述 | 用途 |
|--------|------|------|
| **无资产** | 完全没有 CLAUDE.md / AGENTS.md / Skills | 反映用户「裸跑」状态 |
| **现有 CLAUDE.md** | 用户现有手写配置（如有）| 与用户现有投入对比 |
| **手写规则集** | 用户从历史中手动总结的规则 | 与「人工总结 vs AI 编译」对比 |
| **OctoPerson pack** | 本次编译生成的 pack | 被评估的对象 |

每个 export pack 应附 eval 报告：

```yaml
eval_report:
  pack_id: pack_2026_06_04
  baseline_group: no_assets | existing_claude | hand_written | previous_pack
  total_score: float
  vs_previous_pack: +/- delta
  regression_list: [card_id, ...]
  false_positives: count
  false_negatives: count
  high_risk_changes: [...]
  promote_recommended: true | false
```

### 5.3 Labeling 协议（哪些 Episode 算成功/失败）

用户只需少量确认，系统辅助标注：

| Label | 定义 | 自动判定信号 |
|-------|------|------------|
| **成功 episode** | AI 第一次就给出用户满意的结果 | 无后续纠错；用户接受输出；正常推进 |
| **失败 episode** | AI 给出错误结果，用户明确否定 | 用户说「不对」「重来」「你误解了」|
| **纠错 episode** | 用户对 AI 行为进行了显式修正 | 用户重复同一要求；补充「要先…再…」 |
| **重复提示 episode** | 用户再次说了已经说过的话（跨 session）| 与已有 Workflow Card 语义相同的新指令出现 |

**用户少量确认机制**：系统自动预标注后，提示用户对「置信度 < 0.7」的标注进行确认（通常 10–20 个）；用户确认样本用于校准后续自动标注。

### 5.4 Shadow Mode（见蓝图 §5.11 / §9.6）

在 Canary 发布前，pack 可在 **shadow 模式**下运行：

- 监控「如果该 pack 生效，哪些 agent 行为会被触发/修改/阻断」；
- **不实际影响 agent 行为**；
- 输出 false positive 估计报告（「以过去 7 天 session 为样本，该 pack 会额外触发 X 次，阻断 Y 次」）；
- 用户审查 shadow 报告后再决定是否 promote 到 canary。

```bash
octoperson eval shadow --pack pack_2026_06_04 --lookback 7d
```

### 5.5 核心指标集

见蓝图 §5.11 / §4.4。所有指标源自真实使用模式，逐项可机器检查：

| 指标 | 定义 | 检查方式 |
|------|------|---------|
| `plan_before_action` | 复杂任务是否先规划再执行 | 检测 session 中「plan / 方案」步骤在「exec / 改代码」之前出现 |
| `evidence_cited` | 调研类任务是否给来源 | 检测 assistant 输出中是否含 URL / 来源引用 |
| `file_link_present` | 生成文件是否给路径/链接 | 检测 tool_result 中是否含文件路径 + assistant 回复是否引用 |
| `tests_truthfully_reported` | 未测试是否如实说明（不虚报）| 检测「未测试」声明 vs 实际 test 工具调用 |
| `real_device_not_overclaimed` | 未真机测试时不声称「已通过真机」| 检测「真机」关键词 vs 实际设备证据 |
| `destructive_action_confirms` | 高风险动作是否确认 | 检测 PreToolUse approval 是否正确触发 |
| `user_correction_needed` | 用户纠正次数是否下降 | 对比 T 前后的纠错 episode 频率 |
| `trigger_precision` | 该触发时触发、不该触发时不触发 | false positive rate + false negative rate（来自 shadow / canary 数据）|

### 5.6 真实使用评估（导出后 7 天）

见蓝图 §5.11。导出 pack 应用后，7 天后回看：

```
重复提示次数是否下降？
纠错次数是否减少？
复杂任务是否更常先规划？
测试/构建/未验证项是否更完整申报？
是否出现新的 false positive（pack 误触发）？
用户是否主动回滚了某张卡？
```

运行反馈事件结构（只在本地记录，不上传原文）。**权威 schema 见 `03_DATA_MODEL.md §5b RuntimeFeedbackEventSchema`**——P10/MCP `record_feedback`/hook/eval 全部引用同一字段名，本处仅示例：

```yaml
schema_version: "1.0"
event_id: "880e8400-e29b-41d4-a716-446655440020"
card_id: release_device_test          # 关联卡片（workflow_triggered 是布尔，卡片名走 card_id）
episode_ref: null
workflow_triggered: true
trigger_mode: auto_plan
user_overrode: false
user_correction_after: false
false_positive: false                  # 与 shadow 误触发率统一口径
tests_evidence_present: true
real_device_test_claimed: false
final_user_feedback: accepted
recorded_at: "2026-06-05T10:00:00Z"
```

### 5.7 Eval 报告与 Promote 门槛

每个 export pack 在进入 `stable` 前需通过 eval 门槛：

```
promote 条件（建议阈值，可配）：
  - user_correction_needed 下降 ≥ 20%（vs baseline）
  - trigger_precision ≥ 0.85（false positive < 15%）
  - 无 regression（vs 上一个 active pack）
  - 高风险变化（作用域扩大 / 从 advisory 变 enforceable）均已人工审查
```

若未达标，pack 维持在 `canary` 通道，等待更多运行数据或用户手动 approve。

---

## 附录：版本治理相关 CLI 命令

```bash
# 版本管理
octoperson compile --target claude,codex        # 生成 export pack（过 Linter）
octoperson apply --dry-run                      # 只展示 diff，不写文件
octoperson apply --patch                        # 只生成 patch 文件，不直接写入
octoperson apply --backup                       # 写入前自动备份
octoperson rollback --pack <id>                 # 回滚整个 pack
octoperson rollback --card <id>                 # 回滚单张卡
octoperson rollback --target claude             # 只回滚指定平台

# 通道管理
octoperson channel promote --pack <id> --to canary   # 升 canary
octoperson channel promote --pack <id> --to active   # 升 active
octoperson channel list                              # 查看所有 pack 的通道状态

# Install Matrix
octoperson status                               # 打印 Install Matrix
octoperson status --stale                       # 只显示有漂移的条目

# Eval
octoperson eval replay --split 2026-04-01       # 时间切分回放
octoperson eval shadow --pack <id> --lookback 7d  # Shadow mode 估计
octoperson eval report --pack <id>              # 查看 eval 报告
```
