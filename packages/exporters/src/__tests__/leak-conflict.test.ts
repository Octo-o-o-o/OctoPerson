import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  applyCarrierStrategy,
  applyReviewDecision,
  extractRuleSignalCandidates,
  type WorkflowCard,
} from "@octoperson/core";
import { describe, expect, it } from "vitest";

import {
  applyMarkdownExport,
  markerBlock,
  patchMarkdownMarkerRegion,
  rollbackExport,
  toExportCard,
} from "../index.js";

function makeCardWithPrivatePointer(): WorkflowCard {
  let id = 0;
  const cards = applyCarrierStrategy(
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
          content_redacted:
            "复杂任务请先给方案。未实际运行测试时不能说测试通过。",
          // Local raw_pointer carries the real on-disk home path — must never reach the pack.
          raw_pointer: "/Users/alice/.claude/projects/-x/abcd.jsonl#byte:278",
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
  const card = cards[0];
  if (!card) throw new Error("fixture produced no card");
  return card;
}

describe("export leakage (P0-1 regression)", () => {
  it("projects card evidence so no raw_pointer or plaintext home path reaches the pack", () => {
    const card = makeCardWithPrivatePointer();
    // Sanity: the local card really does carry the leaky fields.
    expect(JSON.stringify(card)).toContain("raw_pointer");
    expect(JSON.stringify(card)).toContain("/Users/alice");

    const exported = toExportCard(card, "snapshot-1");
    const serialized = JSON.stringify(exported);
    expect(serialized).not.toContain("raw_pointer");
    expect(serialized).not.toContain("/Users/alice");
    expect(exported.evidence.length).toBeGreaterThan(0);
    for (const evidence of exported.evidence) {
      expect(evidence).not.toHaveProperty("raw_pointer");
      expect(evidence).toHaveProperty("path_hash");
    }
  });
});

describe("marker conflict detection (P0 regression)", () => {
  const packId = "pack-test";
  it("refuses to overwrite a marker region the user edited by hand", () => {
    const original = `User content\n${markerBlock(packId, "generated v1")}\nmore`;
    const first = patchMarkdownMarkerRegion(original, "generated v1", packId);
    expect(first.applied).toBe(true);

    // User hand-edits inside the markers after the last apply.
    const edited = `User content\n${markerBlock(packId, "HAND EDIT")}\nmore`;
    const conflict = patchMarkdownMarkerRegion(
      edited,
      "generated v2",
      packId,
      first.regionHashAfter, // what octoperson last wrote
    );
    expect(conflict.applied).toBe(false);
    expect(conflict.conflict).toBe(true);
    expect(conflict.reason).toBe("user_modified_marker_region");
  });

  it("still applies when the region matches what octoperson last wrote", () => {
    const original = `head\n${markerBlock(packId, "generated v1")}\ntail`;
    const first = patchMarkdownMarkerRegion(original, "generated v1", packId);
    const second = patchMarkdownMarkerRegion(
      first.after,
      "generated v2",
      packId,
      first.regionHashAfter,
    );
    expect(second.applied).toBe(true);
    expect(second.after).toContain("generated v2");
    expect(second.after.startsWith("head")).toBe(true);
    expect(second.after.trimEnd().endsWith("tail")).toBe(true);
  });
});

describe("marker rollback preserves content outside the markers (Codex fix)", () => {
  it("restores only the marker region and keeps user content added after END", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-rollback-"));
    const targetPath = join(dir, "CLAUDE.md");
    await writeFile(
      targetPath,
      `# My handwritten header\n${markerBlock("pack-x", "octoperson v1")}\n`,
    );
    const { manifest } = await applyMarkdownExport({
      target: "claude",
      targetPath,
      generatedBody: "octoperson v2",
      packId: "pack-x",
      backupDir: join(dir, "backups"),
      manifestPath: join(dir, "manifest.json"),
      appliedAt: "2026-06-05T00:00:00Z",
    });
    expect(manifest).not.toBeNull();
    // User appends NEW handwritten content after the apply, outside the markers.
    const afterApply = await readFile(targetPath, "utf8");
    await writeFile(
      targetPath,
      `${afterApply}\n## A section I wrote after applying\n`,
    );

    await rollbackExport(join(dir, "manifest.json"));
    const rolledBack = await readFile(targetPath, "utf8");
    // Marker region reverted to v1, but the new handwritten section survives.
    expect(rolledBack).toContain("octoperson v1");
    expect(rolledBack).not.toContain("octoperson v2");
    expect(rolledBack).toContain("My handwritten header");
    expect(rolledBack).toContain("A section I wrote after applying");
  });
});
