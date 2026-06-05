import { segmentEventsIntoEpisodes } from "@octoperson/core";
import { describe, expect, it } from "vitest";
import { parseClaudeCodeJsonl } from "../claudeCode.js";
import { parseCodexJsonl } from "../codex.js";
import type { JsonlLine } from "../jsonl.js";

function lines(values: unknown[]): JsonlLine[] {
  return values.map((value, index) => ({
    raw: typeof value === "string" ? value : JSON.stringify(value),
    lineNumber: index + 1,
    byteOffset: index * 100,
  }));
}

describe("Claude Code connector", () => {
  it("parses known, unknown, and corrupted lines without leaking raw secrets", () => {
    const result = parseClaudeCodeJsonl(
      lines([
        {
          type: "user",
          version: "2.1.77",
          cwd: "/Users/example/Work/OctoPerson",
          gitBranch: "main",
          sessionId: "s1",
          uuid: "u1",
          parentUuid: null,
          timestamp: "2026-06-04T00:00:00Z",
          message: {
            content: "请先给方案，测试 key sk-abcdefghijklmnopqrstuvwxyz123456",
          },
        },
        {
          type: "assistant",
          cwd: "/Users/example/Work/OctoPerson",
          sessionId: "s1",
          timestamp: "2026-06-04T00:01:00Z",
          message: { content: [{ type: "text", text: "方案如下" }] },
        },
        {
          type: "new-official-type",
          cwd: "/Users/example/Work/OctoPerson",
          sessionId: "s1",
          timestamp: "2026-06-04T00:02:00Z",
          content: "future payload",
        },
        "{broken",
      ]),
    );
    expect(result.warnings).toHaveLength(1);
    expect(result.unknownCount).toBe(1);
    expect(result.events[0]?.content_redacted).toContain(
      "<REDACTED:openai_key>",
    );
    expect(result.events[0]?.content_redacted).not.toContain(
      "abcdefghijklmnopqrstuvwxyz123456",
    );
  });
});

describe("Codex connector", () => {
  it("deduplicates agent messages, strips IDE context, and summarizes tool output", () => {
    const result = parseCodexJsonl(
      lines([
        {
          type: "session_meta",
          payload: {
            id: "c1",
            cwd: "/Users/example/Work/OctoPerson",
            timestamp: "2026-06-04T00:00:00Z",
          },
        },
        {
          type: "event_msg",
          payload: {
            type: "user_message",
            text: "IDE stuff\n## My request for Codex:\n请实现并测试",
            timestamp: "2026-06-04T00:01:00Z",
          },
        },
        {
          type: "event_msg",
          payload: {
            type: "agent_message",
            text: "我会先计划",
            timestamp: "2026-06-04T00:02:00Z",
          },
        },
        {
          type: "response_item",
          item: {
            type: "message",
            content: "我会先计划",
            timestamp: "2026-06-04T00:02:01Z",
          },
        },
        {
          type: "response_item",
          item: {
            type: "function_call_output",
            output: "tests passed",
            exit_code: 0,
            timestamp: "2026-06-04T00:03:00Z",
          },
        },
      ]),
    );
    expect(
      result.events.filter((event) => event.event_type === "assistant_message"),
    ).toHaveLength(1);
    expect(
      result.events.find((event) => event.event_type === "user_message")
        ?.content_redacted,
    ).toBe("请实现并测试");
    expect(
      result.events.find((event) => event.event_type === "tool_result")
        ?.tool_result_summary?.output_class,
    ).toBe("test_pass");
  });
});

describe("Episode segmenter", () => {
  it("splits a mixed long session at explicit task switches and time gaps", () => {
    const parsed = parseClaudeCodeJsonl(
      lines([
        {
          type: "user",
          cwd: "/tmp/repo",
          sessionId: "s2",
          timestamp: "2026-06-04T00:00:00Z",
          message: { content: "请实现代码" },
        },
        {
          type: "assistant",
          cwd: "/tmp/repo",
          sessionId: "s2",
          timestamp: "2026-06-04T00:00:30Z",
          message: {
            content: [
              {
                type: "tool_use",
                name: "Read",
                input: { file_path: "src/a.ts" },
              },
            ],
          },
        },
        {
          type: "assistant",
          cwd: "/tmp/repo",
          sessionId: "s2",
          timestamp: "2026-06-04T00:01:00Z",
          message: { content: "done" },
        },
        {
          type: "user",
          cwd: "/tmp/repo",
          sessionId: "s2",
          timestamp: "2026-06-04T01:00:00Z",
          message: { content: "另一个任务，调研资料" },
        },
        {
          type: "assistant",
          cwd: "/tmp/repo",
          sessionId: "s2",
          timestamp: "2026-06-04T01:00:30Z",
          message: { content: "我会检索来源" },
        },
        {
          type: "assistant",
          cwd: "/tmp/repo",
          sessionId: "s2",
          timestamp: "2026-06-04T01:01:00Z",
          message: { content: "summary" },
        },
      ]),
    );
    const episodes = segmentEventsIntoEpisodes(parsed.events, {
      segmenterVersion: "segmenter-v1",
      createId: () => `episode-${Math.random()}`,
    });
    expect(episodes.length).toBeGreaterThanOrEqual(2);
    expect(episodes[1]?.task_type).toBe("research");
  });
});
