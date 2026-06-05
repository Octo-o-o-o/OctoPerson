import { sha256 } from "./hash.js";
import type { LocalEvidenceRecord, WorkflowCard } from "./schemas.js";
import { computeScoring } from "./scoring.js";

export interface ColdStartOptions {
  sourceName: string;
  sourceSnapshotId: string;
  scanProfileId: string;
  now: string;
  createId: () => string;
}

export function importMarkdownColdStart(
  text: string,
  options: ColdStartOptions,
): WorkflowCard[] {
  const bullets = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^[-*]\s+/.test(line))
    .map((line) => line.replace(/^[-*]\s+/, "").trim())
    .filter((line) => line.length >= 12)
    .slice(0, 20);

  return bullets.map((statement, index) =>
    createColdStartCard(statement, index, options),
  );
}

function inferColdStartKind(statement: string): WorkflowCard["kind"] {
  const s = statement.toLowerCase();
  if (/\b(test|build|verify|lint|compile)\b|测试|构建|验证|编译/.test(s))
    return "quality_gate";
  if (/\b(first|then|next|step|finally)\b|先|然后|步骤|依次|最后/.test(s))
    return "workflow";
  if (/\b(never|don'?t|do not|avoid)\b|不要|不得|禁止|避免/.test(s))
    return "anti_preference";
  // A single imported guidance line is usually a preference, not a multi-step workflow.
  return "preference";
}

function createColdStartCard(
  statement: string,
  index: number,
  options: ColdStartOptions,
): WorkflowCard {
  const evidence = createColdStartEvidence(statement, index, options);
  return {
    id: `cold_${sha256(`${options.sourceName}:${index}:${statement}`).slice(0, 16)}`,
    schema_version: "1.0",
    kind: inferColdStartKind(statement),
    profile_id: "default",
    source_snapshot_id: options.sourceSnapshotId,
    scan_profile_id: options.scanProfileId,
    extractor_version: "cold-start-markdown-v1",
    prompt_version: null,
    model: null,
    input_hash: sha256(statement),
    artifact_version: 1,
    scope: { level: "global", target: null },
    statement,
    trigger: [statement.slice(0, 80)],
    preconditions: [],
    steps: [statement],
    postconditions: [],
    fallback: ["Treat imported low-data guidance as advisory until reviewed."],
    not_applicable: [],
    condition: null,
    action: null,
    evidence_strength: "weak",
    content_hash: sha256(statement),
    stability: "evolving",
    sensitivity: "low",
    lifecycle: {
      valid_from: options.now,
      valid_to: null,
      first_seen: options.now,
      last_seen: options.now,
      created_at: options.now,
      invalidated_at: null,
      status: "draft",
      superseded_by_id: null,
      reviewer_id: null,
      reviewed_at: null,
      eval_run_id: null,
      rationale: "cold-start markdown import; confidence capped until reviewed",
    },
    evidence: [evidence],
    conflicts_with: [],
    scoring: computeScoring({
      explicitness: 0.45,
      repetition: 0.1,
      recency: 0.5,
      cross_project: 0.2,
      cross_tool: 0.2,
      correction: 0,
      consistency: 0.5,
      scope_clarity: 0.4,
      repeat_reduction: 0.2,
      outcome_rate: 0.2,
      scope_breadth: 0.3,
      trigger_false_positive_rate: 0.35,
      scope_overreach_penalty: 0.3,
      enforcement_side_effect: 0.1,
      sensitivity: "low",
      scored_at: options.now,
    }),
    automation_level: "L1",
    recommended_carrier: "references",
    carrier_rationale:
      "cold-start imported guidance remains advisory until enough evidence exists",
    exports: {
      claude_md: false,
      agents_md: false,
      agent_skill: false,
      hook: false,
      mcp_memory: false,
      openclaw: false,
      hermes: false,
      markdown_kb: true,
    },
    review: {},
  };
}

function createColdStartEvidence(
  statement: string,
  index: number,
  options: ColdStartOptions,
): LocalEvidenceRecord {
  const id = options.createId();
  const rowBase = `${options.sourceName}:${index}:${statement}`;
  return {
    schema_version: "1.0",
    evidence_id: id,
    source: "repo",
    session_id: `cold-start:${sha256(options.sourceName).slice(0, 12)}`,
    event_ids: [],
    timestamp: options.now,
    excerpt_redacted: statement.slice(0, 200),
    evidence_type: "explicit",
    evidence_role: "supporting",
    from_correction: false,
    cross_project: false,
    source_authority: "user_explicit",
    raw_pointer: `markdown:${sha256(options.sourceName)}`,
    raw_hash: sha256(rowBase),
    excerpt_policy: "redacted",
    can_export_excerpt: true,
    redaction_version: "cold-start-markdown-v1",
    dedupe_hash: sha256(rowBase),
    prev_row_hash: null,
    row_hash: sha256(`${rowBase}:row`),
  };
}
