import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import type { PrivacyMode, WorkflowCard } from "@octoperson/core";
import {
  assertNoExportLeakage,
  toExportEvidenceRecord,
} from "@octoperson/redaction";

export * from "./assetStore.js";
export * from "./vault.js";

export const markerBeginPrefix = "<!-- OCTOPERSON:BEGIN";
export const markerEnd = "<!-- OCTOPERSON:END -->";

export type ExportTarget =
  | "claude"
  | "codex"
  | "openclaw-official"
  | "openclaw-custom-wiki"
  | "hermes";

export interface MarkdownPatchResult {
  mode:
    | "replace_marker_region"
    | "append_versioned_block"
    | "external_pack_only";
  applied: boolean;
  conflict: boolean;
  before: string;
  after: string;
  patch: string;
  reason?: string;
  regionHashBefore?: string;
  regionHashAfter?: string;
}

export interface ExportManifestFile {
  target: ExportTarget;
  path: string;
  backup_path: string | null;
  mode: MarkdownPatchResult["mode"] | "json_managed_key" | "toml_managed_key";
  key_path?: string[];
  marker_hash_before?: string | null;
  marker_hash_after?: string | null;
}

export interface ExportApplyManifest {
  schema_version: "1.0";
  pack_id: string;
  applied_at: string;
  files: ExportManifestFile[];
}

export interface CapabilityDegradation {
  target: ExportTarget;
  supported: string[];
  degraded: Array<{ item: string; from: string; to: string; reason: string }>;
  lost_semantics: Array<{ item: string; reason: string }>;
}

export function renderCardsMarkdown(
  cards: WorkflowCard[],
  target: "claude" | "codex",
): string {
  const heading =
    target === "claude" ? "## Working Agreements" : "## Operating Rules";
  const lines = [
    heading,
    "",
    "### Profile",
    "- Local-first workflow guidance compiled from reviewed evidence.",
    "",
    "### Workflows",
  ];
  for (const card of cards.filter(
    (item) =>
      (item.lifecycle.status === "approved" ||
        item.lifecycle.status === "active") &&
      item.recommended_carrier !== "none" &&
      shouldRenderInTargetMarkdown(item, target),
  )) {
    lines.push(`- ${card.statement}`);
    if (card.steps.length > 0) {
      lines.push(`  - steps: ${card.steps.join(" / ")}`);
    }
    if (card.not_applicable.length > 0) {
      lines.push(`  - not applicable: ${card.not_applicable.join(" / ")}`);
    }
  }
  return lines.join("\n");
}

function shouldRenderInTargetMarkdown(
  card: WorkflowCard,
  target: "claude" | "codex",
): boolean {
  return target === "claude" ? card.exports.claude_md : card.exports.agents_md;
}

export function renderMarkedMarkdown(
  cards: WorkflowCard[],
  options: { target: "claude" | "codex"; packId: string },
): string {
  return markerBlock(
    options.packId,
    renderCardsMarkdown(cards, options.target),
  );
}

export function renderAgentSkill(card: WorkflowCard): string {
  return [
    "# OctoPerson Skill",
    "",
    `description: ${card.statement}`,
    `when_to_use: ${card.trigger.join("; ").slice(0, 1536)}`,
    "",
    "## Steps",
    ...card.steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    "## Fallback",
    ...card.fallback.map((item) => `- ${item}`),
  ].join("\n");
}

export function markerBlock(packId: string, body: string): string {
  return `${markerBeginPrefix} workflow-compiler pack=${packId} -->\n${body.trim()}\n${markerEnd}`;
}

export function patchMarkdownMarkerRegion(
  before: string,
  generatedBody: string,
  packId: string,
  /**
   * Hash of the marker region as octoperson last wrote it (manifest.marker_hash_after).
   * If provided and the current on-disk region differs, the user edited inside the
   * markers by hand → return conflict and refuse to overwrite (docs/06 §1.3, P0).
   */
  previousRegionHash?: string,
): MarkdownPatchResult {
  const begin = before.indexOf(markerBeginPrefix);
  const end = before.indexOf(markerEnd);
  const block = markerBlock(packId, generatedBody);
  if (begin === -1 && end === -1) {
    return {
      mode: "replace_marker_region",
      applied: false,
      conflict: false,
      before,
      after: before,
      patch: block,
      reason: "marker_missing",
    };
  }
  if (begin === -1 || end === -1 || end < begin) {
    return {
      mode: "replace_marker_region",
      applied: false,
      conflict: true,
      before,
      after: before,
      patch: block,
      reason: "malformed_marker",
    };
  }
  const endOfRegion = end + markerEnd.length;
  const previousRegion = before.slice(begin, endOfRegion);
  const currentRegionHash = sha256(previousRegion);
  if (
    previousRegionHash !== undefined &&
    previousRegionHash !== currentRegionHash
  ) {
    return {
      mode: "replace_marker_region",
      applied: false,
      conflict: true,
      before,
      after: before,
      patch: unifiedTextPreview(previousRegion, block),
      reason: "user_modified_marker_region",
      regionHashBefore: currentRegionHash,
      regionHashAfter: sha256(block),
    };
  }
  const after = `${before.slice(0, begin)}${block}${before.slice(endOfRegion)}`;
  return {
    mode: "replace_marker_region",
    applied: true,
    conflict: false,
    before,
    after,
    patch: unifiedTextPreview(previousRegion, block),
    regionHashBefore: currentRegionHash,
    regionHashAfter: sha256(block),
  };
}

export async function applyMarkdownExport(options: {
  target: ExportTarget;
  targetPath: string;
  generatedBody: string;
  packId: string;
  backupDir: string;
  manifestPath: string;
  appliedAt: string;
}): Promise<{
  patch: MarkdownPatchResult;
  manifest: ExportApplyManifest | null;
}> {
  const before = await readFile(options.targetPath, "utf8").catch(() => "");
  // Conflict guard: compare the current on-disk marker region against what we last
  // wrote (prior manifest.marker_hash_after). If the user edited inside the markers,
  // patchMarkdownMarkerRegion returns conflict and refuses to overwrite.
  const previousRegionHash = await readPriorMarkerHash(
    options.manifestPath,
    options.targetPath,
  );
  const patch = patchMarkdownMarkerRegion(
    before,
    options.generatedBody,
    options.packId,
    previousRegionHash,
  );
  if (!patch.applied || patch.conflict) {
    return { patch, manifest: null };
  }

  await mkdir(options.backupDir, { recursive: true });
  await mkdir(dirname(options.targetPath), { recursive: true });
  const backupPath = join(
    options.backupDir,
    `${basename(options.targetPath)}.${Date.now()}.bak`,
  );
  await writeFile(backupPath, before);
  await writeFile(options.targetPath, patch.after);
  const manifest: ExportApplyManifest = {
    schema_version: "1.0",
    pack_id: options.packId,
    applied_at: options.appliedAt,
    files: [
      {
        target: options.target,
        path: options.targetPath,
        backup_path: backupPath,
        mode: "replace_marker_region",
        marker_hash_before: patch.regionHashBefore ?? null,
        marker_hash_after: patch.regionHashAfter ?? null,
      },
    ],
  };
  await mkdir(dirname(options.manifestPath), { recursive: true });
  await writeFile(
    options.manifestPath,
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return { patch, manifest };
}

export async function rollbackExport(
  manifestPath: string,
): Promise<ExportApplyManifest> {
  const manifest = JSON.parse(
    await readFile(manifestPath, "utf8"),
  ) as ExportApplyManifest;
  for (const file of manifest.files) {
    if (!file.backup_path) continue;
    // Marker-mode rollback restores ONLY the marker region from the backup, so any
    // content the user added outside the markers after apply is preserved (docs/05 §4.5).
    // If the current file no longer has markers, there is nothing octoperson-managed to
    // restore — leave the file untouched rather than clobbering it with the whole backup.
    if (file.mode === "replace_marker_region") {
      await restoreMarkerRegion(file.backup_path, file.path);
      continue;
    }
    // JSON/TOML managed-key writes were whole-file rewrites → restore the full backup.
    await copyFile(file.backup_path, file.path);
  }
  return manifest;
}

/**
 * Restore only the marker region of `targetPath` from `backupPath`. Returns false (a no-op)
 * if either file lacks a well-formed marker region — the target is left untouched.
 */
async function restoreMarkerRegion(
  backupPath: string,
  targetPath: string,
): Promise<boolean> {
  const backup = await readFile(backupPath, "utf8").catch(() => null);
  if (backup === null) return false;
  const backupRegion = extractMarkerRegion(backup);
  const current = await readFile(targetPath, "utf8").catch(() => null);
  if (backupRegion === null || current === null) return false;
  const begin = current.indexOf(markerBeginPrefix);
  const end = current.indexOf(markerEnd);
  if (begin === -1 || end === -1 || end < begin) return false;
  const endOfRegion = end + markerEnd.length;
  const next = `${current.slice(0, begin)}${backupRegion}${current.slice(endOfRegion)}`;
  await writeFile(targetPath, next);
  return true;
}

function extractMarkerRegion(text: string): string | null {
  const begin = text.indexOf(markerBeginPrefix);
  const end = text.indexOf(markerEnd);
  if (begin === -1 || end === -1 || end < begin) return null;
  return text.slice(begin, end + markerEnd.length);
}

async function readPriorMarkerHash(
  manifestPath: string,
  targetPath: string,
): Promise<string | undefined> {
  const raw = await readFile(manifestPath, "utf8").catch(() => null);
  if (raw === null) return undefined;
  try {
    const prior = JSON.parse(raw) as ExportApplyManifest;
    const entry = prior.files.find((file) => file.path === targetPath);
    return entry?.marker_hash_after ?? undefined;
  } catch {
    return undefined;
  }
}

export function patchManagedJsonKey(
  before: string,
  value: unknown,
): { after: string; keyPath: string[] } {
  const parsed =
    before.trim().length > 0
      ? (JSON.parse(before) as Record<string, unknown>)
      : {};
  // Managed-key contract: only ever write the `octoperson` key. Global keys such as
  // approval_policy / sandbox_mode are left exactly as the user had them (docs/06 §1.3).
  // Defensive guard: refuse a payload that smuggles those globals into the managed key.
  if (
    value &&
    typeof value === "object" &&
    ("approval_policy" in value || "sandbox_mode" in value)
  ) {
    throw new Error(
      "patchManagedJsonKey: managed value must not contain approval_policy/sandbox_mode",
    );
  }
  parsed.octoperson = value;
  return {
    after: `${JSON.stringify(parsed, null, 2)}\n`,
    keyPath: ["octoperson"],
  };
}

export function patchManagedTomlKey(
  before: string,
  value: Record<string, string | number | boolean>,
): { after: string; keyPath: string[] } {
  const lines = before.split("\n");
  const withoutExisting = removeTomlSection(lines, "octoperson");
  const section = [
    "[octoperson]",
    ...Object.entries(value).map(
      ([key, item]) => `${key} = ${formatTomlValue(item)}`,
    ),
  ];
  return {
    after: `${withoutExisting.join("\n").replace(/\n+$/, "")}\n\n${section.join("\n")}\n`,
    keyPath: ["octoperson"],
  };
}

export function renderHookDraft(
  card: WorkflowCard,
  target: "claude" | "codex",
): Record<string, unknown> {
  return {
    managed_by: "octoperson",
    target,
    card_id: card.id,
    mode: "shadow",
    enforcement_strength:
      card.automation_level === "L5" ? "guardrail" : "advisory",
    active: false,
    trigger: card.trigger,
    message: card.statement,
  };
}

export function renderCapabilityDegradation(
  target: ExportTarget,
  cards: WorkflowCard[],
): CapabilityDegradation {
  const degraded = cards
    .filter((card) => card.exports.hook)
    .map((card) => ({
      item: card.id,
      from: card.automation_level === "L5" ? "enforceable" : "guardrail",
      to: "shadow",
      reason:
        "P8 exports hook drafts only; active blocking hooks require Phase 14 release gate",
    }));
  return {
    target,
    supported: ["instruction", "skill", "hook_guardrail"],
    degraded,
    lost_semantics:
      target === "hermes"
        ? [
            {
              item: "pre_tool_hook",
              reason: "Hermes has no programmable PreToolUse hook",
            },
          ]
        : [],
  };
}

export function renderOpenClawOfficialDraft(
  cards: WorkflowCard[],
  packId: string,
): string {
  const draft = appendVersionedBlock(
    packId,
    [
      "## OctoPerson Workspace Draft",
      "",
      ...cards
        .filter(
          (card) =>
            card.exports.openclaw || card.lifecycle.status === "approved",
        )
        .map((card) => `- ${card.statement}`),
    ].join("\n"),
  );
  // Defense in depth: these non-MVP drafts bypass the compile-time lintExportText, so
  // scan the final text for leaked paths/secrets/emails before returning (fail-closed).
  assertNoExportLeakage(draft);
  return draft;
}

export function renderOpenClawCustomWikiDraft(
  cards: WorkflowCard[],
  packId: string,
): string {
  const draft = appendVersionedBlock(
    packId,
    [
      "# OctoPerson Custom Wiki Draft",
      "",
      "This draft is intended for OpenClaw custom wiki ingestion, not direct workspace overwrite.",
      "",
      ...cards.map(
        (card) =>
          `## ${card.id}\n${card.statement}\n\n${card.steps.map((step) => `- ${step}`).join("\n")}`,
      ),
    ].join("\n"),
  );
  assertNoExportLeakage(draft);
  return draft;
}

export const hermesDistributionExcludes = [
  "auth",
  ".env",
  "memories",
  "sessions",
  "state.db",
  "logs",
  "workspace",
  "plans",
  "home/*_cache",
  "local",
];

export function renderHermesDistributionDraft(
  cards: WorkflowCard[],
  packId: string,
): {
  user: string;
  memory: string;
  distribution: string;
} {
  const approved = cards.filter(
    (card) =>
      card.lifecycle.status === "approved" ||
      card.lifecycle.status === "active",
  );
  const user = truncateBudget(
    [
      "OctoPerson USER draft. Frozen snapshot applies next Hermes session.",
      ...approved
        .filter((card) => card.kind !== "quality_gate")
        .map((card) => `- ${card.statement}`),
    ].join("\n"),
    1375,
  );
  const memory = truncateBudget(
    [
      "OctoPerson MEMORY draft. Frozen snapshot applies next Hermes session.",
      ...approved.map((card) => `- ${card.statement}`),
    ].join("\n"),
    2200,
  );
  const distribution = [
    `name: octoperson-${packId}`,
    "description: OctoPerson Hermes distribution draft",
    "include:",
    "  - USER.md",
    "  - MEMORY.md",
    "exclude:",
    ...hermesDistributionExcludes.map((item) => `  - ${item}`),
    "notes:",
    "  - Hermes has no programmable PreToolUse hook; quality gates are advisory text only.",
  ].join("\n");
  assertNoExportLeakage(user);
  assertNoExportLeakage(memory);
  return { user, memory, distribution };
}

export function appendVersionedBlock(packId: string, body: string): string {
  return `${markerBeginPrefix} workflow-compiler mode=append_versioned_block pack=${packId} -->\n${body.trim()}\n${markerEnd}`;
}

export function exportEvidenceLedger(
  cards: WorkflowCard[],
  sourceSnapshotId: string,
  privacyMode: PrivacyMode = "redacted_snippet",
): string {
  if (privacyMode === "no_evidence_export") return "";
  return cards
    .flatMap((card) =>
      card.evidence.map((evidence) =>
        toExportEvidenceRecord(evidence, sourceSnapshotId, privacyMode),
      ),
    )
    .map((record) => JSON.stringify(record))
    .join("\n");
}

function removeTomlSection(lines: string[], section: string): string[] {
  const output: string[] = [];
  let dropping = false;
  for (const line of lines) {
    const header = line.match(/^\s*\[(.+)]\s*$/);
    if (header) {
      dropping = header[1] === section;
    }
    if (!dropping) output.push(line);
  }
  return output;
}

function formatTomlValue(value: string | number | boolean): string {
  return typeof value === "string" ? JSON.stringify(value) : String(value);
}

function unifiedTextPreview(before: string, after: string): string {
  return [`--- before`, before, `+++ after`, after].join("\n");
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function truncateBudget(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return `${value.slice(0, Math.max(0, maxChars - 24)).trimEnd()}\n[truncated by budget]`;
}
