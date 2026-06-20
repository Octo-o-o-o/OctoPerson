import { execFile } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import type {
  ExportEvidenceRecord,
  PrivacyMode,
  WorkflowCard,
  WorkflowPackManifest,
} from "@octoperson/core";
import {
  assertNoExportLeakage,
  toExportEvidenceRecord,
} from "@octoperson/redaction";
import { stringify } from "yaml";

/**
 * Export-safe projection of a WorkflowCard for pack serialization.
 * The local card embeds LocalEvidenceRecord[] (raw_pointer + plaintext paths);
 * the pack must only ever contain ExportEvidenceRecord[] (path_hash, no raw_pointer).
 * See docs/03_DATA_MODEL.md Appendix B §4 (P0-1).
 */
export type ExportCard = Omit<WorkflowCard, "evidence"> & {
  evidence: ExportEvidenceRecord[];
};

export function toExportCard(
  card: WorkflowCard,
  sourceSnapshotId: string,
  privacyMode: PrivacyMode = "redacted_snippet",
): ExportCard {
  const exported: ExportCard = {
    ...card,
    // no_evidence_export: the pack carries the rule body but no evidence at all.
    evidence:
      privacyMode === "no_evidence_export"
        ? []
        : card.evidence.map((evidence) =>
            toExportEvidenceRecord(evidence, sourceSnapshotId, privacyMode),
          ),
  };
  // Fail-closed: refuse to write a pack card if any field still leaks a
  // raw_pointer / plaintext home path / secret / email (catches residue in
  // statement/steps/excerpt, not just evidence).
  assertNoExportLeakage(exported);
  return exported;
}

const execFileAsync = promisify(execFile);

export interface AssetStoreWriteOptions {
  rootDir: string;
  manifest: WorkflowPackManifest;
  cards: WorkflowCard[];
  sourceSnapshotId: string;
  git?: boolean;
  commitMessage?: string;
}

export interface AssetStoreWriteResult {
  packDir: string;
  files: string[];
  gitCommitted: boolean;
}

export async function writeWorkflowPackAssets(
  options: AssetStoreWriteOptions,
): Promise<AssetStoreWriteResult> {
  const packDir = join(options.rootDir, "packs", options.manifest.pack_id);
  const privacyMode =
    options.manifest.permissions?.privacy_mode ?? "redacted_snippet";
  const cardsDir = join(packDir, "workflow-cards");
  const evidenceDir = join(packDir, "evidence");
  await mkdir(cardsDir, { recursive: true });
  await mkdir(evidenceDir, { recursive: true });

  const files = [
    join(packDir, "workflow-pack.yaml"),
    ...options.cards.map((card) =>
      join(cardsDir, `${safeFileName(card.id)}.json`),
    ),
    join(evidenceDir, "export-evidence.jsonl"),
  ];

  // Defense in depth: the manifest must also be leak-free before anything is written
  // (e.g. a stray plaintext path in source_snapshots) — fail-closed (Codex review).
  assertNoExportLeakage(options.manifest);

  await writeFile(
    files[0] ?? join(packDir, "workflow-pack.yaml"),
    stringify(options.manifest),
  );
  for (const card of options.cards) {
    const exportCard = toExportCard(
      card,
      options.sourceSnapshotId,
      privacyMode,
    );
    await writeFile(
      join(cardsDir, `${safeFileName(card.id)}.json`),
      `${JSON.stringify(exportCard, null, 2)}\n`,
    );
  }
  await writeFile(
    join(evidenceDir, "export-evidence.jsonl"),
    `${exportEvidenceLedger(options.cards, options.sourceSnapshotId, privacyMode)}\n`,
  );

  let gitCommitted = false;
  if (options.git) {
    await initAndCommit(
      options.rootDir,
      options.commitMessage ?? `octoperson pack ${options.manifest.pack_id}`,
    );
    gitCommitted = true;
  }

  return { packDir, files, gitCommitted };
}

async function initAndCommit(rootDir: string, message: string): Promise<void> {
  await mkdir(rootDir, { recursive: true });
  await execFileAsync("git", ["init"], { cwd: rootDir });
  await execFileAsync("git", ["add", "."], { cwd: rootDir });
  await execFileAsync(
    "git",
    [
      "-c",
      "user.name=OctoPerson",
      "-c",
      "user.email=octoperson@example.invalid",
      "commit",
      "-m",
      message,
    ],
    {
      cwd: rootDir,
    },
  );
}

function safeFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function exportEvidenceLedger(
  cards: WorkflowCard[],
  sourceSnapshotId: string,
  privacyMode: PrivacyMode = "redacted_snippet",
): string {
  // no_evidence_export: pack contains no evidence ledger at all.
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
