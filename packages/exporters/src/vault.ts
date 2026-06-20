import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Episode, WorkflowCard } from "@octoperson/core";
import { findExportLeakage } from "@octoperson/redaction";
import { stringify } from "yaml";

/**
 * Vault exporter — renders a compiled workflow pack into a browsable,
 * Obsidian-compatible Markdown vault plus a self-contained static HTML viewer.
 *
 * Scope (deliberately): this is a READ-ONLY inspection / explanation surface, NOT a
 * review UI. Review actions (accept/edit/reject/merge/split) stay in the CLI. The vault
 * shows EVERY card regardless of lifecycle status — held/rejected cards are exactly what
 * you want to inspect provenance for — unlike target exporters that filter to approved.
 *
 * Locality & safety: the vault is written under the local work dir (gitignored). It is a
 * local artifact of your own already-redacted data, like an Obsidian wiki. Even so it
 * honours the repo's fail-safe redaction discipline: per card we scan the human-readable
 * fields with findExportLeakage(); on any finding the card is downgraded to a safe
 * placeholder (never aborting the whole vault), and raw_pointer is never rendered.
 */

const SAFE_PLACEHOLDER = "[redacted for safety]";

export interface VaultEvidenceView {
  type: string;
  role: string;
  authority: string;
  fromCorrection: boolean;
  crossProject: boolean;
  excerpt: string | null;
  /** Resolvable `[[episode-…]]` link target (basename), or null if the episode is absent. */
  episodeFile: string | null;
}

export interface VaultCardView {
  id: string;
  /** Safe note basename (no extension); wikilink target. */
  fileName: string;
  kind: string;
  status: string;
  scope: string;
  scopeLevel: string;
  automationLevel: string;
  carrier: string;
  carrierRationale: string;
  statement: string;
  trigger: string[];
  preconditions: string[];
  steps: string[];
  postconditions: string[];
  fallback: string[];
  notApplicable: string[];
  stability: string;
  sensitivity: string;
  confidence: number | null;
  impact: number | null;
  risk: number | null;
  evidence: VaultEvidenceView[];
  /** Conflict card basenames that resolve to an existing note in this vault. */
  conflicts: string[];
  /** Raw conflict ids (shown even when the target card is not in the pack). */
  conflictsRaw: string[];
  episodeRefs: string[];
  firstSeen: string;
  lastSeen: string;
  rationale: string | null;
  redactedForSafety: boolean;
}

export interface VaultEpisodeView {
  id: string;
  fileName: string;
  source: string;
  taskType: string;
  outcome: string;
  project: string;
  userGoal: string;
  timeRange: [string, string];
  boundaryReason: string;
  /** Card basenames whose evidence cites this episode. */
  citedBy: string[];
  redactedForSafety: boolean;
}

export interface VaultModel {
  generatedAt: string;
  cards: VaultCardView[];
  episodes: VaultEpisodeView[];
  counts: {
    cards: number;
    episodes: number;
    byKind: Record<string, number>;
    byStatus: Record<string, number>;
    redactedForSafety: number;
  };
  leakWarnings: Array<{
    id: string;
    kind: "card" | "episode";
    findings: number;
  }>;
}

export function safeNoteName(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  return cleaned.length > 0 ? cleaned : "unnamed";
}

function scopeLabel(scope: WorkflowCard["scope"]): string {
  return scope.level === "global" || !scope.target
    ? scope.level
    : `${scope.level} / ${scope.target}`;
}

/**
 * Build the in-memory vault model from local cards + episodes. Computes cross-link
 * targets, the episode→cards reverse index, counts, and the per-item leak downgrade.
 * Pure (no fs), so it is directly unit-testable.
 */
export function buildVaultModel(
  cards: WorkflowCard[],
  episodes: Episode[],
  options: { generatedAt: string },
): VaultModel {
  const cardIdToFile = new Map<string, string>();
  for (const card of cards) cardIdToFile.set(card.id, safeNoteName(card.id));
  const episodeIdToFile = new Map<string, string>();
  // event id -> episode note basename, so evidence can resolve its episode by shared
  // event_ids. Real extracted evidence rarely carries episode_id but always carries
  // event_ids, so this fallback is what actually wires up the card↔episode graph.
  const eventToEpisodeFile = new Map<string, string>();
  for (const episode of episodes) {
    const file = `episode-${safeNoteName(episode.id)}`;
    episodeIdToFile.set(episode.id, file);
    for (const eventId of episode.event_ids)
      eventToEpisodeFile.set(eventId, file);
  }

  const leakWarnings: VaultModel["leakWarnings"] = [];
  // episode note basename -> set of citing card basenames (reverse index for episode notes).
  const citedBy = new Map<string, Set<string>>();

  const cardViews: VaultCardView[] = cards.map((card) => {
    const fileName = cardIdToFile.get(card.id) ?? safeNoteName(card.id);
    const excerpts = card.evidence.map((item) => item.excerpt_redacted);
    // Scan only the human-readable text we are about to render; raw_pointer is never
    // included here and never rendered.
    const scanTarget = {
      statement: card.statement,
      trigger: card.trigger,
      preconditions: card.preconditions,
      steps: card.steps,
      postconditions: card.postconditions,
      fallback: card.fallback,
      not_applicable: card.not_applicable,
      carrier_rationale: card.carrier_rationale,
      rationale: card.lifecycle.rationale,
      // scope.target is free-text rendered via scopeLabel(); scan it too so a
      // path/secret accidentally landing there triggers the same card downgrade.
      scope_target: card.scope.target,
      excerpts,
    };
    const findings = findExportLeakage(scanTarget);
    const redacted = findings.length > 0;
    if (redacted) {
      leakWarnings.push({
        id: card.id,
        kind: "card",
        findings: findings.length,
      });
    }

    const evidence: VaultEvidenceView[] = card.evidence.map((item) => {
      // Resolve the episode(s) this evidence belongs to: prefer an explicit episode_id,
      // otherwise match shared event_ids. A piece of evidence is usually within one
      // episode, but event_ids can span a boundary, so collect the distinct set.
      const matched = new Set<string>();
      const direct = item.episode_id
        ? episodeIdToFile.get(item.episode_id)
        : undefined;
      if (direct) matched.add(direct);
      for (const eventId of item.event_ids) {
        const file = eventToEpisodeFile.get(eventId);
        if (file) matched.add(file);
      }
      for (const file of matched) {
        const set = citedBy.get(file) ?? new Set<string>();
        set.add(fileName);
        citedBy.set(file, set);
      }
      return {
        type: item.evidence_type,
        role: item.evidence_role,
        authority: item.source_authority,
        fromCorrection: item.from_correction,
        crossProject: item.cross_project,
        excerpt: redacted ? null : item.excerpt_redacted,
        episodeFile: [...matched][0] ?? null,
      };
    });

    const conflictsRaw = card.conflicts_with;
    const conflicts = conflictsRaw
      .map((id) => cardIdToFile.get(id))
      .filter((name): name is string => Boolean(name));
    const episodeRefs = [
      ...new Set(
        evidence
          .map((item) => item.episodeFile)
          .filter((name): name is string => Boolean(name)),
      ),
    ];

    return {
      id: card.id,
      fileName,
      kind: card.kind,
      status: card.lifecycle.status,
      scope: redacted ? card.scope.level : scopeLabel(card.scope),
      scopeLevel: card.scope.level,
      automationLevel: card.automation_level,
      carrier: card.recommended_carrier,
      carrierRationale: redacted ? SAFE_PLACEHOLDER : card.carrier_rationale,
      statement: redacted ? SAFE_PLACEHOLDER : card.statement,
      trigger: redacted ? [] : card.trigger,
      preconditions: redacted ? [] : card.preconditions,
      steps: redacted ? [] : card.steps,
      postconditions: redacted ? [] : card.postconditions,
      fallback: redacted ? [] : card.fallback,
      notApplicable: redacted ? [] : card.not_applicable,
      stability: card.stability,
      sensitivity: card.sensitivity,
      confidence: card.scoring?.confidence_score ?? null,
      impact: card.scoring?.impact_score ?? null,
      risk: card.scoring?.risk_score ?? null,
      evidence,
      conflicts,
      conflictsRaw,
      episodeRefs,
      firstSeen: card.lifecycle.first_seen,
      lastSeen: card.lifecycle.last_seen,
      rationale: redacted ? null : card.lifecycle.rationale,
      redactedForSafety: redacted,
    };
  });

  const episodeViews: VaultEpisodeView[] = episodes.map((episode) => {
    const findings = findExportLeakage({
      user_goal: episode.user_goal,
      project: episode.project_redacted,
    });
    const redacted = findings.length > 0;
    if (redacted) {
      leakWarnings.push({
        id: episode.id,
        kind: "episode",
        findings: findings.length,
      });
    }
    const fileName =
      episodeIdToFile.get(episode.id) ?? `episode-${safeNoteName(episode.id)}`;
    return {
      id: episode.id,
      fileName,
      source: episode.source,
      taskType: episode.task_type,
      outcome: episode.outcome,
      project: redacted ? SAFE_PLACEHOLDER : episode.project_redacted,
      userGoal: redacted ? SAFE_PLACEHOLDER : episode.user_goal,
      timeRange: episode.time_range,
      boundaryReason: episode.boundary_reason,
      citedBy: [...(citedBy.get(fileName) ?? new Set<string>())].sort(),
      redactedForSafety: redacted,
    };
  });

  const byKind: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  for (const card of cardViews) {
    byKind[card.kind] = (byKind[card.kind] ?? 0) + 1;
    byStatus[card.status] = (byStatus[card.status] ?? 0) + 1;
  }

  return {
    generatedAt: options.generatedAt,
    cards: cardViews,
    episodes: episodeViews,
    counts: {
      cards: cardViews.length,
      episodes: episodeViews.length,
      byKind,
      byStatus,
      redactedForSafety: leakWarnings.length,
    },
    leakWarnings,
  };
}

function frontmatter(record: Record<string, unknown>): string {
  // yaml.stringify handles quoting/escaping of arbitrary string values correctly.
  return `---\n${stringify(record).trimEnd()}\n---`;
}

function bulletSection(title: string, items: string[]): string[] {
  if (items.length === 0) return [];
  return ["", `## ${title}`, ...items.map((item) => `- ${item}`)];
}

export function renderCardNote(card: VaultCardView): string {
  const lines: string[] = [
    frontmatter({
      id: card.id,
      kind: card.kind,
      status: card.status,
      scope: card.scope,
      automation_level: card.automationLevel,
      carrier: card.carrier,
      confidence: card.confidence,
      impact: card.impact,
      risk: card.risk,
      stability: card.stability,
      sensitivity: card.sensitivity,
      evidence: card.evidence.length,
      tags: [
        "octoperson/card",
        `kind/${card.kind}`,
        `status/${card.status}`,
        `scope/${card.scopeLevel}`,
      ],
    }),
    "",
    `# ${card.statement}`,
    "",
    `> [!info] ${card.kind} · ${card.status} · ${card.scope} · ${card.automationLevel} · carrier: ${card.carrier}`,
  ];
  if (card.redactedForSafety) {
    lines.push(
      "",
      "> [!warning] This card was downgraded to a safe placeholder because a leak scan flagged its text.",
    );
  }
  const scoreBits = [
    card.confidence !== null
      ? `confidence ${card.confidence.toFixed(2)}`
      : null,
    card.impact !== null ? `impact ${card.impact.toFixed(2)}` : null,
    card.risk !== null ? `risk ${card.risk.toFixed(2)}` : null,
  ].filter((bit): bit is string => Boolean(bit));
  if (scoreBits.length > 0)
    lines.push("", `**Scores:** ${scoreBits.join(" · ")}`);

  lines.push(...bulletSection("Trigger", card.trigger));
  lines.push(...bulletSection("Preconditions", card.preconditions));
  if (card.steps.length > 0) {
    lines.push(
      "",
      "## Steps",
      ...card.steps.map((step, index) => `${index + 1}. ${step}`),
    );
  }
  lines.push(...bulletSection("Postconditions", card.postconditions));
  lines.push(
    ...bulletSection("Anti-patterns / Not applicable", card.notApplicable),
  );
  lines.push(...bulletSection("Fallback", card.fallback));

  if (card.carrier !== "none" || card.carrierRationale) {
    lines.push(
      "",
      "## Carrier",
      `**${card.carrier}** — ${card.carrierRationale}`,
    );
  }

  if (card.conflictsRaw.length > 0) {
    lines.push(
      "",
      "## Conflicts with",
      ...card.conflictsRaw.map((id) => {
        const file = card.conflicts.find((name) => name === safeNoteName(id));
        return file ? `- [[${file}]]` : `- ${id} (not in pack)`;
      }),
    );
  }

  if (card.evidence.length > 0) {
    lines.push("", `## Evidence (${card.evidence.length})`);
    for (const item of card.evidence) {
      const badges = [
        item.type,
        item.role,
        item.authority,
        item.fromCorrection ? "from-correction" : null,
        item.crossProject ? "cross-project" : null,
      ]
        .filter((bit): bit is string => Boolean(bit))
        .join(" · ");
      const excerpt = item.excerpt ? ` — "${item.excerpt}"` : "";
      const link = item.episodeFile ? ` → [[${item.episodeFile}]]` : "";
      lines.push(`- ${badges}${excerpt}${link}`);
    }
  }

  lines.push(
    "",
    "## Lifecycle",
    `- first seen: ${card.firstSeen}`,
    `- last seen: ${card.lastSeen}`,
  );
  if (card.rationale) lines.push(`- rationale: ${card.rationale}`);

  return `${lines.join("\n")}\n`;
}

export function renderEpisodeNote(episode: VaultEpisodeView): string {
  const lines: string[] = [
    frontmatter({
      id: episode.id,
      source: episode.source,
      task_type: episode.taskType,
      outcome: episode.outcome,
      project: episode.project,
      tags: [
        "octoperson/episode",
        `source/${episode.source}`,
        `task/${episode.taskType}`,
        `outcome/${episode.outcome}`,
      ],
    }),
    "",
    `# Episode: ${episode.userGoal}`,
    "",
    `- source: ${episode.source}`,
    `- task type: ${episode.taskType}`,
    `- outcome: ${episode.outcome}`,
    `- project: ${episode.project}`,
    `- time range: ${episode.timeRange[0]} → ${episode.timeRange[1]}`,
    `- boundary: ${episode.boundaryReason}`,
  ];
  if (episode.citedBy.length > 0) {
    lines.push(
      "",
      "## Cards citing this episode",
      ...episode.citedBy.map((file) => `- [[${file}]]`),
    );
  }
  return `${lines.join("\n")}\n`;
}

export function renderVaultReadme(model: VaultModel): string {
  const kindRows = Object.entries(model.counts.byKind)
    .sort()
    .map(([kind, count]) => `| ${kind} | ${count} |`);
  const statusRows = Object.entries(model.counts.byStatus)
    .sort()
    .map(([status, count]) => `| ${status} | ${count} |`);
  const lines: string[] = [
    "# OctoPerson Workflow Pack — Vault",
    "",
    `Generated at ${model.generatedAt}. A browsable, cross-linked view of the compiled pack.`,
    "",
    "> Open this folder in Obsidian (the graph view shows the card↔conflict↔episode network),",
    "> or open `index.html` in any browser for a self-contained offline viewer.",
    "> This is a read-only inspection surface — review/accept/reject still happen in the CLI.",
    "",
    "## Counts",
    "",
    `- cards: **${model.counts.cards}**`,
    `- episodes: **${model.counts.episodes}**`,
    `- downgraded for safety: **${model.counts.redactedForSafety}**`,
    "",
    "### By kind",
    "",
    "| kind | count |",
    "| --- | --- |",
    ...kindRows,
    "",
    "### By status",
    "",
    "| status | count |",
    "| --- | --- |",
    ...statusRows,
    "",
    "## Cards",
    "",
    ...model.cards.map(
      (card) => `- [[${card.fileName}]] — ${card.statement} _(${card.status})_`,
    ),
  ];
  if (model.episodes.length > 0) {
    lines.push(
      "",
      "## Episodes",
      "",
      ...model.episodes.map(
        (episode) => `- [[${episode.fileName}]] — ${episode.userGoal}`,
      ),
    );
  }
  if (model.leakWarnings.length > 0) {
    lines.push(
      "",
      "## Safety notes",
      "",
      `${model.leakWarnings.length} item(s) were downgraded to a placeholder because a leak scan flagged their text. They appear with empty bodies; inspect the source locally.`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/** Escape a string for safe embedding inside an HTML `<script type="application/json">`. */
function escapeForScript(json: string): string {
  return json.replace(/</g, "\\u003c");
}

/**
 * Self-contained static viewer: a single HTML file with the model embedded as JSON and a
 * tiny vanilla-JS UI (search + kind/status filters + master-detail). No network, no CDN —
 * works offline by double-click. All card text is HTML-escaped at render time in the page.
 */
export function renderVaultViewerHtml(model: VaultModel): string {
  const data = escapeForScript(JSON.stringify(model));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>OctoPerson Vault</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font: 14px/1.5 -apple-system, system-ui, sans-serif; }
  header { padding: 12px 16px; border-bottom: 1px solid #8884; display: flex; gap: 12px; flex-wrap: wrap; align-items: center; }
  header h1 { font-size: 16px; margin: 0 12px 0 0; }
  header input, header select { padding: 4px 8px; font: inherit; }
  header input { flex: 1; min-width: 160px; }
  .muted { opacity: .6; }
  main { display: flex; height: calc(100vh - 54px); }
  #list { width: 38%; max-width: 460px; overflow: auto; border-right: 1px solid #8884; }
  #detail { flex: 1; overflow: auto; padding: 16px 24px; }
  .row { padding: 8px 16px; border-bottom: 1px solid #8881; cursor: pointer; }
  .row:hover, .row.active { background: #8882; }
  .row .stmt { font-weight: 600; }
  .badge { display: inline-block; font-size: 11px; padding: 1px 6px; border-radius: 8px; background: #8883; margin-right: 4px; }
  .badge.redacted { background: #d9534f88; }
  h2 { font-size: 18px; margin: 0 0 4px; }
  h3 { font-size: 13px; text-transform: uppercase; opacity: .7; margin: 18px 0 4px; }
  ul { margin: 4px 0; padding-left: 20px; }
  a { cursor: pointer; color: #4a83dd; text-decoration: none; }
  a:hover { text-decoration: underline; }
</style>
</head>
<body>
<header>
  <h1>OctoPerson Vault</h1>
  <input id="q" placeholder="search statements / steps…" />
  <select id="kind"></select>
  <select id="status"></select>
  <span class="muted" id="meta"></span>
</header>
<main>
  <div id="list"></div>
  <div id="detail"><p class="muted">Select a card.</p></div>
</main>
<script type="application/json" id="model">${data}</script>
<script>
(function () {
  var model = JSON.parse(document.getElementById("model").textContent);
  var cards = model.cards, byId = {}, byFile = {};
  cards.forEach(function (c) { byId[c.id] = c; byFile[c.fileName] = c; });
  var episodes = {}; model.episodes.forEach(function (e) { episodes[e.fileName] = e; });
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (m) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]; }); }
  function uniq(arr) { return arr.filter(function (v, i) { return arr.indexOf(v) === i; }); }
  function fill(sel, label, values) {
    sel.innerHTML = '<option value="">' + label + '</option>' +
      values.map(function (v) { return '<option>' + esc(v) + '</option>'; }).join("");
  }
  fill(document.getElementById("kind"), "all kinds", uniq(cards.map(function (c) { return c.kind; })).sort());
  fill(document.getElementById("status"), "all status", uniq(cards.map(function (c) { return c.status; })).sort());
  document.getElementById("meta").textContent =
    model.counts.cards + " cards · " + model.counts.episodes + " episodes · " +
    model.counts.redactedForSafety + " redacted";

  var q = document.getElementById("q"), kind = document.getElementById("kind"), status = document.getElementById("status");
  var active = null;
  function matches(c) {
    var text = (c.statement + " " + c.steps.join(" ") + " " + c.trigger.join(" ")).toLowerCase();
    return (!q.value || text.indexOf(q.value.toLowerCase()) >= 0) &&
      (!kind.value || c.kind === kind.value) && (!status.value || c.status === status.value);
  }
  function list() {
    var html = cards.filter(matches).map(function (c) {
      return '<div class="row" data-file="' + esc(c.fileName) + '">' +
        '<div class="stmt">' + esc(c.statement) + '</div>' +
        '<div>' + badge(c.kind) + badge(c.status) + badge(c.scope) +
        (c.redactedForSafety ? '<span class="badge redacted">redacted</span>' : "") + '</div></div>';
    }).join("");
    document.getElementById("list").innerHTML = html || '<p class="muted" style="padding:16px">No matches.</p>';
  }
  function badge(t) { return '<span class="badge">' + esc(t) + '</span>'; }
  function listSection(title, items) {
    if (!items || !items.length) return "";
    return '<h3>' + esc(title) + '</h3><ul>' + items.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join("") + '</ul>';
  }
  function show(file) {
    var c = byFile[file]; if (!c) return;
    active = file;
    var s = [];
    if (c.confidence != null) s.push("confidence " + c.confidence.toFixed(2));
    if (c.impact != null) s.push("impact " + c.impact.toFixed(2));
    if (c.risk != null) s.push("risk " + c.risk.toFixed(2));
    var ev = c.evidence.map(function (e) {
      var line = [e.type, e.role, e.authority].filter(Boolean).join(" · ") +
        (e.excerpt ? ' — "' + esc(e.excerpt) + '"' : "");
      if (e.episodeFile && episodes[e.episodeFile]) {
        line += ' → <a data-ep="' + esc(e.episodeFile) + '">' + esc(episodes[e.episodeFile].userGoal) + "</a>";
      }
      return "<li>" + line + "</li>";
    }).join("");
    var conflicts = c.conflictsRaw.map(function (id) {
      var target = id.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
      return "<li>" + (byFile[target] ? '<a data-card="' + esc(target) + '">' + esc(id) + "</a>" : esc(id) + " (not in pack)") + "</li>";
    }).join("");
    document.getElementById("detail").innerHTML =
      '<h2>' + esc(c.statement) + "</h2>" +
      "<div>" + badge(c.kind) + badge(c.status) + badge(c.scope) + badge("carrier: " + c.carrier) + badge(c.automationLevel) +
      (c.redactedForSafety ? '<span class="badge redacted">redacted for safety</span>' : "") + "</div>" +
      (s.length ? "<p>" + esc(s.join(" · ")) + "</p>" : "") +
      listSection("Trigger", c.trigger) + listSection("Steps", c.steps) +
      listSection("Anti-patterns / Not applicable", c.notApplicable) + listSection("Fallback", c.fallback) +
      (c.carrierRationale ? "<h3>Carrier</h3><p>" + esc(c.carrier) + " — " + esc(c.carrierRationale) + "</p>" : "") +
      (conflicts ? "<h3>Conflicts with</h3><ul>" + conflicts + "</ul>" : "") +
      (ev ? "<h3>Evidence (" + c.evidence.length + ")</h3><ul>" + ev + "</ul>" : "") +
      "<h3>Lifecycle</h3><ul><li>first seen: " + esc(c.firstSeen) + "</li><li>last seen: " + esc(c.lastSeen) + "</li>" +
      (c.rationale ? "<li>rationale: " + esc(c.rationale) + "</li>" : "") + "</ul>";
    Array.prototype.forEach.call(document.querySelectorAll(".row"), function (r) {
      r.classList.toggle("active", r.getAttribute("data-file") === file); });
  }
  function showEpisode(file) {
    var e = episodes[file]; if (!e) return;
    document.getElementById("detail").innerHTML =
      "<h2>Episode: " + esc(e.userGoal) + "</h2>" +
      "<div>" + badge(e.source) + badge(e.taskType) + badge(e.outcome) + "</div>" +
      "<p>project: " + esc(e.project) + "<br>time: " + esc(e.timeRange[0]) + " → " + esc(e.timeRange[1]) + "</p>" +
      (e.citedBy.length ? "<h3>Cards citing this episode</h3><ul>" + e.citedBy.map(function (f) {
        return '<li><a data-card="' + esc(f) + '">' + esc((byFile[f] || {}).statement || f) + "</a></li>"; }).join("") + "</ul>" : "");
  }
  document.addEventListener("click", function (ev) {
    var row = ev.target.closest(".row");
    if (row) { show(row.getAttribute("data-file")); return; }
    if (ev.target.dataset.card) { show(ev.target.dataset.card); }
    else if (ev.target.dataset.ep) { showEpisode(ev.target.dataset.ep); }
  });
  q.addEventListener("input", list); kind.addEventListener("change", list); status.addEventListener("change", list);
  list();
})();
</script>
</body>
</html>
`;
}

export interface VaultWriteOptions {
  vaultDir: string;
  cards: WorkflowCard[];
  episodes: Episode[];
  generatedAt: string;
}

export interface VaultWriteResult {
  vaultDir: string;
  viewer: string;
  readme: string;
  files: number;
  counts: VaultModel["counts"];
  leakWarnings: VaultModel["leakWarnings"];
}

/** Render the vault model and write README.md + index.html + per-card / per-episode notes. */
export async function writeVault(
  options: VaultWriteOptions,
): Promise<VaultWriteResult> {
  const model = buildVaultModel(options.cards, options.episodes, {
    generatedAt: options.generatedAt,
  });
  const cardsDir = join(options.vaultDir, "cards");
  const episodesDir = join(options.vaultDir, "episodes");
  await mkdir(cardsDir, { recursive: true });
  await mkdir(episodesDir, { recursive: true });

  const readmePath = join(options.vaultDir, "README.md");
  const viewerPath = join(options.vaultDir, "index.html");
  await writeFile(readmePath, renderVaultReadme(model));
  await writeFile(viewerPath, renderVaultViewerHtml(model));
  for (const card of model.cards) {
    await writeFile(
      join(cardsDir, `${card.fileName}.md`),
      renderCardNote(card),
    );
  }
  for (const episode of model.episodes) {
    await writeFile(
      join(episodesDir, `${episode.fileName}.md`),
      renderEpisodeNote(episode),
    );
  }

  return {
    vaultDir: options.vaultDir,
    viewer: viewerPath,
    readme: readmePath,
    files: 2 + model.cards.length + model.episodes.length,
    counts: model.counts,
    leakWarnings: model.leakWarnings,
  };
}
