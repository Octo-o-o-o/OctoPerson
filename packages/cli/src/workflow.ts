import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import {
  type JsonlLine,
  parseClaudeCodeJsonl,
  parseCodexJsonl,
  readJsonlFile,
} from "@octoperson/connectors";
import {
  applyCarrierStrategy,
  applyReviewDecision,
  buildShadowFeedbackLog,
  compileContextBudget,
  consolidateCandidates,
  createWorkflowPackManifest,
  type Episode,
  type Event,
  extractRuleSignalCandidates,
  type InstallStatus,
  type InstallTarget,
  importMarkdownColdStart,
  type MintGateSkip,
  PrivacyModeSchema,
  promoteManifestTarget,
  runReplaySuite,
  segmentEventsIntoEpisodes,
  trustedHookCardIds,
  type WorkflowCard,
  type WorkflowPackManifest,
} from "@octoperson/core";
import {
  applyMarkdownExport,
  markerBlock,
  patchMarkdownMarkerRegion,
  renderCardsMarkdown,
  rollbackExport,
  writeVault,
  writeWorkflowPackAssets,
} from "@octoperson/exporters";
import { LocalFtsIndex } from "@octoperson/index";
import { lintExportText, lintWorkflowCards } from "@octoperson/linter";
import {
  deepScanAndRedactText,
  isExcludedSourcePath,
} from "@octoperson/redaction";
import { renderReviewPanel, summarizeReviewQueue } from "@octoperson/review-ui";

export interface WorkDirPaths {
  outDir: string;
  events: string;
  episodes: string;
  cards: string;
  distillGate: string;
  reviewedCards: string;
  reviewPanel: string;
  manifest: string;
  lint: string;
  evalReport: string;
  report: string;
  vault: string;
}

export interface ScanOptions {
  outDir: string;
  sources: string[];
  maxFiles: number;
  maxLines: number;
  fixture?: string;
  fixtureSource?: "claude" | "codex";
}

export function paths(outDir: string): WorkDirPaths {
  return {
    outDir,
    events: join(outDir, "events.json"),
    episodes: join(outDir, "episodes.json"),
    cards: join(outDir, "cards.json"),
    distillGate: join(outDir, "distill-gate.json"),
    reviewedCards: join(outDir, "reviewed-cards.json"),
    reviewPanel: join(outDir, "review.md"),
    manifest: join(outDir, "workflow-pack-manifest.json"),
    lint: join(outDir, "lint.json"),
    evalReport: join(outDir, "eval-report.json"),
    report: join(outDir, "report.json"),
    vault: join(outDir, "vault"),
  };
}

export async function runScan(
  options: ScanOptions,
): Promise<{ events: number; warnings: number; output: string }> {
  const allEvents: Event[] = [];
  const warnings: string[] = [];
  if (options.fixture) {
    const lines = await readLimitedJsonl(options.fixture, options.maxLines);
    const result =
      options.fixtureSource === "claude"
        ? parseClaudeCodeJsonl(lines, options.fixture)
        : parseCodexJsonl(lines, options.fixture);
    allEvents.push(...result.events);
    warnings.push(...result.warnings);
  } else {
    for (const source of options.sources) {
      const files = await findLocalHistoryFiles(source, options.maxFiles);
      for (const file of files) {
        const lines = await readLimitedJsonl(file, options.maxLines);
        const result =
          source === "claude"
            ? parseClaudeCodeJsonl(lines, file)
            : parseCodexJsonl(lines, file);
        allEvents.push(...result.events);
        warnings.push(...result.warnings);
      }
    }
  }
  const p = paths(options.outDir);
  await writeJson(p.events, allEvents);
  await writeJson(join(options.outDir, "scan-warnings.json"), warnings);
  return {
    events: allEvents.length,
    warnings: warnings.length,
    output: p.events,
  };
}

export async function runIndex(outDir: string): Promise<{
  stats: { events: number; episodes: number; evidence: number };
  output: string;
}> {
  const p = paths(outDir);
  const events = (await readJson<Event[]>(p.events, [])).map(deepRedactEvent);
  await writeJson(p.events, events);
  // Persist the redacted FTS index under the work dir so it survives across CLI
  // invocations; rebuild it from the current scan each run.
  const index = new LocalFtsIndex(join(outDir, "index.sqlite"));
  index.clear();
  index.addEvents(events.filter((event) => event.sensitivity !== "secret"));
  const stats = index.stats();
  index.close();
  const output = join(outDir, "index-report.json");
  await writeJson(output, { stats });
  return { stats, output };
}

function deepRedactEvent(event: Event): Event {
  const scan = deepScanAndRedactText(event.content_redacted);
  return {
    ...event,
    content_redacted: scan.text,
    sensitivity: higherSensitivity(event.sensitivity, scan.sensitivity),
  };
}

function higherSensitivity(
  left: Event["sensitivity"],
  right: Event["sensitivity"],
): Event["sensitivity"] {
  const rank: Record<Event["sensitivity"], number> = {
    low: 0,
    medium: 1,
    high: 2,
    secret: 3,
  };
  return rank[right] > rank[left] ? right : left;
}

export async function runDistill(
  outDir: string,
): Promise<{ episodes: number; cards: number; gated: number; output: string }> {
  const p = paths(outDir);
  const events = await readJson<Event[]>(p.events, []);
  const episodes = segmentEventsIntoEpisodes(events, {
    segmenterVersion: "segmenter-v1",
    createId: randomUUID,
  });
  const gated: MintGateSkip[] = [];
  const extracted = extractRuleSignalCandidates(episodes, events, {
    sourceSnapshotId: `snapshot-${new Date().toISOString().slice(0, 10)}`,
    scanProfileId: "default",
    extractorVersion: "rules-v1",
    now: new Date().toISOString(),
    createId: randomUUID,
    recordMintSkip: (skip) => gated.push(skip),
  });
  const cards = applyCarrierStrategy(consolidateCandidates(extracted));
  await writeJson(p.episodes, episodes);
  await writeJson(p.cards, cards);
  await writeJson(p.distillGate, {
    schema_version: "1.0",
    generated_at: new Date().toISOString(),
    // minted_instruction_count + gated_count = instruction candidates the gate weighed,
    // so the gate's keep/drop ratio is readable directly. total_cards counts everything
    // (fixed-pattern cards never pass through the gate).
    minted_instruction_count: cards.filter((card) =>
      card.id.startsWith("instruction_"),
    ).length,
    gated_count: gated.length,
    total_cards: cards.length,
    gated,
  });
  return {
    episodes: episodes.length,
    cards: cards.length,
    gated: gated.length,
    output: p.cards,
  };
}

export async function runReview(
  outDir: string,
  autoAccept: boolean,
): Promise<{ cards: number; output: string; panel: string }> {
  const p = paths(outDir);
  const cards = await readJson<WorkflowCard[]>(p.cards, []);
  const reviewed = autoAccept
    ? cards.map((card) => applyAutomaticReviewDecision(card))
    : cards;
  const panel = renderReviewPanel(reviewed);
  await writeJson(p.reviewedCards, reviewed);
  await writeFileEnsured(p.reviewPanel, `${panel}\n`);
  return {
    cards: reviewed.length,
    output: p.reviewedCards,
    panel: p.reviewPanel,
  };
}

function applyAutomaticReviewDecision(card: WorkflowCard): WorkflowCard {
  const reviewedAt = new Date().toISOString();
  if (card.sensitivity !== "low") {
    return applyReviewDecision(card, {
      cardId: card.id,
      action: "mark_sensitive",
      reviewerId: "local-user",
      reviewedAt,
      note: "auto-held because local simulation detected sensitive evidence",
    });
  }
  if (card.conflicts_with.length > 0) {
    // Conflicts no longer auto-reject (terminal). Defer to review_pending so the
    // card stays in the queue for human resolution (POST_PUSH §3.2); exports are
    // held off until then.
    return applyReviewDecision(card, {
      cardId: card.id,
      action: "defer",
      reviewerId: "local-user",
      reviewedAt,
      note: "auto-deferred to manual review because conflicts require human resolution",
    });
  }
  return applyReviewDecision(card, {
    cardId: card.id,
    action: "accept",
    reviewerId: "local-user",
    reviewedAt,
    note: "auto-accepted for local simulation/review flow",
  });
}

export async function runCompile(
  outDir: string,
  privacyMode?: string,
): Promise<{ cards: number; ok: boolean; manifest: string; assets: string }> {
  const p = paths(outDir);
  const cards = await readJson<WorkflowCard[]>(
    p.reviewedCards,
    await readJson<WorkflowCard[]>(p.cards, []),
  );
  const lint = lintWorkflowCards(cards, { publicMvp: true });
  const claude = renderCardsMarkdown(cards, "claude");
  const codex = renderCardsMarkdown(cards, "codex");
  const textLint = [lintExportText(claude), lintExportText(codex)];
  const ok = lint.ok && textLint.every((item) => item.ok);
  await writeJson(p.lint, { cards: lint, exports: textLint });
  if (!ok) {
    // Fail-closed: blocking lint errors (sensitive/conflict/rejected export, active
    // blocking hook, …) must not produce an exportable pack (Codex review).
    return { cards: cards.length, ok: false, manifest: p.lint, assets: "" };
  }
  const manifest = createWorkflowPackManifest(cards, {
    packId: `pack-${new Date().toISOString().slice(0, 10)}`,
    version: "0.1.0",
    generatedAt: new Date().toISOString(),
    generator: "octoperson-cli",
    sourceSnapshotId: "local-cli",
    source: cards[0]?.source_snapshot_id
      ? (cards[0].evidence[0]?.source ?? "other")
      : "other",
    sourcePathHash: "local",
    extractorVersion: cards[0]?.extractor_version ?? "rules-v1",
    reviewerId: "local-user",
    reviewedAt: new Date().toISOString(),
    // Validate the CLI-provided privacy mode against the enum; omit when absent so the
    // manifest falls back to its default (exactOptionalPropertyTypes-friendly).
    ...(privacyMode
      ? { privacyMode: PrivacyModeSchema.parse(privacyMode) }
      : {}),
  });
  await writeJson(p.manifest, manifest);
  await writeFileEnsured(join(outDir, "CLAUDE.generated.md"), `${claude}\n`);
  await writeFileEnsured(join(outDir, "AGENTS.generated.md"), `${codex}\n`);
  const assetResult = await writeWorkflowPackAssets({
    rootDir: join(outDir, "asset-store"),
    manifest,
    cards,
    sourceSnapshotId: "local-cli",
  });
  return {
    cards: cards.length,
    ok,
    manifest: p.manifest,
    assets: assetResult.packDir,
  };
}

export type ApplyMode = "write" | "dry-run" | "patch";

export interface ApplyResult {
  mode: ApplyMode;
  applied: number;
  manifests: string[];
  previews: Array<{
    target: string;
    file: string;
    applied: boolean;
    conflict: boolean;
    reason?: string | undefined;
  }>;
}

export async function runApply(
  outDir: string,
  targetDir: string,
  initMarker: boolean,
  mode: ApplyMode = "write",
): Promise<ApplyResult> {
  const p = paths(outDir);
  const cards = await readJson<WorkflowCard[]>(p.reviewedCards, []);
  // Default targets live UNDER the work dir, never a CWD-relative path that could
  // write into the repo (the old ".octoperson-work/targets" default did exactly that).
  const dir =
    targetDir && targetDir.length > 0 ? targetDir : join(outDir, "targets");
  await mkdir(dir, { recursive: true });
  const packId = `pack-${new Date().toISOString().slice(0, 10)}`;
  const targets = [
    {
      target: "claude" as const,
      file: join(dir, "CLAUDE.md"),
      body: renderCardsMarkdown(cards, "claude"),
    },
    {
      target: "codex" as const,
      file: join(dir, "AGENTS.md"),
      body: renderCardsMarkdown(cards, "codex"),
    },
  ];
  let applied = 0;
  const manifests: string[] = [];
  const previews: ApplyResult["previews"] = [];
  for (const target of targets) {
    const manifestPath = join(outDir, `apply-${target.target}-manifest.json`);
    // Same prior-hash lookup write mode uses, so a dry-run/patch preview surfaces the
    // same user-edit conflict the real write would hit (Codex review).
    const priorHash = await readPriorMarkerHash(manifestPath, target.file);
    if (mode !== "write") {
      // dry-run / patch: never touch the target file.
      const before = await readFile(target.file, "utf8").catch(() => "");
      const patch = patchMarkdownMarkerRegion(
        before,
        target.body,
        packId,
        priorHash,
      );
      previews.push({
        target: target.target,
        file: target.file,
        applied: patch.applied,
        conflict: patch.conflict,
        reason: patch.reason,
      });
      if (mode === "patch") {
        const patchPath = join(outDir, `apply-${target.target}.patch`);
        await writeFileEnsured(patchPath, `${patch.patch}\n`);
        manifests.push(patchPath);
      }
      continue;
    }
    if (initMarker) {
      await ensureMarkerFile(target.file);
    }
    const result = await applyMarkdownExport({
      target: target.target,
      targetPath: target.file,
      generatedBody: target.body,
      packId,
      backupDir: join(outDir, "backups"),
      manifestPath,
      appliedAt: new Date().toISOString(),
    });
    previews.push({
      target: target.target,
      file: target.file,
      applied: result.patch.applied,
      conflict: result.patch.conflict,
      reason: result.patch.reason,
    });
    if (result.manifest) {
      applied += 1;
      manifests.push(manifestPath);
    }
  }
  await writeJson(join(outDir, "apply-report.json"), {
    mode,
    applied,
    manifests,
    previews,
  });
  return { mode, applied, manifests, previews };
}

async function readPriorMarkerHash(
  manifestPath: string,
  targetPath: string,
): Promise<string | undefined> {
  const raw = await readFile(manifestPath, "utf8").catch(() => null);
  if (raw === null) return undefined;
  try {
    const prior = JSON.parse(raw) as {
      files?: Array<{ path: string; marker_hash_after?: string | null }>;
    };
    const entry = prior.files?.find((file) => file.path === targetPath);
    return entry?.marker_hash_after ?? undefined;
  } catch {
    return undefined;
  }
}

export async function runStatus(
  outDir: string,
  options: { stale?: boolean } = {},
): Promise<{
  pack_id: string | null;
  install_matrix: WorkflowPackManifest["install_matrix"];
  hook_trust: WorkflowPackManifest["hook_trust"];
}> {
  const p = paths(outDir);
  const manifest = await readJson<WorkflowPackManifest | null>(
    p.manifest,
    null,
  );
  if (!manifest) return { pack_id: null, install_matrix: {}, hook_trust: {} };
  const matrix: NonNullable<WorkflowPackManifest["install_matrix"]> =
    manifest.install_matrix ?? {};
  if (!options.stale) {
    return {
      pack_id: manifest.pack_id,
      install_matrix: matrix,
      hook_trust: manifest.hook_trust ?? {},
    };
  }
  const filtered: NonNullable<WorkflowPackManifest["install_matrix"]> = {};
  for (const [cardId, targets] of Object.entries(matrix)) {
    const staleTargets: typeof targets = {};
    for (const [target, status] of Object.entries(targets) as Array<
      [InstallTarget, InstallStatus]
    >) {
      if (status === "stale" || status === "conflict") {
        staleTargets[target] = status;
      }
    }
    if (Object.keys(staleTargets).length > 0) filtered[cardId] = staleTargets;
  }
  return {
    pack_id: manifest.pack_id,
    install_matrix: filtered,
    hook_trust: manifest.hook_trust ?? {},
  };
}

export async function runChannelPromote(
  outDir: string,
  cardId: string,
  target: InstallTarget,
): Promise<{ cardId: string; target: InstallTarget; status: string }> {
  const p = paths(outDir);
  const manifest = await readJson<WorkflowPackManifest | null>(
    p.manifest,
    null,
  );
  if (!manifest) throw new Error("no manifest found; run `compile` first");
  const next = promoteManifestTarget(manifest, cardId, target);
  await writeJson(p.manifest, next);
  return {
    cardId,
    target,
    status: next.install_matrix?.[cardId]?.[target] ?? "not_exported",
  };
}

export async function runRollback(
  manifestPaths: string[],
): Promise<{ rolledBack: number }> {
  for (const manifestPath of manifestPaths) {
    await rollbackExport(manifestPath);
  }
  return { rolledBack: manifestPaths.length };
}

export async function runEval(
  outDir: string,
): Promise<{ passed: boolean; output: string }> {
  const p = paths(outDir);
  const cards = await readJson<WorkflowCard[]>(p.reviewedCards, []);
  // Exclude untrusted Codex hooks from the shadow log: a hook the user hasn't trusted
  // via /hooks never runs, so it must not inflate shadow/eval metrics (docs/05 §3).
  const manifest = await readJson<WorkflowPackManifest | null>(
    p.manifest,
    null,
  );
  const trusted = manifest ? trustedHookCardIds(manifest) : new Set<string>();
  let id = 0;
  const feedbackLog = buildShadowFeedbackLog({
    cards,
    generatedAt: new Date().toISOString(),
    trustedHookCardIds: trusted,
    createUuid: () => {
      id += 1;
      return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
    },
  });
  const report = runReplaySuite({
    generatedAt: new Date().toISOString(),
    cards,
    feedbackLog,
  });
  await writeJson(p.evalReport, report);
  return {
    passed: report.reports.no_assets.passedPreMergeThreshold,
    output: p.evalReport,
  };
}

export async function runColdStart(
  outDir: string,
  markdownPath: string,
): Promise<{ cards: number; output: string }> {
  const text = await readFile(markdownPath, "utf8");
  let id = 0;
  const cards = importMarkdownColdStart(text, {
    sourceName: markdownPath,
    sourceSnapshotId: "cold-start",
    scanProfileId: "cold-start",
    now: new Date().toISOString(),
    createId: () => {
      id += 1;
      return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
    },
  });
  const p = paths(outDir);
  await writeJson(p.cards, cards);
  return { cards: cards.length, output: p.cards };
}

export async function runReport(
  outDir: string,
): Promise<Record<string, unknown>> {
  const p = paths(outDir);
  const cards = await readJson<WorkflowCard[]>(p.cards, []);
  const reviewedCards = await readJson<WorkflowCard[]>(p.reviewedCards, []);
  const claude = await readFile(
    join(outDir, "CLAUDE.generated.md"),
    "utf8",
  ).catch(() => renderCardsMarkdown(reviewedCards, "claude"));
  const codex = await readFile(
    join(outDir, "AGENTS.generated.md"),
    "utf8",
  ).catch(() => renderCardsMarkdown(reviewedCards, "codex"));
  const reviewSummary = summarizeReviewQueue(reviewedCards);
  const report = {
    events: (await readJson<Event[]>(p.events, [])).length,
    episodes: (await readJson<Episode[]>(p.episodes, [])).length,
    cards: cards.length,
    reviewedCards: reviewedCards.length,
    review: reviewSummary,
    targetMarkdown: {
      claude: {
        cards: reviewSummary.exportable.claude,
        lines: countLines(claude),
      },
      codex: {
        cards: reviewSummary.exportable.codex,
        lines: countLines(codex),
      },
    },
    quality: {
      sensitive: reviewedCards.filter((card) => card.sensitivity !== "low")
        .length,
      conflicts: reviewedCards.filter((card) => card.conflicts_with.length > 0)
        .length,
      base64LikeStatements: reviewedCards.filter((card) =>
        /base64|iVBOR|\/9j\//i.test(card.statement),
      ).length,
      shortStatements: reviewedCards.filter(
        (card) => card.statement.length < 12,
      ).length,
      longStatements: reviewedCards.filter(
        (card) => card.statement.length > 160,
      ).length,
    },
    heldCards: reviewedCards
      .filter(
        (card) =>
          card.lifecycle.status !== "approved" &&
          card.lifecycle.status !== "active",
      )
      .slice(0, 10)
      .map((card) => ({
        id: card.id,
        status: card.lifecycle.status,
        sensitivity: card.sensitivity,
        conflicts: card.conflicts_with.length,
      })),
    budget: compileContextBudget(reviewedCards),
  };
  await writeJson(p.report, report);
  return report;
}

export async function runExportVault(
  outDir: string,
  vaultDir?: string,
): Promise<{
  vaultDir: string;
  viewer: string;
  cards: number;
  episodes: number;
  files: number;
  redactedForSafety: number;
}> {
  const p = paths(outDir);
  // Prefer reviewed cards so the vault reflects review decisions; fall back to raw
  // distilled cards when review hasn't run yet (same precedence as compile).
  const cards = await readJson<WorkflowCard[]>(
    p.reviewedCards,
    await readJson<WorkflowCard[]>(p.cards, []),
  );
  const episodes = await readJson<Episode[]>(p.episodes, []);
  const result = await writeVault({
    vaultDir: vaultDir && vaultDir.length > 0 ? vaultDir : p.vault,
    cards,
    episodes,
    generatedAt: new Date().toISOString(),
  });
  return {
    vaultDir: result.vaultDir,
    viewer: result.viewer,
    cards: cards.length,
    episodes: episodes.length,
    files: result.files,
    redactedForSafety: result.counts.redactedForSafety,
  };
}

function countLines(text: string): number {
  return text.length === 0 ? 0 : text.split("\n").length;
}

async function findLocalHistoryFiles(
  source: string,
  maxFiles: number,
): Promise<string[]> {
  const home = homedir();
  const roots =
    source === "claude"
      ? [
          join(home, ".claude", "projects"),
          join(home, ".claude", "history.jsonl"),
        ]
      : [
          join(home, ".codex", "sessions"),
          join(home, ".codex", "history.jsonl"),
        ];
  const files: string[] = [];
  for (const root of roots) {
    files.push(...(await listJsonl(root, maxFiles - files.length)));
    if (files.length >= maxFiles) break;
  }
  return files.slice(0, maxFiles);
}

async function listJsonl(path: string, limit: number): Promise<string[]> {
  if (limit <= 0) return [];
  // L1 source exclusion: never read .env/credentials/auth.json/*.pem/*.key/id_rsa.
  if (isExcludedSourcePath(path)) return [];
  if (path.endsWith(".jsonl")) {
    return (await exists(path)) ? [path] : [];
  }
  const output: string[] = [];
  const entries = await readdir(path, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const child = join(path, entry.name);
    if (isExcludedSourcePath(child)) continue;
    if (entry.isDirectory()) {
      output.push(...(await listJsonl(child, limit - output.length)));
    } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
      output.push(child);
    }
    if (output.length >= limit) break;
  }
  return output;
}

async function readLimitedJsonl(
  filePath: string,
  maxLines: number,
): Promise<JsonlLine[]> {
  const lines: JsonlLine[] = [];
  for await (const line of readJsonlFile(filePath)) {
    lines.push(line);
    if (lines.length >= maxLines) break;
  }
  return lines;
}

async function ensureMarkerFile(filePath: string): Promise<void> {
  if (await exists(filePath)) return;
  await writeFileEnsured(
    filePath,
    `User content\n\n${markerBlock("bootstrap", "bootstrap")}\n`,
  );
}

async function exists(filePath: string): Promise<boolean> {
  return readFile(filePath)
    .then(() => true)
    .catch(() => false);
}

async function readJson<T>(filePath: string, fallback: T): Promise<T> {
  return readFile(filePath, "utf8")
    .then((content) => JSON.parse(content) as T)
    .catch(() => fallback);
}

async function writeJson(filePath: string, value: unknown): Promise<void> {
  await writeFileEnsured(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

async function writeFileEnsured(
  filePath: string,
  value: string,
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, value);
}
