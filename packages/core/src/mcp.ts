import { appendRuntimeFeedback, type FeedbackLogEntry } from "./feedback.js";
import type {
  RuntimeFeedbackEvent,
  WorkflowCard,
  WorkflowPackManifest,
} from "./schemas.js";

export interface PersonalWorkflowMcpState {
  manifest: WorkflowPackManifest;
  cards: WorkflowCard[];
  feedbackLog: FeedbackLogEntry[];
}

export function listMcpResources(_state: PersonalWorkflowMcpState): string[] {
  return [
    "octoperson://profile",
    "octoperson://workflows",
    "octoperson://install-matrix",
    "octoperson://feedback",
  ];
}

export function readMcpResource(
  state: PersonalWorkflowMcpState,
  uri: string,
): unknown {
  switch (uri) {
    case "octoperson://profile":
      return {
        pack_id: state.manifest.pack_id,
        version: state.manifest.version,
        review_state: state.manifest.review_state,
      };
    case "octoperson://workflows":
      return state.cards.map((card) => ({
        id: card.id,
        statement: card.statement,
        trigger: card.trigger,
        carrier: card.recommended_carrier,
      }));
    case "octoperson://install-matrix":
      return state.manifest.install_matrix ?? {};
    case "octoperson://feedback":
      return state.feedbackLog.map((entry) => entry.event);
    default:
      throw new Error(`unknown MCP resource: ${uri}`);
  }
}

export function explainMcpTrigger(
  state: PersonalWorkflowMcpState,
  cardId: string,
): unknown {
  const card = state.cards.find((item) => item.id === cardId);
  if (!card) throw new Error(`unknown card: ${cardId}`);
  return {
    card_id: card.id,
    trigger: card.trigger,
    evidence: card.evidence.map((item) => ({
      evidence_id: item.evidence_id,
      type: item.evidence_type,
      role: item.evidence_role,
      excerpt_redacted: item.can_export_excerpt ? item.excerpt_redacted : null,
    })),
  };
}

export function recordMcpFeedback(
  state: PersonalWorkflowMcpState,
  event: RuntimeFeedbackEvent,
): PersonalWorkflowMcpState {
  return {
    ...state,
    feedbackLog: appendRuntimeFeedback(state.feedbackLog, event),
  };
}
