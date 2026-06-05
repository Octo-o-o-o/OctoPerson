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
  if (left.scope.level !== right.scope.level) return false;
  if (left.scope.target !== right.scope.target) return false;
  if (!isInstructionLike(left) || !isInstructionLike(right)) return false;

  const leftNegative = isNegativeInstruction(left);
  const rightNegative = isNegativeInstruction(right);
  return leftNegative !== rightNegative && sharedKeywordCount(left, right) > 0;
}

function isInstructionLike(card: WorkflowCard): boolean {
  return card.kind === "preference" || card.kind === "anti_preference";
}

function isNegativeInstruction(card: WorkflowCard): boolean {
  return (
    card.kind === "anti_preference" ||
    /不要|别|never|avoid|do not/i.test(card.statement)
  );
}

function sharedKeywordCount(left: WorkflowCard, right: WorkflowCard): number {
  const leftKeywords = instructionKeywords(left.statement);
  const rightKeywords = instructionKeywords(right.statement);
  let count = 0;
  for (const keyword of leftKeywords) {
    if (rightKeywords.has(keyword)) count += 1;
  }
  return count;
}

function instructionKeywords(statement: string): Set<string> {
  const known = [
    "方案",
    "计划",
    "测试",
    "构建",
    "来源",
    "调研",
    "路径",
    "链接",
    "真机",
    "部署",
    "review",
    "code-simplifier",
    "OpenClaw",
    "Codex",
    "Claude",
  ];
  return new Set(
    known.filter((keyword) =>
      statement.toLowerCase().includes(keyword.toLowerCase()),
    ),
  );
}
