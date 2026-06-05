import {
  assertNoActiveBlockingHookInPublicCompile,
  estimateCardCost,
  type WorkflowCard,
} from "@octoperson/core";
import { findExportLeakage } from "@octoperson/redaction";

export type LintSeverity = "error" | "warning";

export interface LintIssue {
  code: string;
  severity: LintSeverity;
  message: string;
  cardId?: string;
}

export interface LintResult {
  ok: boolean;
  issues: LintIssue[];
}

export function lintWorkflowCards(
  cards: WorkflowCard[],
  options: { publicMvp?: boolean } = {},
): LintResult {
  const issues: LintIssue[] = [];
  try {
    assertNoActiveBlockingHookInPublicCompile(cards);
  } catch (error) {
    issues.push({
      code: "active_blocking_hook",
      severity: "error",
      message:
        error instanceof Error
          ? error.message
          : "active blocking hook is not allowed",
    });
  }

  for (const card of cards) {
    if (card.evidence.length === 0) {
      issues.push({
        code: "missing_evidence",
        severity: "error",
        message: "card has no evidence",
        cardId: card.id,
      });
    }
    if (card.sensitivity !== "low" && hasAnyExport(card)) {
      issues.push({
        code: "sensitive_export",
        severity: "error",
        message: "sensitive card cannot be exported by default",
        cardId: card.id,
      });
    }
    if (card.evidence_strength === "weak" && card.exports.agent_skill) {
      issues.push({
        code: "weak_skill_export",
        severity: "error",
        message: "weak evidence cannot become a skill export",
        cardId: card.id,
      });
    }
    if (card.conflicts_with.length > 0 && hasAnyExport(card)) {
      issues.push({
        code: "conflict_export",
        severity: "error",
        message: "conflicting cards require review before export",
        cardId: card.id,
      });
    }
    if (card.lifecycle.status === "rejected" && hasAnyExport(card)) {
      issues.push({
        code: "rejected_card_export",
        severity: "error",
        message: "rejected cards must have all exports disabled",
        cardId: card.id,
      });
    }
    if (options.publicMvp && (card.exports.openclaw || card.exports.hermes)) {
      issues.push({
        code: "private_target_in_public",
        severity: "error",
        message: "Public MVP cannot export OpenClaw/Hermes bits",
        cardId: card.id,
      });
    }
    if (
      card.scope.level === "global" &&
      card.evidence.every((item) => !item.cross_project)
    ) {
      issues.push({
        code: "global_scope_weakness",
        severity: "warning",
        message: "global scope has no cross-project evidence",
        cardId: card.id,
      });
    }
    if (
      estimateCardCost(card) > 12_000 &&
      (card.exports.claude_md || card.exports.agents_md)
    ) {
      issues.push({
        code: "inline_budget_exceeded",
        severity: "warning",
        message: "large card should be exported as skill/reference",
        cardId: card.id,
      });
    }
    if (card.exports.hook && card.automation_level === "L5") {
      issues.push({
        code: "hook_release_gate_required",
        severity: "error",
        message: "L5 hook requires Phase 14 release gate before active export",
        cardId: card.id,
      });
    }
  }

  return { ok: issues.every((issue) => issue.severity !== "error"), issues };
}

export function lintExportText(text: string): LintResult {
  const leakage = findExportLeakage(text);
  const issues = leakage.map((item) => ({
    code: "export_leakage",
    severity: "error" as const,
    message: `export contains ${item.reason} leakage`,
  }));
  return { ok: issues.length === 0, issues };
}

function hasAnyExport(card: WorkflowCard): boolean {
  return Object.values(card.exports).some(Boolean);
}
