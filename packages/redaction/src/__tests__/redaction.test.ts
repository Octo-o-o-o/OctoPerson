import type { LocalEvidenceRecord } from "@octoperson/core";
import { describe, expect, it } from "vitest";
import {
  assertNoExportLeakage,
  deepScanAndRedactText,
  findExportLeakage,
  toExportEvidenceRecord,
} from "../deepScan.js";

describe("Phase 3 deep redaction", () => {
  it("redacts synthetic secrets, env lines, emails, and private paths", () => {
    const result = deepScanAndRedactText(`
OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwxyz123456
email test@example.com
path /Users/example/.codex/auth.json
workspace ~/WorkSpace/Vibe2Test/SKILL.md
`);
    expect(result.text).toContain("<REDACTED:env_line>");
    expect(result.text).toContain("<REDACTED:email>");
    expect(result.text).toContain("<REDACTED:private_path>");
    expect(result.highRisk).toBe(true);
  });

  it("detects project-prefixed OpenAI keys in export leakage checks", () => {
    expect(
      findExportLeakage(
        "OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz1234567890",
      ),
    ).toEqual([
      expect.objectContaining({
        reason: expect.stringContaining("secret token"),
      }),
    ]);
    expect(findExportLeakage("~/WorkSpace/Vibe2Test/SKILL.md")).toEqual([
      expect.objectContaining({ reason: "private path" }),
    ]);
  });

  it("flags Windows and Linux home paths as export leakage", () => {
    expect(findExportLeakage("C:\\Users\\bob\\secret.md")).toEqual([
      expect.objectContaining({ reason: "private path" }),
    ]);
    expect(findExportLeakage("/home/carol/private/report.md")).toEqual([
      expect.objectContaining({ reason: "private path" }),
    ]);
  });

  it("detects export leakage and projects local evidence into strict export evidence", () => {
    expect(
      findExportLeakage({
        evidence: { raw_pointer: "~/.claude/projects/x.jsonl#byte:1" },
      }),
    ).toEqual([
      expect.objectContaining({ reason: "local-only field" }),
      expect.objectContaining({ reason: "private path" }),
    ]);
    const exported = toExportEvidenceRecord(
      {
        schema_version: "1.0",
        evidence_id: "00000000-0000-4000-8000-000000000010",
        source: "claude_code",
        session_id: "s1",
        event_ids: ["e1"],
        episode_id: "ep1",
        timestamp: "2026-06-04T00:00:00Z",
        excerpt_redacted: "先给方案再实施",
        evidence_type: "correction",
        evidence_role: "supporting",
        from_correction: true,
        cross_project: true,
        source_authority: "user_correction",
        raw_pointer: "/Users/example/.claude/projects/session.jsonl#byte:1",
        raw_hash: "sha256:raw",
        excerpt_policy: "redacted",
        can_export_excerpt: true,
        redaction_version: "redaction-v1",
        dedupe_hash: "sha256:dedupe",
        prev_row_hash: null,
        row_hash: "sha256:row",
      },
      "snapshot-1",
    );
    expect(exported).toMatchObject({
      exported_excerpt: "先给方案再实施",
      path_hash: expect.stringMatching(/^sha256:/),
    });
    expect(() => assertNoExportLeakage(exported)).not.toThrow();
  });

  it("caps the exported excerpt according to privacy_mode", () => {
    const local: LocalEvidenceRecord = {
      schema_version: "1.0",
      evidence_id: "00000000-0000-4000-8000-000000000011",
      source: "claude_code",
      session_id: "s1",
      event_ids: ["e1"],
      episode_id: "ep1",
      timestamp: "2026-06-04T00:00:00Z",
      excerpt_redacted: "先给方案再实施",
      evidence_type: "correction",
      evidence_role: "supporting",
      from_correction: true,
      cross_project: true,
      source_authority: "user_correction",
      raw_pointer: "/Users/example/.claude/projects/session.jsonl#byte:1",
      raw_hash: "sha256:raw",
      excerpt_policy: "redacted",
      can_export_excerpt: true,
      redaction_version: "redaction-v1",
      dedupe_hash: "sha256:dedupe",
      prev_row_hash: null,
      row_hash: "sha256:row",
    };
    // redacted_snippet (default) ships the redacted excerpt.
    expect(toExportEvidenceRecord(local, "snapshot-1")).toMatchObject({
      exported_excerpt: "先给方案再实施",
      excerpt_policy: "redacted",
    });
    // hash_only strips the excerpt entirely, leaving only structural hashes.
    expect(
      toExportEvidenceRecord(local, "snapshot-1", "hash_only"),
    ).toMatchObject({ exported_excerpt: null, excerpt_policy: "none" });
    // local_summary withholds the verbatim excerpt but marks summary_only.
    expect(
      toExportEvidenceRecord(local, "snapshot-1", "local_summary"),
    ).toMatchObject({ exported_excerpt: null, excerpt_policy: "summary_only" });
    // no_evidence_export strips at the record level too.
    expect(
      toExportEvidenceRecord(local, "snapshot-1", "no_evidence_export"),
    ).toMatchObject({ exported_excerpt: null, excerpt_policy: "none" });
  });
});
