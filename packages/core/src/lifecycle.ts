import type { LifecycleStatus } from "./schemas.js";

const allowedTransitions: Record<LifecycleStatus, LifecycleStatus[]> = {
  discovered: ["draft"],
  // MVP review compresses eval/review_pending: a human may accept/demote/hold a draft
  // directly (draft→approved/project_only/review_pending) in addition to the full path.
  draft: [
    "eval_pending",
    "review_pending",
    "approved",
    "project_only",
    "rejected",
    "sensitive_hold",
  ],
  eval_pending: ["evaluating"],
  evaluating: ["review_pending", "rejected"],
  review_pending: ["approved", "rejected", "project_only", "sensitive_hold"],
  approved: ["active", "rolled_back", "sensitive_hold"],
  // A card found sensitive after activation can still be pulled into sensitive_hold.
  active: [
    "superseded",
    "rolled_back",
    "muted",
    "deprecated",
    "sensitive_hold",
  ],
  superseded: ["archived"],
  rolled_back: ["approved", "archived"],
  muted: ["active", "deprecated"],
  deprecated: ["archived"],
  archived: [],
  rejected: ["draft"],
  project_only: ["review_pending", "approved"],
  sensitive_hold: ["review_pending", "rejected"],
};

export function canTransitionLifecycle(
  from: LifecycleStatus,
  to: LifecycleStatus,
): boolean {
  return allowedTransitions[from].includes(to);
}

export function assertLifecycleTransition(
  from: LifecycleStatus,
  to: LifecycleStatus,
): void {
  if (!canTransitionLifecycle(from, to)) {
    throw new Error(`Illegal lifecycle transition: ${from} -> ${to}`);
  }
}

export function reviewStatusProjection(
  status: LifecycleStatus,
): "pending" | "accepted" | "rejected" | "sensitive_hold" {
  if (status === "approved" || status === "active") return "accepted";
  if (status === "rejected") return "rejected";
  if (status === "sensitive_hold") return "sensitive_hold";
  return "pending";
}
