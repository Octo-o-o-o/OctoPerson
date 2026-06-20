import { describe, expect, it } from "vitest";

import {
  evaluateInstructionMintGate,
  extractRuleSignalCandidates,
} from "../extraction.js";
import type { Event, MintGateSkip } from "../index.js";

function makeEvent(content: string, over: Partial<Event> = {}): Event {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    source: "claude_code",
    source_version: null,
    session_id: "s0",
    uuid: null,
    parent_uuid: null,
    project_path_hash: "p0",
    project_path_redacted: "<path:p0>",
    git_branch: null,
    timestamp: "2026-06-04T00:00:00Z",
    role: "user",
    event_type: "user_message",
    content_redacted: content,
    raw_pointer: "jsonl:p0:1",
    sensitivity: "low",
    schema_version: "1.0",
    raw_type: "user",
    unknown_payload_pointer: null,
    parse_warnings: [],
    ...over,
  };
}

const extractOptions = {
  sourceSnapshotId: "snapshot-1",
  scanProfileId: "default",
  extractorVersion: "rules-v1",
  now: "2026-06-04T00:00:00Z",
  createId: (() => {
    let id = 0;
    return () => {
      id += 1;
      return `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`;
    };
  })(),
};

describe("instruction mint gate", () => {
  it("mints a soft standing preference without a one-off marker", () => {
    const decision = evaluateInstructionMintGate(
      "尽量保持函数简洁，避免过度抽象",
      [makeEvent("尽量保持函数简洁，避免过度抽象")],
    );
    expect(decision).toEqual({ mint: true, reason: "retained" });
  });

  it("skips a clear one-off task request", () => {
    const decision = evaluateInstructionMintGate(
      "请帮我看一下这个报错是什么原因",
      [makeEvent("请帮我看一下这个报错是什么原因")],
    );
    expect(decision).toEqual({ mint: false, reason: "one-off task phrasing" });
  });

  it("rescues a one-off-phrased statement that recurs across projects", () => {
    const decision = evaluateInstructionMintGate("帮我把这里改成 async", [
      makeEvent("帮我把这里改成 async", { project_path_hash: "p0" }),
      makeEvent("帮我把这里改成 async", { project_path_hash: "p1" }),
    ]);
    expect(decision).toEqual({
      mint: true,
      reason: "recurring despite one-off phrasing",
    });
  });

  it("rescues a one-off-phrased statement seen across three distinct sessions", () => {
    const decision = evaluateInstructionMintGate("帮我跑一下测试", [
      makeEvent("帮我跑一下测试", { session_id: "s1" }),
      makeEvent("帮我跑一下测试", { session_id: "s2" }),
      makeEvent("帮我跑一下测试", { session_id: "s3" }),
    ]);
    expect(decision.mint).toBe(true);
    expect(decision.reason).toBe("recurring despite one-off phrasing");
  });

  it("does not rescue a one-off re-sent within a single session", () => {
    const decision = evaluateInstructionMintGate("帮我看下这个报错", [
      makeEvent("帮我看下这个报错", { session_id: "s1" }),
      makeEvent("帮我看下这个报错", { session_id: "s1" }),
      makeEvent("帮我看下这个报错", { session_id: "s1" }),
    ]);
    expect(decision).toEqual({ mint: false, reason: "one-off task phrasing" });
  });

  it("does not treat an English standing rule as a one-off task", () => {
    const decision = evaluateInstructionMintGate(
      "Never use this pattern in async code",
      [makeEvent("Never use this pattern in async code")],
    );
    expect(decision.mint).toBe(true);
  });

  it("rescues a standing-rule preference phrased with a soft action verb", () => {
    const decision = evaluateInstructionMintGate("每次改完都要跑一下测试", [
      makeEvent("每次改完都要跑一下测试"),
    ]);
    expect(decision).toEqual({
      mint: true,
      reason: "standing-rule marker despite one-off phrasing",
    });
  });

  it("rescues a '必须' rule even with one-off phrasing in a single session", () => {
    const decision = evaluateInstructionMintGate(
      "必须先把敏感信息删一下再提交",
      [makeEvent("必须先把敏感信息删一下再提交", { session_id: "s1" })],
    );
    expect(decision.mint).toBe(true);
  });

  it("gates one-off candidates out of extraction while keeping real preferences", () => {
    const skips: MintGateSkip[] = [];
    const cards = extractRuleSignalCandidates(
      [],
      [
        makeEvent("请务必用简体中文回复，先给结论。", {
          id: "00000000-0000-4000-8000-0000000000aa",
        }),
        makeEvent("请帮我看下这个 bug 怎么修。", {
          id: "00000000-0000-4000-8000-0000000000bb",
          session_id: "s1",
          raw_pointer: "jsonl:p0:2",
        }),
      ],
      { ...extractOptions, recordMintSkip: (skip) => skips.push(skip) },
    );

    const instructionCards = cards.filter((card) =>
      card.id.startsWith("instruction_"),
    );
    expect(instructionCards).toHaveLength(1);
    expect(instructionCards[0]?.statement).toContain("简体中文");

    expect(skips).toHaveLength(1);
    expect(skips[0]?.reason).toBe("one-off task phrasing");
    expect(skips[0]?.statement).toContain("bug");
  });
});
