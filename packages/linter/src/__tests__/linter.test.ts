import {
  applyCarrierStrategy,
  applyReviewDecision,
  extractRuleSignalCandidates,
} from "@octoperson/core";
import { describe, expect, it } from "vitest";

import { lintExportText, lintWorkflowCards } from "../index.js";

function makeCard() {
  let id = 0;
  const [card] = applyCarrierStrategy(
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
          content_redacted: "复杂任务请先给方案。调研必须有来源。",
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
  if (!card) throw new Error("expected card");
  return applyReviewDecision(card, {
    cardId: card.id,
    action: "accept",
    reviewerId: "local-user",
    reviewedAt: "2026-06-04T00:01:00Z",
  });
}

describe("Phase 8 linter", () => {
  it("allows reviewed public cards and rejects private target bits in Public MVP", () => {
    const card = makeCard();
    expect(lintWorkflowCards([card], { publicMvp: true }).ok).toBe(true);
    expect(
      lintWorkflowCards(
        [{ ...card, exports: { ...card.exports, hermes: true } }],
        { publicMvp: true },
      ).ok,
    ).toBe(false);
  });

  it("detects export leakage", () => {
    expect(lintExportText("safe redacted content").ok).toBe(true);
    expect(
      lintExportText(
        "OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz1234567890",
      ).ok,
    ).toBe(false);
  });
});
