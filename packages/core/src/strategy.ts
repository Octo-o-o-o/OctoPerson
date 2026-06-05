import type { WorkflowCard } from "./schemas.js";

export interface UsageShapeProfile {
  archetype: "specialist" | "generalist" | "orchestrator" | "gatekeeper";
  patternCount: number;
  toolCount: number;
  contextBudgetPressure: "low" | "medium" | "high";
}

export function inferUsageShape(cards: WorkflowCard[]): UsageShapeProfile {
  const toolCount = new Set(
    cards.flatMap((card) => card.evidence.map((item) => item.source)),
  ).size;
  const hookish = cards.filter(
    (card) =>
      card.kind === "quality_gate" || card.recommended_carrier === "hook",
  ).length;
  const archetype =
    toolCount >= 3
      ? "orchestrator"
      : hookish / Math.max(cards.length, 1) > 0.4
        ? "gatekeeper"
        : cards.length <= 5
          ? "specialist"
          : "generalist";
  return {
    archetype,
    patternCount: cards.length,
    toolCount,
    contextBudgetPressure:
      cards.length > 20 ? "high" : cards.length > 8 ? "medium" : "low",
  };
}

export function routeCarrier(
  card: WorkflowCard,
  usageShape: UsageShapeProfile,
): Pick<WorkflowCard, "recommended_carrier" | "carrier_rationale" | "exports"> {
  const hardGate =
    card.kind === "quality_gate" && card.automation_level === "L3";
  const shortStableGlobal =
    card.scope.level === "global" &&
    card.stability === "stable" &&
    card.statement.length < 140;
  const recommended_carrier = hardGate
    ? "hook"
    : card.kind === "workflow" && usageShape.archetype !== "specialist"
      ? "skill"
      : shortStableGlobal
        ? card.evidence.some((item) => item.source === "codex")
          ? "agents_md"
          : "claude_md"
        : card.scope.level === "project"
          ? "project_file"
          : "references";
  return {
    recommended_carrier,
    carrier_rationale: `usage=${usageShape.archetype}; scope=${card.scope.level}; stability=${card.stability}; minimal viable carrier selected`,
    exports: {
      claude_md:
        recommended_carrier === "claude_md" || recommended_carrier === "skill",
      agents_md:
        recommended_carrier === "agents_md" || recommended_carrier === "skill",
      agent_skill: recommended_carrier === "skill",
      hook: recommended_carrier === "hook",
      mcp_memory: false,
      openclaw: false,
      hermes: false,
      markdown_kb: recommended_carrier === "references",
    },
  };
}

export function applyCarrierStrategy(
  cards: WorkflowCard[],
  usageShape = inferUsageShape(cards),
): WorkflowCard[] {
  return cards.map((card) => ({ ...card, ...routeCarrier(card, usageShape) }));
}
