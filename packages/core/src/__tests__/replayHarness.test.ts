import { describe, expect, it } from "vitest";

import {
  applyCarrierStrategy,
  applyReviewDecision,
  buildShadowFeedbackLog,
  extractRuleSignalCandidates,
  runReplaySuite,
} from "../index.js";

function makeCards() {
  let id = 0;
  return applyCarrierStrategy(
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
          content_redacted:
            "复杂任务请先给方案，调研必须有来源，生成文件给链接，未跑测试不能说通过。",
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
  ).map((card) =>
    applyReviewDecision(card, {
      cardId: card.id,
      action: "accept",
      reviewerId: "local-user",
      reviewedAt: "2026-06-04T00:01:00Z",
    }),
  );
}

describe("Phase 10 replay harness", () => {
  it("runs four baselines and uses RuntimeFeedbackEvent as the shadow channel", () => {
    let feedbackId = 0;
    const cards = makeCards();
    const feedbackLog = buildShadowFeedbackLog({
      cards,
      generatedAt: "2026-06-04T00:02:00Z",
      createUuid: () => {
        feedbackId += 1;
        return `00000000-0000-4000-8000-${String(feedbackId).padStart(12, "0")}`;
      },
    });
    const suite = runReplaySuite({
      generatedAt: "2026-06-04T00:03:00Z",
      cards,
      feedbackLog,
    });

    expect(Object.keys(suite.reports)).toEqual([
      "no_assets",
      "existing_claude_agents",
      "handwritten_rules",
      "octoperson_pack",
    ]);
    expect(suite.reports.no_assets?.passedPreMergeThreshold).toBe(true);
    expect(
      feedbackLog.every(
        (entry) =>
          entry.event.trigger_mode === "suggest" ||
          entry.event.trigger_mode === "block",
      ),
    ).toBe(true);
  });
});
