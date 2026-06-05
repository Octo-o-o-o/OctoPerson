import { describe, expect, it } from "vitest";

import {
  applyCarrierStrategy,
  applyReviewDecision,
  extractRuleSignalCandidates,
  type WorkflowCard,
} from "../index.js";

function makeCard(): WorkflowCard {
  let id = 0;
  const cards = applyCarrierStrategy(
    extractRuleSignalCandidates(
      [],
      [
        {
          id: "00000000-0000-4000-8000-000000000001",
          source: "codex",
          source_version: null,
          session_id: "s1",
          uuid: null,
          parent_uuid: null,
          project_path_hash: "p1",
          project_path_redacted: "<path:p1>",
          git_branch: null,
          timestamp: "2026-06-04T00:00:00Z",
          role: "user",
          event_type: "user_message",
          content_redacted: "复杂任务请先给方案，未跑测试不要说通过。",
          raw_pointer: "jsonl:p1:1",
          sensitivity: "low",
          schema_version: "1.0",
          raw_type: "user",
          unknown_payload_pointer: null,
          parse_warnings: [],
        },
      ],
      {
        sourceSnapshotId: "snapshot-1",
        scanProfileId: "default",
        extractorVersion: "rules-v1",
        now: "2026-06-04T00:00:00Z",
        createId: () => {
          id += 1;
          return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
        },
      },
    ),
  );
  const card = cards[0];
  if (!card) throw new Error("fixture produced no card");
  return card;
}

describe("lifecycle enforcement in review (P1 regression)", () => {
  it("allows the MVP draft→approved accept path", () => {
    const card = makeCard();
    expect(card.lifecycle.status).toBe("draft");
    const accepted = applyReviewDecision(card, {
      cardId: card.id,
      action: "accept",
      reviewerId: "u",
      reviewedAt: "2026-06-04T00:01:00Z",
    });
    expect(accepted.lifecycle.status).toBe("approved");
  });

  it("rejects an illegal transition (archived→approved)", () => {
    const card = makeCard();
    const archived: WorkflowCard = {
      ...card,
      lifecycle: { ...card.lifecycle, status: "archived" },
    };
    expect(() =>
      applyReviewDecision(archived, {
        cardId: card.id,
        action: "accept",
        reviewerId: "u",
        reviewedAt: "2026-06-04T00:01:00Z",
      }),
    ).toThrow(/Illegal lifecycle transition/);
  });

  it("allows marking an active card sensitive (active→sensitive_hold)", () => {
    const card = makeCard();
    const active: WorkflowCard = {
      ...card,
      lifecycle: {
        ...card.lifecycle,
        status: "active",
        reviewer_id: "u",
        reviewed_at: "2026-06-04T00:00:30Z",
      },
    };
    const held = applyReviewDecision(active, {
      cardId: card.id,
      action: "mark_sensitive",
      reviewerId: "u",
      reviewedAt: "2026-06-04T00:01:00Z",
    });
    expect(held.lifecycle.status).toBe("sensitive_hold");
  });
});
