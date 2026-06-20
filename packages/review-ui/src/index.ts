import type {
  BehaviorDiff,
  ReviewProposal,
  WorkflowCard,
} from "@octoperson/core";

export interface ReviewQueueSummary {
  total: number;
  byStatus: Record<string, number>;
  byCarrier: Record<string, number>;
  byKind: Record<string, number>;
  exportable: {
    claude: number;
    codex: number;
    skill: number;
    held: number;
  };
  risky: string[];
}

export function summarizeReviewQueue(
  cards: WorkflowCard[],
): ReviewQueueSummary {
  return {
    total: cards.length,
    byStatus: countBy(cards, (card) => card.lifecycle.status),
    byCarrier: countBy(cards, (card) => card.recommended_carrier),
    byKind: countBy(cards, (card) => card.kind),
    exportable: {
      claude: cards.filter((card) => isTargetExportable(card, "claude")).length,
      codex: cards.filter((card) => isTargetExportable(card, "codex")).length,
      skill: cards.filter(
        (card) => isReviewed(card) && card.exports.agent_skill,
      ).length,
      held: cards.filter((card) => !isReviewed(card)).length,
    },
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
    `Kind: ${formatCounts(summary.byKind)}`,
    `Exportable: claude=${summary.exportable.claude}, codex=${summary.exportable.codex}, skill=${summary.exportable.skill}, held=${summary.exportable.held}`,
    "",
    "## Target Export Preview",
    "",
    `- claude: ${exportPreview(cards, "claude")}`,
    `- codex: ${exportPreview(cards, "codex")}`,
    `- skill: ${
      cards
        .filter((card) => isReviewed(card) && card.exports.agent_skill)
        .map((card) => card.id)
        .join(", ") || "none"
    }`,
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
    lines.push(`- evidence_policy: ${formatEvidencePolicy(card)}`);
    lines.push(`- export: ${formatTargetExports(card)}`);
    lines.push(`- decision: ${decisionReason(card)}`);
    if (card.conflicts_with.length > 0) {
      lines.push(`- conflicts: ${card.conflicts_with.join(", ")}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

function isReviewed(card: WorkflowCard): boolean {
  return (
    card.lifecycle.status === "approved" || card.lifecycle.status === "active"
  );
}

function isTargetExportable(
  card: WorkflowCard,
  target: "claude" | "codex",
): boolean {
  if (!isReviewed(card)) return false;
  return target === "claude" ? card.exports.claude_md : card.exports.agents_md;
}

function exportPreview(
  cards: WorkflowCard[],
  target: "claude" | "codex",
): string {
  return (
    cards
      .filter((card) => isTargetExportable(card, target))
      .map((card) => card.id)
      .join(", ") || "none"
  );
}

function formatEvidencePolicy(card: WorkflowCard): string {
  const counts = {
    excerpt: 0,
    summary_only: 0,
    none: 0,
  };
  for (const item of card.evidence) {
    if (!item.can_export_excerpt) {
      counts.none += 1;
    } else if (item.excerpt_policy === "summary_only") {
      counts.summary_only += 1;
    } else {
      counts.excerpt += 1;
    }
  }
  return `excerpt=${counts.excerpt}, summary_only=${counts.summary_only}, none=${counts.none}`;
}

function formatTargetExports(card: WorkflowCard): string {
  const targets = [
    card.exports.claude_md ? "claude_md" : "",
    card.exports.agents_md ? "agents_md" : "",
    card.exports.agent_skill ? "skill" : "",
    card.exports.hook ? "hook" : "",
  ].filter(Boolean);
  return targets.join(", ") || "none";
}

function decisionReason(card: WorkflowCard): string {
  // Prefer the reviewer's recorded note (the authoritative reason this card was held)
  // over a status-derived guess; fall back to the classification when no note exists.
  const note = card.review.note?.trim();
  if (card.sensitivity !== "low")
    return note ? `held: ${note}` : `held: sensitivity=${card.sensitivity}`;
  if (card.conflicts_with.length > 0)
    return note
      ? `held: ${note}`
      : `held: conflicts=${card.conflicts_with.length}`;
  if (!isReviewed(card))
    return note ? `held: ${note}` : `held: status=${card.lifecycle.status}`;
  if (formatTargetExports(card) === "none")
    return "approved: local/project-only, no target export";
  return "approved: target export enabled";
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
