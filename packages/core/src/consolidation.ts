import type { WorkflowCard } from "./schemas.js";

export function consolidateCandidates(
  candidates: WorkflowCard[],
): WorkflowCard[] {
  const byHash = new Map<string, WorkflowCard>();
  for (const candidate of candidates) {
    const existing = byHash.get(candidate.content_hash);
    if (!existing) {
      byHash.set(candidate.content_hash, candidate);
      continue;
    }
    byHash.set(candidate.content_hash, {
      ...existing,
      evidence: dedupeEvidence([...existing.evidence, ...candidate.evidence]),
      evidence_strength:
        existing.evidence_strength === "source_backed" ||
        candidate.evidence_strength === "source_backed"
          ? "source_backed"
          : existing.evidence_strength,
      scoring:
        (candidate.scoring?.export_priority ?? 0) >
        (existing.scoring?.export_priority ?? 0)
          ? candidate.scoring
          : existing.scoring,
    });
  }
  return detectConflicts([...byHash.values()]);
}

function dedupeEvidence(
  evidence: WorkflowCard["evidence"],
): WorkflowCard["evidence"] {
  const seen = new Set<string>();
  return evidence.filter((item) => {
    if (seen.has(item.dedupe_hash)) return false;
    seen.add(item.dedupe_hash);
    return true;
  });
}

function detectConflicts(cards: WorkflowCard[]): WorkflowCard[] {
  return cards.map((card) => {
    const conflicts = cards
      .filter((other) => other.id !== card.id)
      .filter((other) => hasConflict(card, other))
      .map((other) => other.id);
    return conflicts.length > 0
      ? {
          ...card,
          conflicts_with: [...new Set([...card.conflicts_with, ...conflicts])],
        }
      : card;
  });
}

function hasConflict(left: WorkflowCard, right: WorkflowCard): boolean {
  const leftOverride = left.evidence.some(
    (item) => item.evidence_role === "override",
  );
  const rightOverride = right.evidence.some(
    (item) => item.evidence_role === "override",
  );
  return (
    left.scope.level === right.scope.level &&
    left.scope.target === right.scope.target &&
    leftOverride !== rightOverride
  );
}
