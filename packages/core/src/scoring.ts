import type { Scoring, Sensitivity } from "./schemas.js";

export interface ScoringInput {
  explicitness?: number;
  repetition?: number;
  recency?: number;
  cross_project?: number;
  cross_tool?: number;
  correction?: number;
  consistency?: number;
  scope_clarity?: number;
  repeat_reduction?: number;
  outcome_rate?: number;
  scope_breadth?: number;
  trigger_false_positive_rate?: number;
  scope_overreach_penalty?: number;
  enforcement_side_effect?: number;
  sensitivity?: Sensitivity;
  scoring_version?: string;
  scored_at: string;
}

const confidenceWeights = {
  explicitness: 0.16,
  repetition: 0.13,
  recency: 0.1,
  cross_project: 0.11,
  cross_tool: 0.08,
  correction: 0.24,
  consistency: 0.1,
  scope_clarity: 0.08,
};

const impactWeights = {
  repeat_reduction: 0.5,
  outcome_rate: 0.25,
  scope_breadth: 0.25,
};

const sensitivityPenalty: Record<Sensitivity, number> = {
  low: 0,
  medium: 0.08,
  high: 0.18,
  secret: 0.4,
};

export function computeScoring(input: ScoringInput): Scoring {
  const confidence_score = weightedAverage(input, confidenceWeights);
  const impact_score = weightedAverage(input, impactWeights);
  const risk_score = clamp01(
    (input.trigger_false_positive_rate ?? 0) * 0.45 +
      (input.scope_overreach_penalty ?? 0) * 0.35 +
      (input.enforcement_side_effect ?? 0) * 0.2,
  );
  const export_priority = clamp01(
    confidence_score * 0.55 +
      impact_score * 0.35 -
      risk_score * 0.25 -
      sensitivityPenalty[input.sensitivity ?? "low"],
  );
  return {
    confidence_score,
    impact_score,
    risk_score,
    export_priority,
    factors: {
      explicitness: input.explicitness,
      repetition: input.repetition,
      recency: input.recency,
      cross_project: input.cross_project,
      cross_tool: input.cross_tool,
      correction: input.correction,
      consistency: input.consistency,
      scope_clarity: input.scope_clarity,
      outcome: input.outcome_rate,
    },
    scoring_version: input.scoring_version ?? "weighted-additive-v1",
    scored_at: input.scored_at,
  };
}

function weightedAverage(
  input: ScoringInput,
  weights: Record<string, number>,
): number {
  let total = 0;
  for (const [key, weight] of Object.entries(weights)) {
    const value = input[key as keyof ScoringInput];
    total += clamp01(typeof value === "number" ? value : 0) * weight;
  }
  return clamp01(total);
}

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, Number(value.toFixed(6))));
}
