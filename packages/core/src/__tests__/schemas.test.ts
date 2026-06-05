import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import {
  assertLifecycleTransition,
  computeScoring,
  migrateWorkflowCard,
  reviewStatusProjection,
} from "../index.js";
import {
  EventSchema,
  ExportEvidenceRecordSchema,
  LocalEvidenceRecordSchema,
  PolicySchema,
  RuntimeFeedbackEventSchema,
  WorkflowCardSchema,
  WorkflowPackManifestSchema,
} from "../schemas.js";

const iso = "2026-06-04T00:00:00Z";

const evidence = {
  schema_version: "1.0",
  evidence_id: "00000000-0000-4000-8000-000000000010",
  source: "claude_code",
  session_id: "session-1",
  event_ids: ["00000000-0000-4000-8000-000000000001"],
  episode_id: "episode-1",
  timestamp: iso,
  excerpt_redacted: "先给方案再实施",
  evidence_type: "correction",
  evidence_role: "supporting",
  from_correction: true,
  cross_project: true,
  source_authority: "user_correction",
  raw_pointer: "~/.claude/projects/redacted/session.jsonl#byte:128",
  raw_hash: "sha256:raw",
  excerpt_policy: "redacted",
  can_export_excerpt: true,
  redaction_version: "redaction-v1",
  dedupe_hash: "sha256:dedupe",
  prev_row_hash: null,
  row_hash: "sha256:row",
};

const workflowCard = {
  id: "plan_then_implement",
  schema_version: "1.0",
  kind: "workflow",
  profile_id: "default",
  source_snapshot_id: "snapshot-1",
  scan_profile_id: "default",
  extractor_version: "rules-v1",
  prompt_version: null,
  model: null,
  input_hash: "sha256:input",
  artifact_version: 1,
  scope: { level: "global", target: null },
  statement: "复杂任务先输出方案和实施计划，用户确认后再执行",
  trigger: ["多文件代码修改"],
  preconditions: ["已读取相关文件"],
  steps: ["先输出方案", "等待确认", "执行"],
  postconditions: ["说明测试和未验证项"],
  fallback: ["上下文不足时说明缺口"],
  not_applicable: ["简单翻译"],
  condition: null,
  action: null,
  evidence_strength: "source_backed",
  content_hash: "sha256:card",
  stability: "stable",
  sensitivity: "low",
  lifecycle: {
    valid_from: iso,
    valid_to: null,
    first_seen: iso,
    last_seen: iso,
    created_at: iso,
    invalidated_at: null,
    status: "review_pending",
    superseded_by_id: null,
    reviewer_id: null,
    reviewed_at: null,
    eval_run_id: null,
    rationale: null,
  },
  evidence: [evidence],
  conflicts_with: [],
  scoring: {
    confidence_score: 0.92,
    impact_score: 0.8,
    risk_score: 0.15,
    export_priority: 0.84,
    scoring_version: "weighted-additive-v1",
    scored_at: iso,
  },
  automation_level: "L2",
  recommended_carrier: "skill",
  carrier_rationale: "高频多步流程，适合 skill；CLAUDE.md 只留索引",
  exports: {
    claude_md: true,
    agents_md: true,
    agent_skill: true,
    hook: false,
    mcp_memory: false,
    openclaw: false,
    hermes: false,
    markdown_kb: false,
  },
  review: { note: "初审通过" },
};

describe("Phase 1 schemas", () => {
  it("parses valid Event/Evidence/Card/Pack/Policy/RuntimeFeedback fixtures", () => {
    expect(
      EventSchema.parse({
        id: "00000000-0000-4000-8000-000000000001",
        source: "claude_code",
        source_version: "2.1.77",
        session_id: "session-1",
        uuid: "event-native-id",
        parent_uuid: null,
        project_path_hash: "sha256:path",
        project_path_redacted: "~/WorkSpace/<HASH>",
        git_branch: "main",
        timestamp: iso,
        role: "user",
        event_type: "user_message",
        content_redacted: "先给方案再实施",
        raw_pointer: "~/.claude/projects/redacted/session.jsonl#byte:128",
        sensitivity: "low",
        schema_version: "1.0",
        raw_type: "user",
        unknown_payload_pointer: null,
        parse_warnings: [],
        tool_result_summary: null,
        metadata: { files_touched: [], commands: [], is_error: false },
      }),
    ).toMatchObject({ event_type: "user_message" });
    expect(LocalEvidenceRecordSchema.parse(evidence)).toMatchObject({
      evidence_role: "supporting",
    });
    expect(WorkflowCardSchema.parse(workflowCard)).toMatchObject({
      id: "plan_then_implement",
    });
    expect(
      WorkflowPackManifestSchema.parse({
        schema_version: "1.0",
        version: "1.0.0",
        pack_id: "pack-1",
        generated_at: iso,
        generator: "octoperson@0.1.0",
        source_snapshots: [
          {
            id: "snapshot-1",
            source: "claude_code",
            path_hash: "sha256:path",
            date_range: [iso, iso],
            session_count: 1,
            extractor_version: "rules-v1",
          },
        ],
        workflow_cards: ["plan_then_implement.yaml"],
        skills: ["plan-then-implement"],
        policies: ["device_test_gate.yaml"],
        evidence_ledger: "evidence/evidence_ledger.jsonl",
        review_state: "review_pending",
        reviewer_id: null,
        reviewed_at: null,
        permissions: {
          export_to_cloud: false,
          share_evidence: false,
          allow_host_cli: false,
          privacy_mode: "redacted_snippet",
        },
        install_matrix: {
          plan_then_implement: { claude: "active", codex: "stable" },
        },
        hook_trust: { codex_stop_verify: { codex: "pending_trust" } },
      }),
    ).toMatchObject({
      install_matrix: { plan_then_implement: { codex: "stable" } },
    });
    expect(
      PolicySchema.parse({
        id: "device_test_gate",
        kind: "quality_gate",
        statement: "未真机测试不得声称真机通过",
        condition: "移动端打包后",
        action: "检查真机证据；无则标注未经真机测试",
        required_evidence: ["real_device_test_evidence"],
        failure_action: "warn",
        fallback_message: "未检测到真机证据，请明确标注未经真机测试",
        verifiability: "environment_checkable",
        gate_semantics: "manual_review_required",
        enforcement_strength: "advisory",
      }),
    ).toMatchObject({ enforcement_strength: "advisory" });
    expect(
      RuntimeFeedbackEventSchema.parse({
        schema_version: "1.0",
        event_id: "00000000-0000-4000-8000-000000000020",
        card_id: "plan_then_implement",
        episode_ref: null,
        workflow_triggered: true,
        trigger_mode: "auto_plan",
        user_overrode: false,
        user_correction_after: false,
        false_positive: false,
        tests_evidence_present: true,
        real_device_test_claimed: false,
        final_user_feedback: "accepted",
        recorded_at: iso,
      }),
    ).toMatchObject({ trigger_mode: "auto_plan" });
  });

  it("rejects export evidence that leaks local-only fields", () => {
    const result = ExportEvidenceRecordSchema.safeParse({
      schema_version: "1.0",
      evidence_id: "00000000-0000-4000-8000-000000000010",
      source: "claude_code",
      source_snapshot_id: "snapshot-1",
      evidence_type: "correction",
      evidence_role: "supporting",
      source_authority: "user_correction",
      from_correction: true,
      cross_project: true,
      exported_excerpt: "先给方案再实施",
      excerpt_policy: "redacted",
      redaction_version: "redaction-v1",
      path_hash: "sha256:path",
      dedupe_hash: "sha256:dedupe",
      prev_row_hash: null,
      row_hash: "sha256:row",
      raw_pointer: "~/.claude/projects/leak/session.jsonl#byte:128",
    });
    expect(result.success).toBe(false);
  });

  it("uses weighted additive scoring without multiplication zeroing", () => {
    const score = computeScoring({
      explicitness: 1,
      repetition: 1,
      correction: 1,
      consistency: 1,
      scope_clarity: 1,
      repeat_reduction: 0.8,
      outcome_rate: 0,
      scope_breadth: 0.4,
      sensitivity: "low",
      scored_at: iso,
    });
    expect(score.confidence_score).toBeGreaterThan(0.6);
    expect(score.impact_score).toBeGreaterThan(0.4);
    expect(score.export_priority).toBeGreaterThan(0);
  });

  it("keeps lifecycle status authoritative and review status derived", () => {
    expect(reviewStatusProjection("approved")).toBe("accepted");
    expect(reviewStatusProjection("sensitive_hold")).toBe("sensitive_hold");
    expect(() => assertLifecycleTransition("active", "draft")).toThrow(
      /Illegal lifecycle transition/,
    );
    expect(() =>
      assertLifecycleTransition("review_pending", "approved"),
    ).not.toThrow();
  });

  it("migrates legacy confidence into scoring.confidence_score", () => {
    const legacy = { ...workflowCard, confidence: 0.7 };
    delete (legacy as Record<string, unknown>).scoring;
    const migrated = migrateWorkflowCard(legacy);
    expect(migrated.scoring?.confidence_score).toBeGreaterThan(0);
    expect("confidence" in migrated).toBe(false);
  });

  it("parses every machine-checked valid example embedded in docs/03_DATA_MODEL.md", async () => {
    const docPath = path.resolve("docs/03_DATA_MODEL.md");
    const doc = await fsp.readFile(docPath, "utf8");
    const schemaMap = {
      Event: EventSchema,
      WorkflowPackManifest: WorkflowPackManifestSchema,
      RuntimeFeedbackEvent: RuntimeFeedbackEventSchema,
      Policy: PolicySchema,
    };
    const matches = [...doc.matchAll(/```yaml valid:(\w+)\n([\s\S]*?)```/g)];
    expect(matches.length).toBeGreaterThanOrEqual(4);
    for (const match of matches) {
      const schemaName = match[1] as keyof typeof schemaMap;
      const yaml = match[2] ?? "";
      const schema = schemaMap[schemaName];
      expect(
        schema,
        `No schema mapped for docs valid example ${schemaName}`,
      ).toBeDefined();
      expect(() => schema.parse(parseYaml(yaml))).not.toThrow();
    }
  });
});
