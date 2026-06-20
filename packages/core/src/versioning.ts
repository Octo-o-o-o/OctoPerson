import type {
  PrivacyMode,
  WorkflowCard,
  WorkflowPackManifest,
} from "./schemas.js";

export type InstallTarget = "claude" | "codex" | "openclaw" | "hermes";

export type InstallStatus =
  | "not_exported"
  | "draft"
  | "canary"
  | "active"
  | "stable"
  | "stale"
  | "conflict"
  | "rolled_back";

export interface PackManifestOptions {
  packId: string;
  version: string;
  generatedAt: string;
  generator: string;
  sourceSnapshotId: string;
  source: WorkflowCard["evidence"][number]["source"];
  sourcePathHash: string;
  extractorVersion: string;
  reviewerId?: string;
  reviewedAt?: string;
  privacyMode?: PrivacyMode;
}

export function createWorkflowPackManifest(
  cards: WorkflowCard[],
  options: PackManifestOptions,
): WorkflowPackManifest {
  const dates = cards.flatMap((card) => [
    card.lifecycle.first_seen,
    card.lifecycle.last_seen,
  ]);
  const dateRange: [string, string] =
    dates.length > 0
      ? [
          dates.sort()[0] ?? options.generatedAt,
          dates.sort().at(-1) ?? options.generatedAt,
        ]
      : [options.generatedAt, options.generatedAt];

  return {
    schema_version: "1.0",
    version: options.version,
    pack_id: options.packId,
    generated_at: options.generatedAt,
    generator: options.generator,
    source_snapshots: [
      {
        id: options.sourceSnapshotId,
        source: options.source,
        path_hash: options.sourcePathHash,
        date_range: dateRange,
        session_count: new Set(
          cards.flatMap((card) => card.evidence.map((item) => item.session_id)),
        ).size,
        extractor_version: options.extractorVersion,
      },
    ],
    workflow_cards: cards.map((card) => card.id),
    skills: cards
      .filter((card) => card.exports.agent_skill)
      .map((card) => card.id),
    policies: cards
      .filter((card) => card.kind === "quality_gate")
      .map((card) => card.id),
    evidence_ledger: "evidence/export-evidence.jsonl",
    review_state: cards.every(
      (card) =>
        card.lifecycle.status === "approved" ||
        card.lifecycle.status === "active",
    )
      ? "approved"
      : "review_pending",
    reviewer_id: options.reviewerId ?? null,
    reviewed_at: options.reviewedAt ?? null,
    permissions: {
      export_to_cloud: false,
      share_evidence: false,
      allow_host_cli: false,
      privacy_mode: options.privacyMode ?? "redacted_snippet",
    },
    install_matrix: initInstallMatrix(cards),
    hook_trust: initHookTrust(cards),
  };
}

/**
 * Every exported hook starts at `pending_trust`: Codex requires the user to run
 * `/hooks` before a hook ever executes, so until then it must not run and must not
 * be counted in shadow/eval (docs/06 §4.2, P1-3).
 */
export function initHookTrust(
  cards: WorkflowCard[],
): WorkflowPackManifest["hook_trust"] {
  const trust: NonNullable<WorkflowPackManifest["hook_trust"]> = {};
  for (const card of cards) {
    if (!card.exports.hook) continue;
    trust[card.id] = { claude: "pending_trust", codex: "pending_trust" };
  }
  return trust;
}

/**
 * Card ids whose hook may appear in shadow/eval. Conservative: a hook counts only when
 * EVERY tracked target is trusted (trusted_shadow/active). If any target is still
 * pending_trust the hook is excluded — an untrusted hook never runs (Codex review).
 */
export function trustedHookCardIds(
  manifest: WorkflowPackManifest,
): Set<string> {
  const trusted = new Set<string>();
  for (const [cardId, targets] of Object.entries(manifest.hook_trust ?? {})) {
    const statuses = Object.values(targets);
    if (
      statuses.length > 0 &&
      statuses.every(
        (status) => status === "trusted_shadow" || status === "active",
      )
    ) {
      trusted.add(cardId);
    }
  }
  return trusted;
}

export function initInstallMatrix(
  cards: WorkflowCard[],
): WorkflowPackManifest["install_matrix"] {
  const matrix: NonNullable<WorkflowPackManifest["install_matrix"]> = {};
  for (const card of cards) {
    matrix[card.id] = {
      claude:
        card.exports.claude_md || card.exports.agent_skill || card.exports.hook
          ? "draft"
          : "not_exported",
      codex:
        card.exports.agents_md || card.exports.agent_skill || card.exports.hook
          ? "draft"
          : "not_exported",
      openclaw: card.exports.openclaw ? "draft" : "not_exported",
      hermes: card.exports.hermes ? "draft" : "not_exported",
    };
  }
  return matrix;
}

export function updateInstallMatrix(
  manifest: WorkflowPackManifest,
  cardId: string,
  target: InstallTarget,
  status: InstallStatus,
): WorkflowPackManifest {
  const install_matrix = { ...(manifest.install_matrix ?? {}) };
  install_matrix[cardId] = {
    ...(install_matrix[cardId] ?? {}),
    [target]: status,
  };
  return { ...manifest, install_matrix };
}

/**
 * Mark active/stable targets stale when the latest compiled card version is newer than
 * the version that was installed on that target. `installedVersions` maps card id → the
 * artifact_version captured at install time; without it nothing is stale (the pack is
 * fresh). The previous `> 1` heuristic never fired for v1 packs (P2-1).
 */
export function markStaleInstallTargets(
  manifest: WorkflowPackManifest,
  latestCards: WorkflowCard[],
  installedVersions?: Map<string, number>,
): WorkflowPackManifest {
  const latestById = new Map(
    latestCards.map((card) => [card.id, card.artifact_version]),
  );
  let next = manifest;
  for (const [cardId, targets] of Object.entries(
    manifest.install_matrix ?? {},
  )) {
    const latest = latestById.get(cardId);
    if (latest === undefined) continue;
    const installed = installedVersions?.get(cardId);
    if (installed === undefined || latest <= installed) continue;
    for (const [target, status] of Object.entries(targets) as Array<
      [InstallTarget, InstallStatus]
    >) {
      if (status === "active" || status === "stable") {
        next = updateInstallMatrix(next, cardId, target, "stale");
      }
    }
  }
  return next;
}

export function promoteManifestTarget(
  manifest: WorkflowPackManifest,
  cardId: string,
  target: InstallTarget,
): WorkflowPackManifest {
  const current = manifest.install_matrix?.[cardId]?.[target] ?? "not_exported";
  return updateInstallMatrix(
    manifest,
    cardId,
    target,
    promoteInstallStatus(current),
  );
}

export function promoteInstallStatus(current: InstallStatus): InstallStatus {
  const next: Record<InstallStatus, InstallStatus> = {
    not_exported: "draft",
    draft: "canary",
    canary: "active",
    active: "stable",
    stable: "stable",
    stale: "canary",
    conflict: "conflict",
    rolled_back: "draft",
  };
  return next[current];
}
