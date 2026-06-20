import { assertLifecycleTransition } from "./lifecycle.js";
import {
  type LifecycleStatus,
  type WorkflowCard,
  WorkflowCardSchema,
} from "./schemas.js";

export type ReviewAction =
  | "accept"
  | "edit"
  | "reject"
  | "defer"
  | "demote"
  | "convert_to_skill"
  | "mark_sensitive"
  | "change_automation"
  | "change_carrier";

export interface ReviewDecision {
  cardId: string;
  action: ReviewAction;
  reviewerId: string;
  reviewedAt: string;
  note?: string;
  edit?: Partial<
    Pick<
      WorkflowCard,
      | "statement"
      | "trigger"
      | "preconditions"
      | "steps"
      | "postconditions"
      | "fallback"
      | "not_applicable"
      | "condition"
      | "action"
    >
  >;
  automationLevel?: WorkflowCard["automation_level"];
  carrier?: WorkflowCard["recommended_carrier"];
}

export interface BehaviorDiff {
  triggerChanges: number;
  automationChanged: boolean;
  scopeExpanded: boolean;
  becameGate: boolean;
  targetExportsChanged: string[];
}

export interface ReviewProposal {
  before: WorkflowCard;
  afterPreview: WorkflowCard;
  diff: BehaviorDiff;
  validation: {
    ok: boolean;
    issues: string[];
  };
}

export function proposeReviewDecision(
  card: WorkflowCard,
  decision: ReviewDecision,
): ReviewProposal {
  if (card.id !== decision.cardId) {
    return {
      before: card,
      afterPreview: card,
      diff: behaviorDiff(card, card),
      validation: {
        ok: false,
        issues: [`decision targets ${decision.cardId}, not ${card.id}`],
      },
    };
  }

  const afterPreview = applyDecisionPreview(card, decision);
  const parse = WorkflowCardSchema.safeParse(afterPreview);
  return {
    before: card,
    afterPreview,
    diff: behaviorDiff(card, afterPreview),
    validation: {
      ok: parse.success,
      issues: parse.success
        ? []
        : parse.error.issues.map((issue) => issue.message),
    },
  };
}

export function applyReviewDecision(
  card: WorkflowCard,
  decision: ReviewDecision,
): WorkflowCard {
  const proposal = proposeReviewDecision(card, decision);
  if (!proposal.validation.ok) {
    throw new Error(
      `invalid review decision: ${proposal.validation.issues.join("; ")}`,
    );
  }
  return proposal.afterPreview;
}

export function applyReviewDecisions(
  cards: WorkflowCard[],
  decisions: ReviewDecision[],
): WorkflowCard[] {
  const byId = new Map(
    decisions.map((decision) => [decision.cardId, decision]),
  );
  return cards.map((card) => {
    const decision = byId.get(card.id);
    return decision ? applyReviewDecision(card, decision) : card;
  });
}

function applyDecisionPreview(
  card: WorkflowCard,
  decision: ReviewDecision,
): WorkflowCard {
  const review = decision.note ? { note: decision.note } : card.review;
  const from = card.lifecycle.status;
  // Validate every status change against the lifecycle state machine. No-ops
  // (from === to) are allowed; illegal jumps (e.g. archived→approved) throw.
  const transition = (
    to: LifecycleStatus,
    extra?: Partial<WorkflowCard["lifecycle"]>,
  ): WorkflowCard["lifecycle"] => {
    if (to !== from) assertLifecycleTransition(from, to);
    return {
      ...card.lifecycle,
      reviewer_id: decision.reviewerId,
      reviewed_at: decision.reviewedAt,
      status: to,
      ...extra,
    };
  };

  switch (decision.action) {
    case "accept":
      return { ...card, lifecycle: transition("approved"), review };
    case "edit":
      return {
        ...card,
        ...decision.edit,
        lifecycle: transition("approved", {
          rationale: decision.note ?? card.lifecycle.rationale,
        }),
        review,
      };
    case "reject":
      return {
        ...card,
        exports: disableExports(card),
        lifecycle: transition("rejected"),
        recommended_carrier: "none",
        carrier_rationale: "rejected in review",
        review,
      };
    case "defer":
      // Conflict / uncertain cards park in review_pending for a human instead of a
      // terminal reject (POST_PUSH §3.2): the card stays alive in the review queue.
      // Exports are held off until a reviewer resolves the conflict.
      return {
        ...card,
        exports: disableExports(card),
        lifecycle: transition(from === "draft" ? "review_pending" : from),
        review,
      };
    case "demote":
      return { ...card, lifecycle: transition("project_only"), review };
    case "convert_to_skill":
      return {
        ...card,
        kind: "skill_candidate",
        recommended_carrier: "skill",
        carrier_rationale: "converted to skill in review",
        exports: {
          ...card.exports,
          claude_md: true,
          agents_md: true,
          agent_skill: true,
        },
        lifecycle: transition("approved"),
        review,
      };
    case "mark_sensitive":
      return {
        ...card,
        sensitivity: "high",
        exports: disableExports(card),
        lifecycle: transition("sensitive_hold"),
        recommended_carrier: "none",
        carrier_rationale: "held locally after sensitivity review",
        review,
      };
    case "change_automation":
      return {
        ...card,
        automation_level: decision.automationLevel ?? card.automation_level,
        lifecycle: transition(from === "draft" ? "review_pending" : from),
        review,
      };
    case "change_carrier":
      return {
        ...card,
        recommended_carrier: decision.carrier ?? card.recommended_carrier,
        carrier_rationale: "carrier changed in review",
        lifecycle: transition(from === "draft" ? "review_pending" : from),
        review,
      };
    default:
      return card;
  }
}

function disableExports(card: WorkflowCard): WorkflowCard["exports"] {
  return Object.fromEntries(
    Object.keys(card.exports).map((key) => [key, false]),
  ) as WorkflowCard["exports"];
}

function behaviorDiff(before: WorkflowCard, after: WorkflowCard): BehaviorDiff {
  return {
    triggerChanges: symmetricDiffCount(before.trigger, after.trigger),
    automationChanged: before.automation_level !== after.automation_level,
    scopeExpanded: scopeRank(after.scope.level) > scopeRank(before.scope.level),
    becameGate: before.kind !== "quality_gate" && after.kind === "quality_gate",
    targetExportsChanged: exportKeys(before).filter(
      (key) => before.exports[key] !== after.exports[key],
    ),
  };
}

function symmetricDiffCount(left: string[], right: string[]): number {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  let count = 0;
  for (const item of leftSet) {
    if (!rightSet.has(item)) count += 1;
  }
  for (const item of rightSet) {
    if (!leftSet.has(item)) count += 1;
  }
  return count;
}

function scopeRank(scope: WorkflowCard["scope"]["level"]): number {
  const ranks: Record<WorkflowCard["scope"]["level"], number> = {
    directory: 1,
    repo: 2,
    project: 3,
    task_type: 4,
    tool: 5,
    global: 6,
  };
  return ranks[scope];
}

function exportKeys(card: WorkflowCard): Array<keyof WorkflowCard["exports"]> {
  return Object.keys(card.exports) as Array<keyof WorkflowCard["exports"]>;
}
