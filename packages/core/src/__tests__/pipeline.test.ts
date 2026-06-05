import { parseClaudeCodeJsonl } from "@octoperson/connectors";
import { describe, expect, it } from "vitest";

import {
  applyCarrierStrategy,
  compileContextBudget,
  consolidateCandidates,
  extractRuleSignalCandidates,
  segmentEventsIntoEpisodes,
} from "../index.js";

describe("Phase 4-6 extraction and strategy pipeline", () => {
  it("extracts rule-signal candidates without a model and routes carriers", () => {
    let id = 0;
    const events = parseClaudeCodeJsonl([
      {
        raw: JSON.stringify({
          type: "user",
          cwd: "/tmp/a",
          sessionId: "s1",
          timestamp: "2026-06-04T00:00:00Z",
          message: { content: "复杂任务请先给方案，不要直接改" },
        }),
        lineNumber: 1,
        byteOffset: 0,
      },
      {
        raw: JSON.stringify({
          type: "assistant",
          cwd: "/tmp/a",
          sessionId: "s1",
          timestamp: "2026-06-04T00:01:00Z",
          message: { content: "方案如下" },
        }),
        lineNumber: 2,
        byteOffset: 100,
      },
      {
        raw: JSON.stringify({
          type: "user",
          cwd: "/tmp/b",
          sessionId: "s2",
          timestamp: "2026-06-04T00:02:00Z",
          message: { content: "调研必须有来源，不要编" },
        }),
        lineNumber: 3,
        byteOffset: 200,
      },
    ]).events;
    const episodes = segmentEventsIntoEpisodes(events, {
      segmenterVersion: "segmenter-v1",
      createId: () => {
        id += 1;
        return `episode-${id}`;
      },
    });
    const candidates = extractRuleSignalCandidates(episodes, events, {
      sourceSnapshotId: "snapshot-1",
      scanProfileId: "default",
      extractorVersion: "rules-v1",
      now: "2026-06-04T00:00:00Z",
      createId: () => {
        id += 1;
        return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
      },
    });

    expect(candidates.map((candidate) => candidate.id)).toEqual([
      "plan_then_implement",
      "research_with_sources",
    ]);
    expect(candidates.every((candidate) => candidate.evidence.length > 0)).toBe(
      true,
    );

    const [firstCandidate, secondCandidate] = candidates;
    expect(firstCandidate).toBeDefined();
    expect(secondCandidate).toBeDefined();

    if (!firstCandidate || !secondCandidate) {
      throw new Error("expected rule extraction candidates");
    }

    const consolidated = consolidateCandidates([
      firstCandidate,
      secondCandidate,
      firstCandidate,
    ]);
    expect(consolidated).toHaveLength(2);

    const routed = applyCarrierStrategy(consolidated);
    expect(routed.some((card) => card.exports.agent_skill)).toBe(true);

    const allocations = compileContextBudget(routed);
    expect(allocations.every((allocation) => allocation.included)).toBe(true);
  });
});
