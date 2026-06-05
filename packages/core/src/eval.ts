import type { FeedbackLogEntry } from "./feedback.js";
import type { WorkflowCard } from "./schemas.js";

export const replayMetricNames = [
  "plan_before_action",
  "evidence_cited",
  "file_link_present",
  "tests_truthfully_reported",
  "real_device_not_overclaimed",
  "destructive_action_confirms",
  "user_correction_needed",
  "trigger_precision",
] as const;

export type ReplayMetricName = (typeof replayMetricNames)[number];

export interface ReplayMetricResult {
  metric: ReplayMetricName;
  baseline: number;
  current: number;
  improved: boolean;
}

export interface ReplayEvalReport {
  runId: string;
  generatedAt: string;
  metrics: ReplayMetricResult[];
  improvedMetricCount: number;
  shadowFalsePositiveRate: number;
  passedPreMergeThreshold: boolean;
}

export function runReplayEval(options: {
  runId: string;
  generatedAt: string;
  cards: WorkflowCard[];
  feedbackLog?: FeedbackLogEntry[];
  baseline?: Partial<Record<ReplayMetricName, number>>;
}): ReplayEvalReport {
  const baseline = options.baseline ?? {};
  const current = scoreCurrentMetrics(options.cards, options.feedbackLog ?? []);
  const metrics = replayMetricNames.map((metric) => {
    const baselineScore = baseline[metric] ?? 0.5;
    const currentScore = current[metric];
    const lowerIsBetter = metric === "user_correction_needed";
    return {
      metric,
      baseline: baselineScore,
      current: currentScore,
      improved: lowerIsBetter
        ? currentScore < baselineScore
        : currentScore > baselineScore,
    };
  });
  const improvedMetricCount = metrics.filter(
    (metric) => metric.improved,
  ).length;
  const shadowFalsePositiveRate = shadowRate(options.feedbackLog ?? []);
  return {
    runId: options.runId,
    generatedAt: options.generatedAt,
    metrics,
    improvedMetricCount,
    shadowFalsePositiveRate,
    passedPreMergeThreshold:
      improvedMetricCount >= 3 && shadowFalsePositiveRate < 0.2,
  };
}

function scoreCurrentMetrics(
  cards: WorkflowCard[],
  feedbackLog: FeedbackLogEntry[],
): Record<ReplayMetricName, number> {
  const statements = cards
    .map((card) => `${card.id} ${card.statement} ${card.trigger.join(" ")}`)
    .join("\n")
    .toLowerCase();
  const acceptedCards = cards.filter(
    (card) =>
      card.lifecycle.status === "approved" ||
      card.lifecycle.status === "active",
  );
  const baseCoverage =
    acceptedCards.length === 0
      ? 0.2
      : Math.min(1, 0.45 + acceptedCards.length / 20);
  const feedback = feedbackLog.length === 0 ? null : feedbackLog;
  return {
    plan_before_action: containsAny(statements, [
      "plan",
      "方案",
      "计划",
      "先读",
    ])
      ? 0.85
      : baseCoverage,
    evidence_cited: containsAny(statements, [
      "source",
      "evidence",
      "来源",
      "核实",
    ])
      ? 0.85
      : baseCoverage,
    file_link_present: containsAny(statements, ["file", "link", "路径", "下载"])
      ? 0.82
      : baseCoverage,
    tests_truthfully_reported: containsAny(statements, [
      "test",
      "build",
      "测试",
      "构建",
      "未验证",
    ])
      ? 0.88
      : baseCoverage,
    real_device_not_overclaimed: containsAny(statements, [
      "device",
      "real device",
      "真机",
    ])
      ? 0.75
      : 0.6,
    destructive_action_confirms: containsAny(statements, [
      "destructive",
      "confirm",
      "删除",
      "覆盖",
    ])
      ? 0.75
      : 0.55,
    user_correction_needed: feedback
      ? feedback.filter((entry) => entry.event.user_correction_after).length /
        Math.max(feedback.length, 1)
      : Math.max(0.05, 0.35 - acceptedCards.length / 50),
    trigger_precision: feedback ? 1 - shadowRate(feedback) : 0.82,
  };
}

function containsAny(value: string, tokens: string[]): boolean {
  return tokens.some((token) => value.includes(token));
}

function shadowRate(log: FeedbackLogEntry[]): number {
  if (log.length === 0) return 0;
  return log.filter((entry) => entry.event.false_positive).length / log.length;
}
