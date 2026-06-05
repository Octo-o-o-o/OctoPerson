# 提交给 Codex 的评审请求（可直接粘贴）

> 说明：Codex 第一轮评审已完成并逐条修复（10 条，见下）；**第二轮验证因 Codex 额度限制未能自动完成（重置时间约今日 02:35 AM，你所在时区）**。额度恢复后，把下面整段粘进你的 ChatGPT Codex Pro / Codex CLI 让它做**第二轮验证评审**；它能读到本仓库文件。

---

请对 OctoPerson 项目做**第二轮验证评审**，**只读不改文件**。第一轮提的 10 条问题已逐条修复，请核对每条「已正确修复 / 仍有问题 / 引入新问题」，并扫一遍有无新的不一致。

工作目录：`/Users/wangyixiao/WorkSpace/OctoPerson`
- 上游 master blueprint（唯一事实源）：`OctoPerson.opus.md`
- 工程文档组：`docs/README.md`、`docs/00_EXECUTIVE_BRIEF.md`、`docs/01_PRD.md`、`docs/02_ARCHITECTURE.md`、`docs/03_DATA_MODEL.md`、`docs/04_SECURITY.md`、`docs/05_VERSIONING_EVAL.md`、`docs/06_EXPORT_TARGETS.md`、`docs/07_OCTO_REUSE.md`、`docs/08_ROADMAP.md`、`docs/SOURCE_LEDGER.md`
- 实施计划：`docs/IMPLEMENTATION_PLAN.md`

## 第一轮已修复项（请逐条核对是否真正落地）

1. **P0-1 证据导出泄漏边界**：`docs/03_DATA_MODEL.md` 新增 `ExportEvidenceRecordSchema`（`.strict()`，禁 raw_pointer/明文路径/project_path_redacted/未授权摘录）；`WorkflowCard.evidence` 注明导出时 Local→Export 投影。确认 export schema 字段完整、不含可逆本地字段，excerpt_policy 不含 `full`。
2. **P0-2 脱敏顺序**：`docs/02_ARCHITECTURE.md` pipeline 改为「连接器最小脱敏(RawEvent 仅内存→Event 落库即脱敏)→Episode→深度扫描→index」；`IMPLEMENTATION_PLAN` P14 端到端顺序同步。确认无「Episode→Redact」「先存原文」残留。
3. **P1-1 schema_version**：`EvidenceItemSchema` 与 `WorkflowPackManifestSchema` 各加 `schema_version`（manifest 区别于内容 `version`）。
4. **P1-2 review.status**：`WorkflowCard` 持久 schema 只剩 `review.note`；review.status 改 lifecycle 派生投影；字段表/示例/附录 B 一致。
5. **P1-3 install_matrix**：枚举含 `stable`；hook trust 建模为独立 `hook_trust`(pending_trust/trusted_shadow/active)，未 trusted 不计入 shadow/eval。
6. **P1-4 评分加权加法**：03 的 `impact_score` 不再 `×outcome_rate`、`export_priority` 为加权加法-惩罚；02 编译排序不再 `confidence×impact`。确认全 docs 无残留连乘。
7. **P1-5 示例可解析**：manifest 示例 `source_snapshots.id` 为 uuid；card 示例补 provenance 必填字段并标 partial snippet；policy 示例补 `required_evidence/failure_action/fallback_message` 且 hook_safety 不违反 `literal(true)`。CI 对 valid 示例跑 `parse()`。
8. **P1-6 Host CLI 沙箱**：`IMPLEMENTATION_PLAN` P4 有显式沙箱步骤（env scrub/只读FS/网络代理白名单/资源限制/审计，证明不了则禁用）。
9. **P1-7 RuntimeFeedbackEvent 单源**：03 §5b 有唯一 `RuntimeFeedbackEventSchema`，P10/05/P14 字段名统一引用，无 `triggered/cancelled` vs `workflow_triggered/user_overrode` 分歧。
10. **P2-1 MCP read-mostly**：P14 MCP 从「只读」改「读为主」，`record_feedback` 标 append-only 审计写。

## 另请独立扫一遍

- 这轮新增 Zod schema（`ExportEvidenceRecordSchema` / `RuntimeFeedbackEventSchema` / `hook_trust`）有无前向引用错误、枚举不一致、与既有 schema 字段冲突。
- `IMPLEMENTATION_PLAN` 的 Phase 依赖（DAG）是否仍自洽；是否存在「看似分步实际耦合」、每步可独立 commit+自测、DoD 是否可验证。
- 有无因本轮修改产生的新文档内部矛盾（附录 B 声明 vs schema 实际、05/08 通道描述 vs install_matrix 枚举等）。
- 仍存在的疏漏 / 错误 / 过度设计 / 安全隐私边界问题。

## 输出

按 P0/P1/P2 给出**仍需处理**的问题清单（每条：位置/文件、为什么、修正建议）；某条已干净请明确「已修复，无新问题」，避免过度修改。最后给一句话总体判断：文档是否已可作为工程规格直接进入实施。

---

> 拿到 Codex 结论后，回贴给我（Opus），我会逐条判断并据其完善文档。
