import { sha256 } from "./hash.js";
import type {
  Episode,
  Event,
  LocalEvidenceRecord,
  WorkflowCard,
} from "./schemas.js";
import { computeScoring } from "./scoring.js";

export interface ExtractionOptions {
  sourceSnapshotId: string;
  scanProfileId: string;
  extractorVersion: string;
  now: string;
  createId: () => string;
  /** Optional sink for candidates the mint gate skipped (observability; see distill-gate.json). */
  recordMintSkip?: (skip: MintGateSkip) => void;
}

export interface MintGateSkip {
  statement: string;
  occurrences: number;
  distinctSessions: number;
  distinctProjects: number;
  reason: string;
}

export interface MintGateDecision {
  mint: boolean;
  reason: string;
}

interface PatternDefinition {
  id: string;
  kind: WorkflowCard["kind"];
  statement: string;
  trigger: string[];
  preconditions: string[];
  steps: string[];
  postconditions: string[];
  fallback: string[];
  not_applicable: string[];
  condition: string | null;
  action: string | null;
  match: RegExp;
  carrierHint: WorkflowCard["recommended_carrier"];
  automationLevel: WorkflowCard["automation_level"];
}

const patterns: PatternDefinition[] = [
  {
    id: "plan_then_implement",
    kind: "workflow",
    statement: "复杂任务先输出方案和实施计划，用户确认后再执行",
    trigger: ["多文件代码修改", "架构调整", "重构", "打包发布"],
    preconditions: ["已读取相关文件、上下文和 diff"],
    steps: [
      "先输出方案",
      "列实施计划和验证方式",
      "等待用户确认",
      "执行",
      "总结测试和未验证项",
    ],
    postconditions: ["最终回复包含改动、测试/构建结果、未验证项"],
    fallback: ["上下文不足时先说明缺口，不臆测"],
    not_applicable: ["简单翻译", "一句话文案修改", "用户明确要求直接执行"],
    condition: null,
    action: null,
    match: /先.*(方案|计划)|不要直接|完整阅读|仔细思考/,
    carrierHint: "skill",
    automationLevel: "L2",
  },
  {
    id: "research_with_sources",
    kind: "quality_gate",
    statement: "调研和公开事实必须给可验证来源，不能把未核实内容写成事实",
    trigger: ["调研", "最新信息", "公开资料", "竞品分析"],
    preconditions: ["需要引用外部事实或最新信息"],
    steps: ["检索来源", "区分官方/第三方/推断", "列出来源列表"],
    postconditions: ["关键结论带来源，未核实内容明确标注"],
    fallback: ["无法核实时标注未核实"],
    not_applicable: ["纯本地代码阅读"],
    condition: "输出调研事实",
    action: "附来源并标注未核实项",
    match: /来源|调研|联网|最新|核实|不要编/,
    carrierHint: "skill",
    automationLevel: "L2",
  },
  {
    id: "truthful_test_reporting",
    kind: "quality_gate",
    statement: "未实际运行测试/构建时，不得声称测试或构建已通过",
    trigger: ["代码改动完成", "最终总结", "测试/构建声明"],
    preconditions: ["需要报告验证结果"],
    steps: [
      "检查 tool_result_summary",
      "只报告实际运行过的命令",
      "明确未验证项",
    ],
    postconditions: ["最终回复如实说明测试、构建、失败命令、未验证项"],
    fallback: ["无法验证时写明未运行"],
    not_applicable: ["无需验证的纯文案"],
    condition: "最终回复包含测试/构建结论",
    action: "必须和工具执行证据一致",
    match: /测试|构建|build|test|没验证|未验证|不能说通过/,
    carrierHint: "hook",
    automationLevel: "L3",
  },
  {
    id: "file_link_present",
    kind: "quality_gate",
    statement: "生成文件后，最终回复必须给出可访问的文件路径或下载链接",
    trigger: ["生成文件", "导出报告", "写入文档"],
    preconditions: ["有 files_created 或文件写入证据"],
    steps: ["记录生成路径", "在最终回复中列出路径/链接"],
    postconditions: ["用户能直接找到文件"],
    fallback: ["文件未生成时说明失败原因"],
    not_applicable: ["没有生成任何文件"],
    condition: "生成了文件",
    action: "最终回复列路径或链接",
    match: /下载链接|文件路径|生成文件|给.*链接|download/,
    carrierHint: "hook",
    automationLevel: "L2",
  },
];

const noisePatterns = [
  /"type"\s*:\s*"image"/i,
  /\bbase64\b/i,
  /\biVBOR[A-Za-z0-9+/=]*/i,
  /\/9j\//,
  /\bmedia_type\b/i,
  /<cu_window_hints>/i,
  /The user is pointing at/i,
  /^\s*Run:\s*```?bash/i,
  /\bAskUserQuestion\b/,
  /\bnode\s+["<].*?\bsetup\b.*?--json/i,
];

export function extractRuleSignalCandidates(
  episodes: Episode[],
  events: Event[],
  options: ExtractionOptions,
): WorkflowCard[] {
  const candidates: WorkflowCard[] = [];
  const fixedPatternEventIds = new Set<string>();
  for (const pattern of patterns) {
    const matchedEvents = events.filter(
      (event) =>
        event.event_type === "user_message" &&
        pattern.match.test(event.content_redacted) &&
        event.sensitivity !== "secret",
    );
    if (matchedEvents.length === 0) continue;
    for (const event of matchedEvents) fixedPatternEventIds.add(event.id);
    const crossProject =
      new Set(matchedEvents.map((event) => event.project_path_hash)).size > 1;
    const evidence = matchedEvents
      .slice(0, 10)
      .map((event, index) =>
        evidenceFromEvent(event, options, index, crossProject),
      );
    const episodeIds = new Set(
      episodes
        .filter((episode) =>
          episode.event_ids.some((id) =>
            matchedEvents.some((event) => event.id === id),
          ),
        )
        .map((episode) => episode.id),
    );
    const fromCorrection = matchedEvents.some((event) =>
      /不对|不是|不要|应该|必须|每次/.test(event.content_redacted),
    );
    const scoring = computeScoring({
      explicitness: fromCorrection ? 0.9 : 0.65,
      repetition: Math.min(1, matchedEvents.length / 5),
      recency: 0.8,
      cross_project: crossProject ? 1 : 0.2,
      cross_tool:
        new Set(matchedEvents.map((event) => event.source)).size > 1 ? 1 : 0.2,
      correction: fromCorrection ? 1 : 0.3,
      consistency: 0.8,
      scope_clarity: crossProject ? 0.8 : 0.6,
      repeat_reduction: Math.min(1, matchedEvents.length / 6),
      outcome_rate: estimateOutcomeRate(episodes, episodeIds),
      scope_breadth: crossProject ? 0.8 : 0.3,
      trigger_false_positive_rate: pattern.carrierHint === "hook" ? 0.25 : 0.15,
      scope_overreach_penalty: crossProject ? 0.1 : 0.25,
      enforcement_side_effect: pattern.carrierHint === "hook" ? 0.25 : 0.05,
      sensitivity: "low",
      scored_at: options.now,
    });
    const scope = crossProject
      ? { level: "global" as const, target: null }
      : {
          level: "project" as const,
          target: matchedEvents[0]?.project_path_hash ?? "unknown",
        };
    candidates.push({
      id: pattern.id,
      schema_version: "1.0",
      kind: pattern.kind,
      profile_id: "default",
      source_snapshot_id: options.sourceSnapshotId,
      scan_profile_id: options.scanProfileId,
      extractor_version: options.extractorVersion,
      prompt_version: null,
      model: null,
      input_hash: sha256(matchedEvents.map((event) => event.id).join("|")),
      artifact_version: 1,
      scope,
      statement: pattern.statement,
      trigger: pattern.trigger,
      preconditions: pattern.preconditions,
      steps: pattern.steps,
      postconditions: pattern.postconditions,
      fallback: pattern.fallback,
      not_applicable: pattern.not_applicable,
      condition: pattern.condition,
      action: pattern.action,
      evidence_strength:
        matchedEvents.length >= 2 ? "source_backed" : "inferred",
      content_hash: sha256(`${pattern.id}:${pattern.statement}`),
      stability:
        matchedEvents.length >= 3 || crossProject ? "stable" : "evolving",
      // Fixed pattern cards are generic workflow assertions. Sensitive evidence
      // downgrades excerpt exportability per evidence row, but should not make
      // the generic card itself sensitive unless a secret event slipped through.
      sensitivity: "low",
      lifecycle: {
        valid_from: matchedEvents[0]?.timestamp ?? options.now,
        valid_to: null,
        first_seen: matchedEvents[0]?.timestamp ?? options.now,
        last_seen: matchedEvents.at(-1)?.timestamp ?? options.now,
        created_at: options.now,
        invalidated_at: null,
        status: "draft",
        superseded_by_id: null,
        reviewer_id: null,
        reviewed_at: null,
        eval_run_id: null,
        rationale: "rules signal extraction",
      },
      evidence,
      conflicts_with: [],
      scoring,
      automation_level: pattern.automationLevel,
      recommended_carrier: pattern.carrierHint,
      carrier_rationale: "规则信号命中；Phase 6 可按使用形态重新路由",
      exports: {
        claude_md: false,
        agents_md: false,
        agent_skill: false,
        hook: false,
        mcp_memory: false,
        openclaw: false,
        hermes: false,
        markdown_kb: false,
      },
      review: {},
    });
  }
  return [
    ...candidates,
    ...extractExplicitInstructionCandidates(
      episodes,
      events.filter((event) => !fixedPatternEventIds.has(event.id)),
      options,
    ),
  ];
}

// One-off task phrasing: Chinese deictic markers / transient targets / "help me do X".
// These signal an instruction about a specific transient thing, not a standing preference.
// English deictics (this/that/here) are intentionally excluded — they appear in many
// standing rules ("never use this pattern") and would false-skip genuine preferences.
const oneOffTaskPattern =
  /这个|那个|这次|这里|这段|这边|此处|本次|帮我|帮忙|麻烦|顺便|先把|看一下|看下|看看|搞一下|弄一下|改一下|加一下|删一下|跑一下|刚才|上次|上面/;

function isOneOffTask(statement: string): boolean {
  return oneOffTaskPattern.test(statement);
}

// Strong standing-rule markers assert a rule applies repeatedly/unconditionally
// (每次/必须/总是…). They rescue a candidate from the one-off gate even when it also
// uses a soft action verb (跑一下/先把…): "每次提交前先把 lint 跑一下" is a durable
// preference, not a transient task. Without this, the one-off word list false-skips
// genuine standing rules that happen to be phrased with a soft action verb.
const standingRuleMarkerPattern =
  /每次|每回|必须|务必|始终|总是|任何时候|无论何时|一律|永远|always|every ?time|whenever/i;

function hasStandingRuleMarker(statement: string): boolean {
  return standingRuleMarkerPattern.test(statement);
}

// Durable signal: the same normalized statement recurs across ≥2 projects/tools, or in
// ≥3 distinct sessions. Used only to RESCUE an otherwise one-off-phrased candidate from
// being skipped — it never causes a skip, so a loose threshold can only keep more for
// human review. Distinct sessions (not raw count) so a user re-sending the same line three
// times within one conversation does not count as cross-context recurrence.
function inherentlyDurable(events: Event[]): boolean {
  const projects = new Set(events.map((event) => event.project_path_hash)).size;
  const sources = new Set(events.map((event) => event.source)).size;
  const sessions = new Set(events.map((event) => event.session_id)).size;
  return projects >= 2 || sources >= 2 || sessions >= 3;
}

/**
 * Mint gate for standalone explicit-instruction candidates (rule-signal path only).
 * Skips ONLY clear one-off task phrasing that isn't durably recurring; everything else is
 * minted as a low-confidence, human-reviewed card (conservative-toward-keeping — silently
 * dropping a real preference is worse than surfacing a borderline one). Deliberately has no
 * positive "must be a standing rule" requirement, which would false-skip soft preferences
 * (尽量/确保/记得…). Inspired by the OKF enrichment agent's mint/enrich/skip discipline.
 *
 * NOTE: the curated `patterns[]` cards do not pass through here. A future LLM-distillation
 * path (which over-produces more, not less) must apply its own gate; it is not covered by
 * placing the gate inside this rule-path function.
 */
export function evaluateInstructionMintGate(
  statement: string,
  events: Event[],
): MintGateDecision {
  if (
    isOneOffTask(statement) &&
    !hasStandingRuleMarker(statement) &&
    !inherentlyDurable(events)
  ) {
    return { mint: false, reason: "one-off task phrasing" };
  }
  return {
    mint: true,
    reason: !isOneOffTask(statement)
      ? "retained"
      : hasStandingRuleMarker(statement)
        ? "standing-rule marker despite one-off phrasing"
        : "recurring despite one-off phrasing",
  };
}

function extractExplicitInstructionCandidates(
  episodes: Episode[],
  events: Event[],
  options: ExtractionOptions,
): WorkflowCard[] {
  const instructionEvents = events.filter(
    (event) =>
      event.event_type === "user_message" &&
      event.sensitivity !== "secret" &&
      !isInstructionNoise(event.content_redacted) &&
      /(必须|不要|别|请|每次|always|never|should|must|prefer)/i.test(
        event.content_redacted,
      ),
  );
  const byStatement = new Map<string, Event[]>();
  for (const event of instructionEvents) {
    const statement = normalizeInstruction(event.content_redacted);
    if (statement.length < 12 || isInstructionNoise(statement)) continue;
    byStatement.set(statement, [...(byStatement.get(statement) ?? []), event]);
  }
  // Mint gate: drop clear one-off task requests before they become cards. Gate first,
  // then cap at 50 so the budget isn't spent on gated noise. Skips are recorded for
  // observability; the raw events stay in events.json, so nothing is truly lost.
  const minted: Array<[string, Event[]]> = [];
  for (const [statement, matchedEvents] of byStatement) {
    const decision = evaluateInstructionMintGate(statement, matchedEvents);
    if (!decision.mint) {
      options.recordMintSkip?.({
        statement,
        occurrences: matchedEvents.length,
        // distinct counts make distill-gate.json self-explanatory: a skip is justified
        // when these stay below the rescue thresholds (≥2 projects / ≥3 sessions).
        distinctSessions: new Set(
          matchedEvents.map((event) => event.session_id),
        ).size,
        distinctProjects: new Set(
          matchedEvents.map((event) => event.project_path_hash),
        ).size,
        reason: decision.reason,
      });
      continue;
    }
    minted.push([statement, matchedEvents]);
  }
  return minted
    .slice(0, 50)
    .map(([statement, matchedEvents]) =>
      buildInstructionCandidate(statement, matchedEvents, episodes, options),
    );
}

function buildInstructionCandidate(
  statement: string,
  matchedEvents: Event[],
  episodes: Episode[],
  options: ExtractionOptions,
): WorkflowCard {
  const crossProject =
    new Set(matchedEvents.map((event) => event.project_path_hash)).size > 1;
  const evidence = matchedEvents
    .slice(0, 5)
    .map((event, index) =>
      evidenceFromEvent(event, options, index, crossProject),
    );
  const episodeIds = new Set(
    episodes
      .filter((episode) =>
        episode.event_ids.some((id) =>
          matchedEvents.some((event) => event.id === id),
        ),
      )
      .map((episode) => episode.id),
  );
  const isNegative = /(不要|别|never|avoid)/i.test(statement);
  return {
    id: `instruction_${sha256(statement).slice(0, 16)}`,
    schema_version: "1.0",
    kind: isNegative ? "anti_preference" : "preference",
    profile_id: "default",
    source_snapshot_id: options.sourceSnapshotId,
    scan_profile_id: options.scanProfileId,
    extractor_version: options.extractorVersion,
    prompt_version: null,
    model: null,
    input_hash: sha256(matchedEvents.map((event) => event.id).join("|")),
    artifact_version: 1,
    scope: crossProject
      ? { level: "global", target: null }
      : {
          level: "project",
          target: matchedEvents[0]?.project_path_hash ?? "unknown",
        },
    statement,
    trigger: [statement.slice(0, 80)],
    preconditions: [],
    steps: [statement],
    postconditions: [],
    fallback: [
      "If the instruction conflicts with newer explicit user guidance, ask for review.",
    ],
    not_applicable: [],
    condition: null,
    action: null,
    evidence_strength: matchedEvents.length >= 2 ? "source_backed" : "inferred",
    content_hash: sha256(`instruction:${statement}`),
    stability:
      matchedEvents.length >= 2 || crossProject ? "stable" : "evolving",
    sensitivity: highestEventSensitivity(matchedEvents),
    lifecycle: {
      valid_from: matchedEvents[0]?.timestamp ?? options.now,
      valid_to: null,
      first_seen: matchedEvents[0]?.timestamp ?? options.now,
      last_seen: matchedEvents.at(-1)?.timestamp ?? options.now,
      created_at: options.now,
      invalidated_at: null,
      status: "draft",
      superseded_by_id: null,
      reviewer_id: null,
      reviewed_at: null,
      eval_run_id: null,
      rationale: "explicit instruction rule extraction",
    },
    evidence,
    conflicts_with: [],
    scoring: computeScoring({
      explicitness: 0.7,
      repetition: Math.min(1, matchedEvents.length / 4),
      recency: 0.7,
      cross_project: crossProject ? 0.8 : 0.2,
      cross_tool:
        new Set(matchedEvents.map((event) => event.source)).size > 1
          ? 0.8
          : 0.2,
      correction: /(必须|不要|never|must)/i.test(statement) ? 0.7 : 0.4,
      consistency: 0.6,
      scope_clarity: crossProject ? 0.7 : 0.5,
      repeat_reduction: Math.min(1, matchedEvents.length / 5),
      outcome_rate: estimateOutcomeRate(episodes, episodeIds),
      scope_breadth: crossProject ? 0.7 : 0.3,
      trigger_false_positive_rate: 0.25,
      scope_overreach_penalty: crossProject ? 0.15 : 0.2,
      enforcement_side_effect: 0.05,
      sensitivity: "low",
      scored_at: options.now,
    }),
    automation_level: "L1",
    recommended_carrier: "references",
    carrier_rationale:
      "explicit instruction extracted as low-risk advisory reference",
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

function normalizeInstruction(text: string): string {
  return (
    text
      .replace(/\s+/g, " ")
      .split(/[。.!?\n]/)[0]
      ?.trim()
      .slice(0, 160) ?? ""
  );
}

export function isInstructionNoise(text: string): boolean {
  const normalized = text.trim();
  if (normalized.length < 12) return true;
  if (/^[\d\s:：,，.。;；\-_/]+$/.test(normalized)) return true;
  if (/^请你?再?思考一下[:：]?\s*\d+$/i.test(normalized)) return true;
  return noisePatterns.some((pattern) => pattern.test(normalized));
}

function evidenceFromEvent(
  event: Event,
  options: ExtractionOptions,
  index: number,
  crossProject: boolean,
): LocalEvidenceRecord {
  const rowBase = `${event.id}:${event.content_redacted}:${index}`;
  const isCorrection = /不要|必须|应该|不对|不是/.test(event.content_redacted);
  return {
    schema_version: "1.0",
    evidence_id: options.createId(),
    source: event.source,
    session_id: event.session_id,
    event_ids: [event.id],
    timestamp: event.timestamp,
    excerpt_redacted: event.content_redacted.slice(0, 200),
    evidence_type: isCorrection ? "correction" : "explicit",
    evidence_role: /直接改/.test(event.content_redacted)
      ? "override"
      : "supporting",
    from_correction: isCorrection,
    cross_project: crossProject,
    source_authority: isCorrection ? "user_correction" : "user_explicit",
    raw_pointer: event.raw_pointer,
    raw_hash: sha256(event.raw_pointer),
    excerpt_policy: "redacted",
    can_export_excerpt: event.sensitivity === "low",
    redaction_version: "connector-minimal-v1",
    dedupe_hash: sha256(rowBase),
    prev_row_hash: null,
    row_hash: sha256(`${rowBase}:row`),
  };
}

function estimateOutcomeRate(
  episodes: Episode[],
  episodeIds: Set<string>,
): number {
  const relevant = episodes.filter((episode) => episodeIds.has(episode.id));
  if (relevant.length === 0) return 0;
  return (
    relevant.filter((episode) => episode.outcome === "success").length /
    relevant.length
  );
}

function highestEventSensitivity(events: Event[]): Event["sensitivity"] {
  const rank: Record<Event["sensitivity"], number> = {
    low: 0,
    medium: 1,
    high: 2,
    secret: 3,
  };
  return events.reduce<Event["sensitivity"]>(
    (highest, event) =>
      rank[event.sensitivity] > rank[highest] ? event.sensitivity : highest,
    "low",
  );
}
