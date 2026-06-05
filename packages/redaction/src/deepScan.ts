import type {
  ExportEvidenceRecord,
  LocalEvidenceRecord,
} from "@octoperson/core";
import { ExportEvidenceRecordSchema } from "@octoperson/core";
import {
  hashPath,
  type RedactionHit,
  type RedactionResult,
  redactText,
} from "./redact.js";

export interface DeepScanResult extends RedactionResult {
  scanner: "octoperson-deep-regex-v1";
  highRisk: boolean;
}

const envLinePattern = /^\s*[A-Z][A-Z0-9_]{2,}\s*=\s*.{8,}$/gm;
const privatePathPattern =
  /(?:\/Users\/[^\s"'`]+|~\/\.(?:claude|codex|openclaw|hermes)[^\s"'`]*|~\/(?:WorkSpace|CompanySpace|Projects|Documents|Desktop|Downloads)\/[^\s"'`]*)/g;

export function deepScanAndRedactText(input: unknown): DeepScanResult {
  const base = redactText(input);
  const extraHits: RedactionHit[] = [];
  let text = base.text.replace(envLinePattern, (match) => {
    extraHits.push({ type: "env_line", valueHash: hashPath(match) });
    return "<REDACTED:env_line>";
  });
  text = text.replace(privatePathPattern, (match) => {
    extraHits.push({ type: "private_path", valueHash: hashPath(match) });
    return "<REDACTED:private_path>";
  });
  const hits = [...base.hits, ...extraHits];
  const sensitivity =
    hits.some((hit) => ["env_line", "private_path"].includes(hit.type)) &&
    base.sensitivity === "low"
      ? "medium"
      : base.sensitivity;
  return {
    scanner: "octoperson-deep-regex-v1",
    text,
    hits,
    sensitivity,
    highRisk: hits.some(
      (hit) => !["email", "cn_phone", "private_path"].includes(hit.type),
    ),
  };
}

export interface LeakageFinding {
  path: string;
  reason: string;
}

export function findExportLeakage(value: unknown): LeakageFinding[] {
  const findings: LeakageFinding[] = [];
  visit(value, "$", findings);
  return findings;
}

export function assertNoExportLeakage(value: unknown): void {
  const findings = findExportLeakage(value);
  if (findings.length > 0) {
    throw new Error(
      `Export leakage detected: ${findings.map((finding) => `${finding.path} ${finding.reason}`).join("; ")}`,
    );
  }
}

export function toExportEvidenceRecord(
  local: LocalEvidenceRecord,
  sourceSnapshotId: string,
): ExportEvidenceRecord {
  const exported = ExportEvidenceRecordSchema.parse({
    schema_version: local.schema_version,
    evidence_id: local.evidence_id,
    source: local.source,
    source_snapshot_id: sourceSnapshotId,
    evidence_type: local.evidence_type,
    evidence_role: local.evidence_role,
    source_authority: local.source_authority,
    from_correction: local.from_correction,
    cross_project: local.cross_project,
    exported_excerpt:
      local.can_export_excerpt &&
      (local.excerpt_policy === "redacted" ||
        local.excerpt_policy === "summary_only")
        ? local.excerpt_redacted
        : null,
    excerpt_policy:
      local.can_export_excerpt && local.excerpt_policy === "summary_only"
        ? "summary_only"
        : local.can_export_excerpt && local.excerpt_policy === "redacted"
          ? "redacted"
          : "none",
    redaction_version: local.redaction_version,
    path_hash: hashPath(local.raw_pointer.split("#")[0] ?? ""),
    dedupe_hash: local.dedupe_hash,
    prev_row_hash: local.prev_row_hash,
    row_hash: local.row_hash,
  });
  assertNoExportLeakage(exported);
  return exported;
}

function visit(value: unknown, path: string, findings: LeakageFinding[]): void {
  if (typeof value === "string") {
    // Cover macOS (/Users) and Linux (/home, /root) home dirs, not just /Users.
    if (
      /(?:\/Users\/|\/home\/|\/root\/|~\/\.(?:claude|codex|openclaw|hermes)|~\/(?:WorkSpace|CompanySpace|Projects|Documents|Desktop|Downloads)\/)/.test(
        value,
      )
    )
      findings.push({ path, reason: "private path" });
    if (
      /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b|\bsk-ant-[A-Za-z0-9_-]{20,}\b/.test(
        value,
      )
    )
      findings.push({ path, reason: "secret token" });
    if (/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(value))
      findings.push({ path, reason: "email PII" });
    return;
  }
  if (Array.isArray(value)) {
    for (const [index, item] of value.entries()) {
      visit(item, `${path}[${index}]`, findings);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      if (key === "raw_pointer" || key === "project_path_redacted")
        findings.push({ path: `${path}.${key}`, reason: "local-only field" });
      visit(child, `${path}.${key}`, findings);
    }
  }
}
