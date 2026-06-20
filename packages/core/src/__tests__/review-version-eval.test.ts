import { describe, expect, it } from "vitest";
import { extractRuleSignalCandidates } from "../extraction.js";
import {
  appendRuntimeFeedback,
  applyCarrierStrategy,
  applyReviewDecision,
  createWorkflowPackManifest,
  evaluateHookReleaseGate,
  importMarkdownColdStart,
  promoteInstallStatus,
  runReplayEval,
} from "../index.js";

function makeCards() {
  let id = 0;
  return extractRuleSignalCandidates(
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
          "Please plan first, cite sources, include file links, and report tests truthfully.",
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
  );
}

describe("Phase 7-10 core governance", () => {
  it("proposes and applies review decisions without persisting derived review.status", () => {
    const [card] = makeCards();
    if (!card) throw new Error("expected extracted card");

    const reviewed = applyReviewDecision(card, {
      cardId: card.id,
      action: "accept",
      reviewerId: "local-user",
      reviewedAt: "2026-06-04T00:01:00Z",
      note: "accepted from fixture review",
    });

    expect(reviewed.lifecycle.status).toBe("approved");
    expect(reviewed.review).toEqual({ note: "accepted from fixture review" });
    expect("status" in reviewed.review).toBe(false);
  });

  it("builds install matrix and supports channel promotion", () => {
    const cards = applyCarrierStrategy(makeCards()).map((card) =>
      applyReviewDecision(card, {
        cardId: card.id,
        action: "accept",
        reviewerId: "local-user",
        reviewedAt: "2026-06-04T00:01:00Z",
      }),
    );
    const manifest = createWorkflowPackManifest(cards, {
      packId: "pack-test",
      version: "0.1.0",
      generatedAt: "2026-06-04T00:02:00Z",
      generator: "octoperson-test",
      sourceSnapshotId: "snapshot-1",
      source: "codex",
      sourcePathHash: "local",
      extractorVersion: "rules-v1",
      reviewerId: "local-user",
      reviewedAt: "2026-06-04T00:01:00Z",
    });

    expect(manifest.install_matrix?.[cards[0]?.id ?? ""]?.claude).toBe("draft");
    expect(promoteInstallStatus("canary")).toBe("active");
  });

  it("threads privacy_mode into the pack manifest permissions", () => {
    const cards = makeCards();
    const base = {
      packId: "pack-test",
      version: "0.1.0",
      generatedAt: "2026-06-04T00:02:00Z",
      generator: "octoperson-test",
      sourceSnapshotId: "snapshot-1",
      source: "codex" as const,
      sourcePathHash: "local",
      extractorVersion: "rules-v1",
    };
    // No flag → default redacted_snippet; an explicit CLI mode is carried through.
    expect(
      createWorkflowPackManifest(cards, base).permissions?.privacy_mode,
    ).toBe("redacted_snippet");
    expect(
      createWorkflowPackManifest(cards, {
        ...base,
        privacyMode: "no_evidence_export",
      }).permissions?.privacy_mode,
    ).toBe("no_evidence_export");
  });

  it("records runtime feedback through the single event contract and runs replay metrics", () => {
    const [card] = makeCards();
    if (!card) throw new Error("expected extracted card");

    const log = appendRuntimeFeedback([], {
      schema_version: "1.0",
      event_id: "00000000-0000-4000-8000-000000000099",
      card_id: card.id,
      episode_ref: "episode-1",
      workflow_triggered: true,
      trigger_mode: "suggest",
      user_overrode: false,
      user_correction_after: false,
      false_positive: false,
      tests_evidence_present: true,
      real_device_test_claimed: false,
      final_user_feedback: "accepted",
      recorded_at: "2026-06-04T00:03:00Z",
    });
    const report = runReplayEval({
      runId: "eval-1",
      generatedAt: "2026-06-04T00:04:00Z",
      cards: [card],
      feedbackLog: log,
      baseline: {
        plan_before_action: 0.4,
        evidence_cited: 0.4,
        file_link_present: 0.4,
        tests_truthfully_reported: 0.4,
      },
    });

    expect(report.improvedMetricCount).toBeGreaterThanOrEqual(3);
    expect(report.shadowFalsePositiveRate).toBe(0);
  });

  it("imports cold-start markdown as low-confidence advisory references", () => {
    let id = 0;
    const cards = importMarkdownColdStart(
      "- Always cite sources for research\n- Never claim tests passed without running them",
      {
        sourceName: "AGENTS.md",
        sourceSnapshotId: "snapshot-cold",
        scanProfileId: "cold",
        now: "2026-06-04T00:00:00Z",
        createId: () => {
          id += 1;
          return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
        },
      },
    );

    expect(cards).toHaveLength(2);
    expect(
      cards.every((card) => card.recommended_carrier === "references"),
    ).toBe(true);
    expect(
      cards.every((card) => (card.scoring?.confidence_score ?? 1) < 0.55),
    ).toBe(true);
  });

  it("keeps enforceable hooks behind release gate", () => {
    const gate = evaluateHookReleaseGate(
      {
        id: "policy-1",
        kind: "quality_gate",
        statement: "Block unsafe shell command",
        condition: "shell command is unsafe",
        action: "deny command",
        required_evidence: ["command"],
        failure_action: "block",
        fallback_message: "command denied",
        verifiability: "tool_checkable",
        gate_semantics: "pre_action_block",
        enforcement_strength: "enforceable",
        hook_safety: {
          has_test_fixture: true,
          timeout_ms: 1000,
          fail_strategy: "fail_open",
          has_rollback_script: true,
          has_disable_switch: true,
        },
      },
      {
        cardId: "card-1",
        state: "shadow",
        hasFixture: true,
        shadowFalsePositiveRate: 0.1,
        trusted: false,
      },
    );

    expect(gate.state).toBe("canary");
  });
});
