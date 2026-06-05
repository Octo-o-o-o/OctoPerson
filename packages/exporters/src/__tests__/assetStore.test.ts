import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  applyCarrierStrategy,
  applyReviewDecision,
  createWorkflowPackManifest,
  extractRuleSignalCandidates,
  promoteManifestTarget,
  updateInstallMatrix,
} from "@octoperson/core";
import { describe, expect, it } from "vitest";

import { writeWorkflowPackAssets } from "../assetStore.js";

function makeCards() {
  let id = 0;
  return applyCarrierStrategy(
    extractRuleSignalCandidates(
      [],
      [
        {
          id: "00000000-0000-4000-8000-000000000001",
          source: "claude_code",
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

describe("Phase 9 asset store", () => {
  it("writes canonical workflow-pack.yaml, cards, evidence, and install matrix channels", async () => {
    const cards = makeCards();
    const manifest = createWorkflowPackManifest(cards, {
      packId: "pack-test",
      version: "0.1.0",
      generatedAt: "2026-06-04T00:02:00Z",
      generator: "octoperson-test",
      sourceSnapshotId: "snapshot-1",
      source: "claude_code",
      sourcePathHash: "local",
      extractorVersion: "rules-v1",
      reviewerId: "local-user",
      reviewedAt: "2026-06-04T00:01:00Z",
    });
    const promoted = promoteManifestTarget(
      updateInstallMatrix(
        manifest,
        cards[0]?.id ?? "missing",
        "claude",
        "draft",
      ),
      cards[0]?.id ?? "missing",
      "claude",
    );

    expect(promoted.install_matrix?.[cards[0]?.id ?? ""]?.claude).toBe(
      "canary",
    );

    const rootDir = await mkdtemp(join(tmpdir(), "octoperson-assets-"));
    const result = await writeWorkflowPackAssets({
      rootDir,
      manifest: promoted,
      cards,
      sourceSnapshotId: "snapshot-1",
    });

    expect(result.gitCommitted).toBe(false);
    expect(
      await readFile(join(result.packDir, "workflow-pack.yaml"), "utf8"),
    ).toContain("pack_id: pack-test");
    expect(
      await readFile(
        join(result.packDir, "evidence", "export-evidence.jsonl"),
        "utf8",
      ),
    ).not.toContain("raw_pointer");
  });
});
