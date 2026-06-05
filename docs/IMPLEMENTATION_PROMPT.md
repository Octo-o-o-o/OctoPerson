# 新会话实施 Prompt（直接复制使用）

> 在 OctoPerson 仓库（`/Users/wangyixiao/WorkSpace/OctoPerson`）的新会话里粘贴以下整段。

---

你将实施 **OctoPerson（个人 AI 工作方式编译器）**。工作目录：`/Users/wangyixiao/WorkSpace/OctoPerson`。

## 规格来源（开始前必须完整阅读，以它们为唯一事实源）
- master blueprint：`OctoPerson.opus.md`
- 工程文档组：`docs/README.md`（**先读，含全局术语约定**）、`docs/00_EXECUTIVE_BRIEF.md`、`docs/01_PRD.md`、`docs/02_ARCHITECTURE.md`、`docs/03_DATA_MODEL.md`、`docs/04_SECURITY.md`、`docs/05_VERSIONING_EVAL.md`、`docs/06_EXPORT_TARGETS.md`、`docs/07_OCTO_REUSE.md`、`docs/08_ROADMAP.md`、`docs/SOURCE_LEDGER.md`
- **分步实施计划：`docs/IMPLEMENTATION_PLAN.md`（按它的 Phase 0–14 实施）**
- 可复用的家族项目（按 `docs/07_OCTO_REUSE.md` 审计后复用）：`~/WorkSpace/OctoAudit`、`~/CompanySpace/UPersona`、`~/WorkSpace/OctoDesk`

## 关键约定（务必遵守，详见 docs/README.md §2）
- 技术栈 **Node/TypeScript，pnpm monorepo**；核心包 `octoperson-core`（DI 库，仿 OctoAudit `audit-core`，纯逻辑、可单测）。
- CLI 主命令 **`octoperson`**（**不要用 `op`**）。canonical IR = **`workflow-pack.yaml`**。
- **MVP 双轨**：Public(Claude Code+Codex) / Private Dogfood(+OpenClaw) / V1.5(OpenClaw+Hermes)。
- 本地优先、数据最小化、evidence-first、review-first；默认本地 LLM，Host CLI=experimental opt-in；hooks=best-effort guardrail。
- **隐私铁律**：不把未脱敏的真实 secret/PII 写进代码或 fixture；不向外发送原始 transcript；读取本机 `~/.claude`、`~/.codex`、`~/.openclaw`、`~/.hermes` 时只读、脱敏。

## 实施方式（严格执行）
1. **按 `docs/IMPLEMENTATION_PLAN.md` 的 Phase 顺序逐步实施**（执行顺序铁律：复用审计+core 骨架 → schema → CC/Codex 连接器 → 脱敏/索引 → 抽取 → 合并/打分/生命周期 → 策略+预算 → Review → 导出(marker)+linter → 版本/Install Matrix/回滚 → Eval → CLI/cold-start → OpenClaw adapter → Hermes adapter → MCP/安全加固/端到端）。
2. **每个步骤完成后**：立即 review + 自测（单测 + 关键路径手测，`pnpm typecheck && pnpm lint && pnpm test` 必须绿）。**若发现疏漏/不足/错误/不一致/过度设计，直接修复/完善并再次 review**，直到该步骤完美。
3. 确认该步骤完美后，**提交代码（语义化 commit message），然后开始下一步/下一个 Phase**。
4. **每个 Phase 开始前**：针对已实施的内容，思考「当前 Phase 的计划是否仍值得实施、是否需要调整、调整后是否影响后续 Phase」。
   - 如果思考后你有**明确建议**，就**按你的建议继续往下实施**（并在 commit/说明里记录调整及对后续 Phase 的影响）。
   - 只有在**必须和我确认**时才停下来问我；确认时给出**完整的问题描述 + 修正建议**（不要只抛问题）。
5. **目标是一个完整状态**：分 Phase 只为方便开发与提交，**不分期上线、不交付半成品**。请**一次把所有值得实施的部分做完**（含 OpenClaw/Hermes adapter），直到达成 `docs/IMPLEMENTATION_PLAN.md` 的整体 Definition of Done，或遇到必须与我确认的点。
6. 遇到文档之间或文档与实现的不一致：以 master blueprint 为准，**回写修正对应文档**，保持文档与代码同步。

## 已知待收口点（实施时一并处理，均已写入 docs/03 附录 B）
- **状态/置信单源**：`confidence` 只走 `scoring.confidence_score`；`lifecycle.status` 为权威状态机，`review.status` 只作 UI 派生投影（**持久层只存 `review.note`**）；Public MVP 不写 openclaw/hermes 导出位。
- **打分全加权加法**：`confidence/impact/export_priority` 一律加权加法（`impact` 不 `×outcome_rate`、排序不连乘），单因子缺失只降分不清零——纯函数单测须覆盖此性质。
- **脱敏前移到连接器**：`RawEvent` 仅内存、永不持久化；落库的 `Event` 必为脱敏态；P3 是深度扫描而非首次脱敏（pipeline 顺序见 `docs/02_ARCHITECTURE.md`）。
- **证据双类**：本机 `EvidenceItem`(Local，含 raw_pointer) vs `ExportEvidenceRecord`(进 pack，`.strict()` 禁 raw_pointer/明文路径)；导出器做 Local→Export 投影，leakage 测试断言导出包无 secret/明文路径/未授权摘录。
- **运行反馈单源**：`RuntimeFeedbackEventSchema`(03 §5b) 是 §5.10/§5.11 闭环唯一事件契约，P10/05/MCP `record_feedback`/hook/eval 全引用同一字段名。
- **Install Matrix**：通道枚举含 `stable`；Codex hook 走独立 `hook_trust`(pending_trust/trusted_shadow/active)，未 trusted 不计入 shadow/eval。
- **文档示例不漂移**：CI 对 03 中每个「valid 示例」跑 Zod `parse()` 必通过（card 示例标为 partial，完整 fixtures 在 `packages/core/__fixtures__/`）。
- Phase 4 抽取：若本地模型 JSON 输出不稳，先用规则信号 + host-cli(opt-in) 验证抽取价值；纯规则模式必须能在无模型时跑通。**Host CLI 必须在可验证沙箱 runner 内执行**（env scrub/只读FS/网络代理白名单/资源限制/审计，证明不了则禁用，见 `docs/04_SECURITY.md`）。
- Phase 8/14：阻断型(enforceable)hook 必须先过发布闸（fixture/超时/失败策略/回滚/disable，见 `docs/04_SECURITY.md`）；P8 先只导 advisory/guardrail + shadow，**任何 active 阻断型 hook 的启用延到 P14 且先过 P8 的 fixture+shadow**。

先完整阅读上述规格，给我一份**简短的实施前确认**（你理解的目标 + 你打算的第一/二个 Phase 的具体步骤 + 任何开工前必须澄清的点），确认无误后即开始 Phase 0。
