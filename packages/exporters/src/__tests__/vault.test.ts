import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  applyCarrierStrategy,
  type Episode,
  type Event,
  extractRuleSignalCandidates,
  type WorkflowCard,
} from "@octoperson/core";
import { describe, expect, it } from "vitest";

import {
  buildVaultModel,
  renderCardNote,
  renderVaultViewerHtml,
  safeNoteName,
  writeVault,
} from "../index.js";

function makeEvent(content: string, id: string): Event {
  return {
    id,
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
    content_redacted: content,
    raw_pointer: "jsonl:p1:1",
    sensitivity: "low",
    schema_version: "1.0",
    raw_type: "user",
    unknown_payload_pointer: null,
    parse_warnings: [],
  };
}

function makeEpisode(id: string): Episode {
  return {
    id,
    source: "codex",
    project_redacted: "<path:p1>",
    time_range: ["2026-06-04T00:00:00Z", "2026-06-04T00:05:00Z"],
    user_goal: "ship the feature",
    task_type: "code",
    outcome: "success",
    event_ids: ["evt-1"],
    privacy_class: "normal",
    schema_version: "1.0",
    parent_session_id: "s1",
    parent_episode_id: null,
    boundary_reason: "task_switch",
    segmenter_version: "segmenter-v1",
    segmentation_confidence: "high",
    segment_warnings: [],
    manual_override: false,
  };
}

/** A real pipeline-built card to use as a fixture base (then override fields per scenario). */
function baseCard(): WorkflowCard {
  let id = 0;
  const cards = applyCarrierStrategy(
    extractRuleSignalCandidates(
      [],
      [
        makeEvent(
          "复杂任务请先给方案。未实际运行测试时不能说测试通过。",
          "evt-1",
        ),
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
  );
  const card = cards[0];
  if (!card || card.evidence.length === 0) {
    throw new Error("expected a pipeline card with evidence");
  }
  return card;
}

const GENERATED_AT = "2026-06-17T00:00:00Z";

describe("vault exporter", () => {
  it("builds a model with conflict links, an episode reverse index, and counts", () => {
    const base = baseCard();
    const ep = makeEpisode("ep-1");
    const cardA: WorkflowCard = {
      ...base,
      id: "card-a",
      statement: "always run tests before claiming done",
      conflicts_with: [],
      evidence: base.evidence.map((item) => ({ ...item, episode_id: "ep-1" })),
    };
    const cardB: WorkflowCard = {
      ...base,
      id: "card-b",
      statement: "prefer planning first",
      conflicts_with: ["card-a"],
      evidence: [],
    };

    const model = buildVaultModel([cardA, cardB], [ep], {
      generatedAt: GENERATED_AT,
    });

    expect(model.counts.cards).toBe(2);
    expect(model.counts.episodes).toBe(1);
    const bView = model.cards.find((card) => card.id === "card-b");
    // conflict id resolves to the existing card's note basename
    expect(bView?.conflicts).toContain(safeNoteName("card-a"));
    // episode note lists the card that cites it
    expect(model.episodes[0]?.citedBy).toContain(safeNoteName("card-a"));
  });

  it("downgrades a card whose human text leaks a private path, never writing it", () => {
    const base = baseCard();
    const leaky: WorkflowCard = {
      ...base,
      id: "leaky",
      statement: "open /Users/alice/secret/config to fix",
    };
    const model = buildVaultModel([leaky], [], { generatedAt: GENERATED_AT });
    const view = model.cards[0];

    expect(view?.redactedForSafety).toBe(true);
    expect(view?.statement).toBe("[redacted for safety]");
    expect(model.counts.redactedForSafety).toBe(1);
    expect(model.leakWarnings[0]?.id).toBe("leaky");

    const note = renderCardNote(view as NonNullable<typeof view>);
    expect(note).not.toContain("/Users/");
  });

  it("renders an Obsidian note with frontmatter, steps and an episode backlink", () => {
    const base = baseCard();
    const ep = makeEpisode("ep-1");
    const card: WorkflowCard = {
      ...base,
      id: "card-a",
      statement: "always run tests before claiming done",
      steps: ["write the test", "run it", "read the output"],
      evidence: base.evidence.map((item) => ({ ...item, episode_id: "ep-1" })),
    };
    const model = buildVaultModel([card], [ep], { generatedAt: GENERATED_AT });
    const note = renderCardNote(model.cards[0] as VaultCardViewFixture);

    expect(note.startsWith("---\n")).toBe(true);
    expect(note).toContain("# always run tests before claiming done");
    expect(note).toContain("## Steps");
    expect(note).toContain("1. write the test");
    expect(note).toContain(`[[${model.episodes[0]?.fileName}]]`);
    expect(note).toContain("kind/");
  });

  it("embeds the model script-safely so card text cannot break out or inject", () => {
    const base = baseCard();
    const injected: WorkflowCard = {
      ...base,
      id: "x",
      statement: "</script><img src=x onerror=alert(1)> end",
    };
    const model = buildVaultModel([injected], [], {
      generatedAt: GENERATED_AT,
    });
    const html = renderVaultViewerHtml(model);

    // the injected closing tag is escaped, so it cannot terminate the data script block
    expect(html).not.toContain("</script><img");
    expect(html).toContain("\\u003c/script>");
    expect(html).toContain("<!doctype html>");
    expect(html).toContain('id="model"');
  });

  it("writes README, viewer and per-card/per-episode notes to disk", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-vault-"));
    const base = baseCard();
    const ep = makeEpisode("ep-1");
    const cardA: WorkflowCard = { ...base, id: "card-a", statement: "alpha" };
    const cardB: WorkflowCard = { ...base, id: "card-b", statement: "beta" };

    const result = await writeVault({
      vaultDir: dir,
      cards: [cardA, cardB],
      episodes: [ep],
      generatedAt: GENERATED_AT,
    });

    expect(result.files).toBe(2 + 2 + 1);
    expect(await readFile(join(dir, "README.md"), "utf8")).toContain(
      "# OctoPerson Workflow Pack — Vault",
    );
    expect(await readFile(join(dir, "index.html"), "utf8")).toContain(
      "<!doctype html>",
    );
    expect(await readFile(join(dir, "cards", "card-a.md"), "utf8")).toContain(
      "# alpha",
    );
    expect(
      await readFile(join(dir, "episodes", "episode-ep-1.md"), "utf8"),
    ).toContain("Episode: ship the feature");
  });
});

// Local alias so the cast in the render test reads clearly.
type VaultCardViewFixture = Parameters<typeof renderCardNote>[0];
