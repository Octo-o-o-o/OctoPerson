import { type WorkflowCard, WorkflowCardSchema } from "./schemas.js";
import { computeScoring } from "./scoring.js";

export function migrateWorkflowCard(input: unknown): WorkflowCard {
  const record = input as Record<string, unknown>;
  const migrated = { ...record };
  if (!migrated.scoring && typeof migrated.confidence === "number") {
    const lifecycle = (migrated.lifecycle ?? {}) as Record<string, unknown>;
    const scoredAt =
      typeof lifecycle.created_at === "string"
        ? lifecycle.created_at
        : new Date().toISOString();
    // The legacy single `confidence` scalar carries no per-factor breakdown.
    // Spread it across every confidence factor (weights sum to 1.0) so the
    // migrated confidence_score equals the old value, instead of being diluted
    // to ~0.29 by zero-filled factors. Impact/risk stay 0 — a migrated card has
    // no evidence to justify export priority.
    const legacyConfidence = migrated.confidence;
    migrated.scoring = computeScoring({
      explicitness: legacyConfidence,
      repetition: legacyConfidence,
      recency: legacyConfidence,
      cross_project: legacyConfidence,
      cross_tool: legacyConfidence,
      correction: legacyConfidence,
      consistency: legacyConfidence,
      scope_clarity: legacyConfidence,
      repeat_reduction: 0,
      outcome_rate: 0,
      scope_breadth: 0,
      sensitivity: "low",
      scoring_version: "migration-confidence-v1",
      scored_at: scoredAt,
    });
  }
  delete migrated.confidence;
  if (typeof migrated.schema_version !== "string")
    migrated.schema_version = "1.0";
  return WorkflowCardSchema.parse(migrated);
}
