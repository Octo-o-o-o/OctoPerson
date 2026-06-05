import type {
  BehaviorDiff,
  ReviewProposal,
  WorkflowCard,
} from "@octoperson/core";

export interface ReviewQueueSummary {
  total: number;
  byStatus: Record<string, number>;
  byCarrier: Record<string, number>;
  risky: string[];
}

export function summarizeReviewQueue(
  cards: WorkflowCard[],
): ReviewQueueSummary {
  return {
    total: cards.length,
    byStatus: countBy(cards, (card) => card.lifecycle.status),
    byCarrier: countBy(cards, (card) => card.recommended_carrier),
    risky: cards
      .filter(
        (card) =>
          card.sensitivity !== "low" ||
          card.conflicts_with.length > 0 ||
          card.automation_level === "L5",
      )
      .map((card) => card.id),
  };
}

export function renderReviewPanel(cards: WorkflowCard[]): string {
  const summary = summarizeReviewQueue(cards);
  const lines = [
    "# OctoPerson Review Queue",
    "",
    `Total: ${summary.total}`,
    `Status: ${formatCounts(summary.byStatus)}`,
    `Carrier: ${formatCounts(summary.byCarrier)}`,
    "",
  ];
  for (const card of cards) {
    lines.push(`## ${card.id}`);
    lines.push(`- status: ${card.lifecycle.status}`);
    lines.push(`- kind: ${card.kind}`);
    lines.push(`- carrier: ${card.recommended_carrier}`);
    lines.push(`- automation: ${card.automation_level}`);
    lines.push(
      `- confidence: ${card.scoring?.confidence_score.toFixed(2) ?? "n/a"}`,
    );
    lines.push(`- statement: ${card.statement}`);
    lines.push(`- evidence: ${card.evidence.length}`);
    if (card.conflicts_with.length > 0) {
      lines.push(`- conflicts: ${card.conflicts_with.join(", ")}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

export function renderProposalDiff(proposal: ReviewProposal): string {
  return [
    `card: ${proposal.before.id}`,
    `valid: ${proposal.validation.ok}`,
    `issues: ${proposal.validation.issues.join("; ") || "none"}`,
    `behavior: ${formatBehaviorDiff(proposal.diff)}`,
    `before: ${proposal.before.statement}`,
    `after: ${proposal.afterPreview.statement}`,
  ].join("\n");
}

function countBy(
  cards: WorkflowCard[],
  key: (card: WorkflowCard) => string,
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const card of cards) {
    const value = key(card);
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

function formatCounts(counts: Record<string, number>): string {
  return Object.entries(counts)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, count]) => `${key}=${count}`)
    .join(", ");
}

function formatBehaviorDiff(diff: BehaviorDiff): string {
  return [
    `trigger_changes=${diff.triggerChanges}`,
    `automation_changed=${diff.automationChanged}`,
    `scope_expanded=${diff.scopeExpanded}`,
    `became_gate=${diff.becameGate}`,
    `target_exports_changed=${diff.targetExportsChanged.join("|") || "none"}`,
  ].join(", ");
}
