import {
  applyReviewDecision,
  extractRuleSignalCandidates,
} from "@octoperson/core";
import { describe, expect, it } from "vitest";

import {
  hermesDistributionExcludes,
  renderHermesDistributionDraft,
} from "../index.js";

describe("Phase 13 Hermes exporter", () => {
  it("renders budgeted distribution draft with mandatory excludes", () => {
    let id = 0;
    const [card] = extractRuleSignalCandidates(
      [],
      [
        {
          id: "00000000-0000-4000-8000-000000000001",
          source: "hermes",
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
          content_redacted: "复杂任务请先给方案，调研必须有来源。",
          raw_pointer: "hermes:memory",
          sensitivity: "low",
          schema_version: "1.0",
          raw_type: "memory",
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
    );
    if (!card) throw new Error("expected card");
    const reviewed = applyReviewDecision(card, {
      cardId: card.id,
      action: "accept",
      reviewerId: "local-user",
      reviewedAt: "2026-06-04T00:01:00Z",
    });
    const draft = renderHermesDistributionDraft([reviewed], "pack-test");

    expect(draft.user.length).toBeLessThanOrEqual(1375);
    expect(draft.memory.length).toBeLessThanOrEqual(2200);
    for (const item of hermesDistributionExcludes) {
      expect(draft.distribution).toContain(`- ${item}`);
    }
    expect(draft.distribution).toContain("advisory text only");
  });
});
