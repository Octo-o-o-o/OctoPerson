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
    migrated.scoring = computeScoring({
      explicitness: migrated.confidence,
      repetition: 0,
      correction: 0,
      consistency: 1,
      scope_clarity: 1,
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
