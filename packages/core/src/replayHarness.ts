import {
  type ReplayEvalReport,
  type ReplayMetricName,
  runReplayEval,
} from "./eval.js";
import { appendRuntimeFeedback, type FeedbackLogEntry } from "./feedback.js";
import type { RuntimeFeedbackEvent, WorkflowCard } from "./schemas.js";

export const replayBaselineNames = [
  "no_assets",
  "existing_claude_agents",
  "handwritten_rules",
  "octoperson_pack",
] as const;

export type ReplayBaselineName = (typeof replayBaselineNames)[number];

export interface ReplaySuiteReport {
  generatedAt: string;
  reports: Record<ReplayBaselineName, ReplayEvalReport>;
}

export function runReplaySuite(options: {
  generatedAt: string;
  cards: WorkflowCard[];
  feedbackLog?: FeedbackLogEntry[];
  baselines?: Partial<
    Record<ReplayBaselineName, Partial<Record<ReplayMetricName, number>>>
  >;
}): ReplaySuiteReport {
  const baselines = options.baselines ?? defaultBaselines();
  const reports = Object.fromEntries(
    replayBaselineNames.map((name) => {
      const baseline = baselines[name];
      const input = {
        runId: `replay-${name}`,
        generatedAt: options.generatedAt,
        cards: options.cards,
        feedbackLog: options.feedbackLog ?? [],
      };
      return [
        name,
        baseline === undefined
          ? runReplayEval(input)
          : runReplayEval({ ...input, baseline }),
      ];
    }),
  ) as Record<ReplayBaselineName, ReplayEvalReport>;
  return { generatedAt: options.generatedAt, reports };
}

export function buildShadowFeedbackLog(options: {
  cards: WorkflowCard[];
  generatedAt: string;
  createUuid: () => string;
  falsePositiveCardIds?: Set<string>;
  /**
   * Card ids whose hook is trusted (trusted_shadow/active). A hook that the user has
   * not trusted does not run, so it must not appear in shadow/eval (docs/05 §3, P1-3).
   * Default: no hooks trusted → every hook card is excluded from the shadow log.
   */
  trustedHookCardIds?: Set<string>;
}): FeedbackLogEntry[] {
  let log: FeedbackLogEntry[] = [];
  for (const card of options.cards) {
    if (card.exports.hook && !options.trustedHookCardIds?.has(card.id)) {
      // Untrusted hook: never ran, so it generates no shadow feedback.
      continue;
    }
    const event: RuntimeFeedbackEvent = {
      schema_version: "1.0",
      event_id: options.createUuid(),
      card_id: card.id,
      episode_ref: null,
      workflow_triggered: true,
      trigger_mode: card.exports.hook ? "block" : "suggest",
      user_overrode: false,
      user_correction_after: false,
      false_positive: options.falsePositiveCardIds?.has(card.id) ?? false,
      tests_evidence_present:
        card.statement.toLowerCase().includes("test") ||
        card.statement.includes("测试"),
      real_device_test_claimed: false,
      final_user_feedback: "accepted",
      recorded_at: options.generatedAt,
    };
    log = appendRuntimeFeedback(log, event);
  }
  return log;
}

function defaultBaselines(): Record<
  ReplayBaselineName,
  Partial<Record<ReplayMetricName, number>>
> {
  return {
    no_assets: {
      plan_before_action: 0.2,
      evidence_cited: 0.2,
      file_link_present: 0.2,
      tests_truthfully_reported: 0.2,
      user_correction_needed: 0.5,
      trigger_precision: 0.5,
    },
    existing_claude_agents: {
      plan_before_action: 0.45,
      evidence_cited: 0.35,
      file_link_present: 0.35,
      tests_truthfully_reported: 0.4,
      user_correction_needed: 0.35,
      trigger_precision: 0.65,
    },
    handwritten_rules: {
      plan_before_action: 0.55,
      evidence_cited: 0.45,
      file_link_present: 0.45,
      tests_truthfully_reported: 0.45,
      user_correction_needed: 0.3,
      trigger_precision: 0.7,
    },
    octoperson_pack: {
      plan_before_action: 0.6,
      evidence_cited: 0.55,
      file_link_present: 0.55,
      tests_truthfully_reported: 0.55,
      user_correction_needed: 0.25,
      trigger_precision: 0.75,
    },
  };
}
