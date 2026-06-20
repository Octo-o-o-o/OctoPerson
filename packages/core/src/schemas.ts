import { z } from "zod";

export const SchemaVersion = "1.0";

export const SourceSchema = z.enum([
  "claude_code",
  "codex",
  "openclaw",
  "hermes",
  "repo",
  "other",
]);
export type Source = z.infer<typeof SourceSchema>;

export const RoleSchema = z.enum(["user", "assistant", "system", "tool"]);

export const EventTypeSchema = z.enum([
  "user_message",
  "assistant_message",
  "tool_call",
  "tool_result",
  "shell_command",
  "file_patch",
  "error",
  "approval_request",
  "approval_decision",
  "compact_summary",
  "memory_write",
  "hook_event",
  "unknown",
]);

export const SensitivitySchema = z.enum(["low", "medium", "high", "secret"]);
export type Sensitivity = z.infer<typeof SensitivitySchema>;

export const ToolResultSummarySchema = z
  .object({
    command: z.string().optional(),
    exit_code: z.number().int().optional(),
    output_class: z
      .enum([
        "test_failure",
        "build_ok",
        "lint_error",
        "diff_present",
        "file_created",
        "test_pass",
        "unknown",
      ])
      .optional(),
    files_created: z.array(z.string()).optional(),
    evidence_usable_for_gate: z.boolean().default(false),
    redacted_excerpt: z.string().optional(),
  })
  .strict();

export const EventSchema = z
  .object({
    id: z.string().uuid(),
    source: SourceSchema,
    source_version: z.string().nullable(),
    session_id: z.string(),
    uuid: z.string().nullable(),
    parent_uuid: z.string().nullable(),
    project_path_hash: z.string(),
    project_path_redacted: z.string(),
    git_branch: z.string().nullable(),
    timestamp: z.string().datetime(),
    role: RoleSchema,
    event_type: EventTypeSchema,
    content_redacted: z.string(),
    raw_pointer: z.string(),
    sensitivity: SensitivitySchema,
    schema_version: z.string(),
    raw_type: z.string().nullable(),
    unknown_payload_pointer: z.string().nullable(),
    parse_warnings: z.array(z.string()),
    tool_result_summary: ToolResultSummarySchema.nullable().optional(),
    metadata: z
      .object({
        files_touched: z.array(z.string()).optional(),
        commands: z.array(z.string()).optional(),
        exit_codes: z.array(z.number().int()).optional(),
        model: z.string().optional(),
        tool_name: z.string().optional(),
        is_error: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type Event = z.infer<typeof EventSchema>;

export const TaskTypeSchema = z.enum([
  "code",
  "research",
  "doc",
  "release",
  "review",
  "debug",
  "design",
  "ops",
  "unknown",
]);
export const OutcomeSchema = z.enum([
  "success",
  "failure",
  "partial",
  "unknown",
]);
export const PrivacyClassSchema = z.enum([
  "normal",
  "sensitive",
  "secret",
  "client_data",
  "no_export",
]);
export const BoundaryReasonSchema = z.enum([
  "task_switch",
  "explicit_user_reset",
  "file_context_change",
  "time_gap",
  "compact_boundary",
  "tool_burst_end",
  "final_summary",
  "model_inferred",
]);

export const EpisodeSchema = z
  .object({
    id: z.string().uuid(),
    source: SourceSchema,
    project_redacted: z.string(),
    time_range: z.tuple([z.string().datetime(), z.string().datetime()]),
    user_goal: z.string(),
    task_type: TaskTypeSchema,
    outcome: OutcomeSchema,
    event_ids: z.array(z.string()),
    privacy_class: PrivacyClassSchema,
    schema_version: z.string(),
    parent_session_id: z.string(),
    parent_episode_id: z.string().nullable(),
    boundary_reason: BoundaryReasonSchema,
    segmenter_version: z.string(),
    segmentation_confidence: z.enum(["high", "medium", "low"]),
    segment_warnings: z.array(z.string()),
    manual_override: z.boolean().default(false),
  })
  .strict();
export type Episode = z.infer<typeof EpisodeSchema>;

export const EvidenceTypeSchema = z.enum([
  "explicit",
  "correction",
  "repeated_pattern",
  "tool_outcome",
  "inferred",
]);
export const EvidenceRoleSchema = z.enum([
  "supporting",
  "counter",
  "failure",
  "override",
]);
export const SourceAuthoritySchema = z.enum([
  "user_explicit",
  "user_correction",
  "assistant_inferred",
  "tool_outcome",
  "external_content",
]);

export const LocalEvidenceRecordSchema = z
  .object({
    schema_version: z.string(),
    evidence_id: z.string().uuid(),
    source: SourceSchema,
    session_id: z.string(),
    event_ids: z.array(z.string()),
    episode_id: z.string().optional(),
    timestamp: z.string().datetime(),
    excerpt_redacted: z.string().max(200),
    evidence_type: EvidenceTypeSchema,
    evidence_role: EvidenceRoleSchema,
    from_correction: z.boolean(),
    cross_project: z.boolean(),
    source_authority: SourceAuthoritySchema,
    raw_pointer: z.string(),
    raw_hash: z.string(),
    excerpt_policy: z.enum(["full", "redacted", "summary_only", "none"]),
    can_export_excerpt: z.boolean(),
    redaction_version: z.string(),
    dedupe_hash: z.string(),
    prev_row_hash: z.string().nullable(),
    row_hash: z.string(),
  })
  .strict();
export type LocalEvidenceRecord = z.infer<typeof LocalEvidenceRecordSchema>;

export const EvidenceItemSchema = LocalEvidenceRecordSchema;
export type EvidenceItem = LocalEvidenceRecord;

export const ExportEvidenceRecordSchema = z
  .object({
    schema_version: z.string(),
    evidence_id: z.string().uuid(),
    source: SourceSchema,
    source_snapshot_id: z.string(),
    evidence_type: EvidenceTypeSchema,
    evidence_role: EvidenceRoleSchema,
    source_authority: SourceAuthoritySchema,
    from_correction: z.boolean(),
    cross_project: z.boolean(),
    exported_excerpt: z.string().nullable(),
    excerpt_policy: z.enum(["redacted", "summary_only", "none"]),
    redaction_version: z.string(),
    path_hash: z.string(),
    dedupe_hash: z.string(),
    prev_row_hash: z.string().nullable(),
    row_hash: z.string(),
  })
  .strict();
export type ExportEvidenceRecord = z.infer<typeof ExportEvidenceRecordSchema>;

export const ScoringSchema = z
  .object({
    confidence_score: z.number().min(0).max(1),
    impact_score: z.number().min(0).max(1),
    risk_score: z.number().min(0).max(1),
    export_priority: z.number().min(0).max(1),
    factors: z
      .object({
        explicitness: z.number().min(0).max(1).optional(),
        repetition: z.number().min(0).max(1).optional(),
        recency: z.number().min(0).max(1).optional(),
        cross_project: z.number().min(0).max(1).optional(),
        cross_tool: z.number().min(0).max(1).optional(),
        correction: z.number().min(0).max(1).optional(),
        consistency: z.number().min(0).max(1).optional(),
        scope_clarity: z.number().min(0).max(1).optional(),
        outcome: z.number().min(0).max(1).optional(),
      })
      .strict()
      .optional(),
    scoring_version: z.string(),
    scored_at: z.string().datetime(),
  })
  .strict();
export type Scoring = z.infer<typeof ScoringSchema>;

export const CardKindSchema = z.enum([
  "user_profile",
  "preference",
  "anti_preference",
  "workflow",
  "quality_gate",
  "project_rule",
  "skill_candidate",
  "episodic",
  "environment_fact",
  "safety_rule",
]);

export const ScopeSchema = z
  .object({
    level: z.enum([
      "global",
      "tool",
      "project",
      "repo",
      "directory",
      "task_type",
    ]),
    target: z.string().nullable(),
  })
  .strict()
  .superRefine((scope, ctx) => {
    if (scope.level === "global" && scope.target !== null) {
      ctx.addIssue({
        code: "custom",
        message: "global scope target must be null",
      });
    }
    if (
      scope.level !== "global" &&
      (scope.target === null || scope.target.length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        message: "non-global scope must have a target",
      });
    }
  });

export const AutomationLevelSchema = z.enum([
  "L0",
  "L1",
  "L2",
  "L3",
  "L4",
  "L5",
]);
export const CarrierSchema = z.enum([
  "claude_md",
  "agents_md",
  "skill",
  "hook",
  "policy",
  "project_file",
  "references",
  "none",
]);
export const EvidenceStrengthSchema = z.enum([
  "source_backed",
  "inferred",
  "weak",
]);
export const StabilitySchema = z.enum([
  "stable",
  "evolving",
  "transient",
  "deprecated",
]);
export const LifecycleStatusSchema = z.enum([
  "discovered",
  "draft",
  "eval_pending",
  "evaluating",
  "review_pending",
  "approved",
  "active",
  "superseded",
  "rolled_back",
  "muted",
  "deprecated",
  "archived",
  "rejected",
  "project_only",
  "sensitive_hold",
]);
export type LifecycleStatus = z.infer<typeof LifecycleStatusSchema>;

export const LifecycleSchema = z
  .object({
    valid_from: z.string().datetime(),
    valid_to: z.string().datetime().nullable(),
    first_seen: z.string().datetime(),
    last_seen: z.string().datetime(),
    created_at: z.string().datetime(),
    invalidated_at: z.string().datetime().nullable(),
    status: LifecycleStatusSchema,
    superseded_by_id: z.string().nullable(),
    reviewer_id: z.string().nullable(),
    reviewed_at: z.string().datetime().nullable(),
    eval_run_id: z.string().nullable(),
    rationale: z.string().nullable(),
  })
  .strict();

export const ExportsSchema = z
  .object({
    claude_md: z.boolean().default(false),
    agents_md: z.boolean().default(false),
    agent_skill: z.boolean().default(false),
    hook: z.boolean().default(false),
    mcp_memory: z.boolean().default(false),
    openclaw: z.boolean().default(false),
    hermes: z.boolean().default(false),
    markdown_kb: z.boolean().default(false),
  })
  .strict();

export const WorkflowCardSchema = z
  .object({
    id: z.string(),
    schema_version: z.string(),
    kind: CardKindSchema,
    profile_id: z.string(),
    source_snapshot_id: z.string(),
    scan_profile_id: z.string(),
    extractor_version: z.string(),
    prompt_version: z.string().nullable(),
    model: z.string().nullable(),
    input_hash: z.string(),
    artifact_version: z.number().int().positive(),
    scope: ScopeSchema,
    statement: z.string(),
    trigger: z.array(z.string()),
    preconditions: z.array(z.string()),
    steps: z.array(z.string()),
    postconditions: z.array(z.string()),
    fallback: z.array(z.string()),
    not_applicable: z.array(z.string()),
    condition: z.string().nullable(),
    action: z.string().nullable(),
    evidence_strength: EvidenceStrengthSchema,
    content_hash: z.string(),
    stability: StabilitySchema,
    sensitivity: SensitivitySchema,
    lifecycle: LifecycleSchema,
    evidence: z.array(EvidenceItemSchema),
    conflicts_with: z.array(z.string()),
    scoring: ScoringSchema.optional(),
    automation_level: AutomationLevelSchema,
    recommended_carrier: CarrierSchema,
    carrier_rationale: z.string(),
    exports: ExportsSchema,
    review: z
      .object({
        note: z.string().optional(),
      })
      .strict(),
  })
  .strict()
  .superRefine((card, ctx) => {
    if (card.lifecycle.status === "active" && !card.scoring) {
      ctx.addIssue({
        code: "custom",
        message: "active cards must have scoring",
      });
    }
    if (card.lifecycle.status === "approved" && !card.lifecycle.reviewer_id) {
      ctx.addIssue({
        code: "custom",
        message: "approved cards must have reviewer_id",
      });
    }
    if (card.evidence_strength === "weak" && card.exports.agent_skill) {
      ctx.addIssue({
        code: "custom",
        message: "weak evidence cards cannot default-export as skills",
      });
    }
  });
export type WorkflowCard = z.infer<typeof WorkflowCardSchema>;

export const ReviewStateSchema = z.enum([
  "draft",
  "review_pending",
  "approved",
  "published",
  "archived",
]);
export const PrivacyModeSchema = z.enum([
  "hash_only",
  "redacted_snippet",
  "local_summary",
  "no_evidence_export",
]);
export type PrivacyMode = z.infer<typeof PrivacyModeSchema>;
export const InstallTargetSchema = z.enum([
  "claude",
  "codex",
  "openclaw",
  "hermes",
]);
export const InstallStatusSchema = z.enum([
  "not_exported",
  "draft",
  "canary",
  "active",
  "stable",
  "stale",
  "conflict",
  "rolled_back",
]);
export const HookTrustStatusSchema = z.enum([
  "pending_trust",
  "trusted_shadow",
  "active",
]);

export const WorkflowPackManifestSchema = z
  .object({
    schema_version: z.string(),
    version: z.string(),
    pack_id: z.string(),
    generated_at: z.string().datetime(),
    generator: z.string(),
    source_snapshots: z.array(
      z
        .object({
          id: z.string(),
          source: SourceSchema,
          path_hash: z.string(),
          date_range: z.tuple([z.string().datetime(), z.string().datetime()]),
          session_count: z.number().int().nonnegative(),
          extractor_version: z.string(),
        })
        .strict(),
    ),
    workflow_cards: z.array(z.string()),
    skills: z.array(z.string()),
    policies: z.array(z.string()),
    evidence_ledger: z.string(),
    review_state: ReviewStateSchema,
    reviewer_id: z.string().nullable(),
    reviewed_at: z.string().datetime().nullable(),
    permissions: z
      .object({
        export_to_cloud: z.boolean().default(false),
        share_evidence: z.boolean().default(false),
        allow_host_cli: z.boolean().default(false),
        privacy_mode: PrivacyModeSchema.default("redacted_snippet"),
      })
      .strict()
      .optional(),
    install_matrix: z
      .record(
        z.string(),
        z.partialRecord(InstallTargetSchema, InstallStatusSchema),
      )
      .optional(),
    hook_trust: z
      .record(
        z.string(),
        z.partialRecord(InstallTargetSchema, HookTrustStatusSchema),
      )
      .optional(),
  })
  .strict();
export type WorkflowPackManifest = z.infer<typeof WorkflowPackManifestSchema>;

export const RuntimeFeedbackEventSchema = z
  .object({
    schema_version: z.string(),
    event_id: z.string().uuid(),
    card_id: z.string(),
    episode_ref: z.string().nullable(),
    workflow_triggered: z.boolean(),
    trigger_mode: z.enum(["suggest", "auto_plan", "apply", "block"]),
    user_overrode: z.boolean(),
    user_correction_after: z.boolean(),
    false_positive: z.boolean(),
    tests_evidence_present: z.boolean(),
    real_device_test_claimed: z.boolean(),
    final_user_feedback: z.enum(["accepted", "rejected", "edited", "ignored"]),
    recorded_at: z.string().datetime(),
  })
  .strict();
export type RuntimeFeedbackEvent = z.infer<typeof RuntimeFeedbackEventSchema>;

export const VerifiabilitySchema = z.enum([
  "text_checkable",
  "tool_checkable",
  "environment_checkable",
  "manual_attestation",
  "not_machine_verifiable",
]);
export const GateSemanticsSchema = z.enum([
  "pre_action_block",
  "post_action_feedback",
  "final_response_continue",
  "manual_review_required",
]);
export const EnforcementStrengthSchema = z.enum([
  "advisory",
  "guardrail",
  "enforceable",
]);

export const PolicySchema = z
  .object({
    id: z.string(),
    kind: z.literal("quality_gate"),
    statement: z.string(),
    condition: z.string(),
    action: z.string(),
    required_evidence: z.array(z.string()),
    failure_action: z.enum(["block", "warn", "ask_user", "lower_confidence"]),
    fallback_message: z.string(),
    verifiability: VerifiabilitySchema,
    gate_semantics: GateSemanticsSchema,
    enforcement_strength: EnforcementStrengthSchema,
    platform_impl: z
      .object({
        claude_code: z.string().optional(),
        codex: z.string().optional(),
        openclaw: z.string().optional(),
        hermes: z.string().optional(),
      })
      .strict()
      .optional(),
    hook_safety: z
      .object({
        has_test_fixture: z.literal(true),
        timeout_ms: z.number().int().positive(),
        fail_strategy: z.enum(["fail_open", "fail_closed"]),
        has_rollback_script: z.literal(true),
        has_disable_switch: z.literal(true),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((policy, ctx) => {
    const blocking =
      policy.gate_semantics === "pre_action_block" ||
      policy.failure_action === "block" ||
      policy.enforcement_strength === "enforceable";
    if (blocking && !policy.hook_safety) {
      ctx.addIssue({
        code: "custom",
        message: "blocking/enforceable quality gates require hook_safety",
      });
    }
    if (
      policy.gate_semantics === "pre_action_block" &&
      policy.verifiability !== "tool_checkable"
    ) {
      ctx.addIssue({
        code: "custom",
        message: "pre_action_block requires tool_checkable verifiability",
      });
    }
  });
export type Policy = z.infer<typeof PolicySchema>;

export const SkillImprovementProposalSchema = z
  .object({
    proposal_id: z.string().uuid(),
    base_card_id: z.string(),
    base_version: z.string(),
    proposed_changes: z.record(z.string(), z.unknown()),
    rationale: z.string(),
    supporting_evidence_ids: z.array(z.string()),
    proposer: z.enum(["user", "system"]),
    proposal_status: z.enum(["pending", "accepted", "rejected", "merged"]),
    created_at: z.string().datetime(),
  })
  .strict();
