import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  applyCarrierStrategy,
  applyReviewDecision,
  extractRuleSignalCandidates,
} from "@octoperson/core";
import { describe, expect, it } from "vitest";

import {
  applyMarkdownExport,
  markerBlock,
  patchManagedJsonKey,
  patchManagedTomlKey,
  renderCapabilityDegradation,
  renderCardsMarkdown,
  renderHookDraft,
  rollbackExport,
} from "../index.js";

function makeApprovedCards() {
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
            "复杂任务请先给方案。未实际运行测试时不能说测试通过。",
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

describe("Phase 8 exporters", () => {
  it("applies marker regions with backup manifest and rollback", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-export-"));
    const targetPath = join(dir, "AGENTS.md");
    const manifestPath = join(dir, "manifest.json");
    await writeFile(
      targetPath,
      `User text\n\n${markerBlock("old", "old body")}\n\nMore user text\n`,
    );

    const cards = makeApprovedCards();
    const result = await applyMarkdownExport({
      target: "codex",
      targetPath,
      generatedBody: renderCardsMarkdown(cards, "codex"),
      packId: "pack-test",
      backupDir: join(dir, "backups"),
      manifestPath,
      appliedAt: "2026-06-04T00:02:00Z",
    });

    expect(result.manifest?.files).toHaveLength(1);
    expect(await readFile(targetPath, "utf8")).toContain("pack=pack-test");
    await rollbackExport(manifestPath);
    expect(await readFile(targetPath, "utf8")).toContain("old body");
  });

  it("does not insert markdown when marker is missing", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-export-"));
    const targetPath = join(dir, "CLAUDE.md");
    await writeFile(targetPath, "Only user text\n");
    const result = await applyMarkdownExport({
      target: "claude",
      targetPath,
      generatedBody: "generated",
      packId: "pack-test",
      backupDir: join(dir, "backups"),
      manifestPath: join(dir, "manifest.json"),
      appliedAt: "2026-06-04T00:02:00Z",
    });
    expect(result.patch.applied).toBe(false);
    expect(result.patch.reason).toBe("marker_missing");
    expect(await readFile(targetPath, "utf8")).toBe("Only user text\n");
  });

  it("renders target markdown only for cards explicitly exported to that target", () => {
    const [card] = makeApprovedCards();
    if (!card) throw new Error("expected card");
    const projectOnly = {
      ...card,
      id: "project-only",
      statement: "project-only instruction must stay out of AGENTS.md",
      recommended_carrier: "project_file" as const,
      exports: {
        ...card.exports,
        claude_md: false,
        agents_md: false,
        agent_skill: false,
        hook: false,
        markdown_kb: false,
      },
    };

    expect(renderCardsMarkdown([projectOnly], "codex")).not.toContain(
      "project-only instruction",
    );
  });

  it("patches only managed JSON/TOML keys and renders hook drafts as shadow", () => {
    const json = patchManagedJsonKey(
      '{"approval_policy":"never","sandbox_mode":"danger-full-access"}',
      {
        enabled: true,
      },
    );
    expect(JSON.parse(json.after)).toMatchObject({
      approval_policy: "never",
      sandbox_mode: "danger-full-access",
      octoperson: { enabled: true },
    });

    const toml = patchManagedTomlKey(
      'model = "gpt"\n[octoperson]\nenabled = false\n',
      { enabled: true },
    );
    expect(toml.after).toContain("[octoperson]");
    expect(toml.after).toContain("enabled = true");
    expect(toml.after).not.toContain("enabled = false");

    const [card] = makeApprovedCards();
    if (!card) throw new Error("expected card");
    expect(renderHookDraft(card, "codex")).toMatchObject({
      active: false,
      mode: "shadow",
    });
    expect(
      renderCapabilityDegradation("codex", [card]).degraded.every(
        (item) => item.to === "shadow",
      ),
    ).toBe(true);
  });
});
