import { parseClaudeCodeJsonl } from "@octoperson/connectors";
import { segmentEventsIntoEpisodes } from "@octoperson/core";
import { describe, expect, it } from "vitest";
import { LocalFtsIndex } from "../localIndex.js";

describe("Phase 3 local index", () => {
  it("indexes only redacted Events and provides simple FTS-style search", () => {
    const parsed = parseClaudeCodeJsonl([
      {
        raw: JSON.stringify({
          type: "user",
          version: "2.1.77",
          cwd: "/Users/example/Work/OctoPerson",
          sessionId: "s1",
          timestamp: "2026-06-04T00:00:00Z",
          message: { content: "复杂任务先给方案，不要泄漏 user@example.com" },
        }),
        lineNumber: 1,
        byteOffset: 0,
      },
      {
        raw: JSON.stringify({
          type: "assistant",
          version: "2.1.77",
          cwd: "/Users/example/Work/OctoPerson",
          sessionId: "s1",
          timestamp: "2026-06-04T00:01:00Z",
          message: { content: "方案如下" },
        }),
        lineNumber: 2,
        byteOffset: 100,
      },
      {
        raw: JSON.stringify({
          type: "assistant",
          version: "2.1.77",
          cwd: "/Users/example/Work/OctoPerson",
          sessionId: "s1",
          timestamp: "2026-06-04T00:02:00Z",
          message: { content: "done" },
        }),
        lineNumber: 3,
        byteOffset: 200,
      },
    ]);
    const episodes = segmentEventsIntoEpisodes(parsed.events, {
      segmenterVersion: "segmenter-v1",
      createId: () => "episode-1",
    });
    const index = new LocalFtsIndex();
    index.addEvents(parsed.events);
    for (const episode of episodes) index.addEpisode(episode);
    expect(index.searchEvents("方案")).toHaveLength(2);
    expect(index.searchEvents("user@example.com")).toHaveLength(0);
    expect(index.stats()).toEqual({ events: 3, episodes: 1, evidence: 0 });
  });

  it("rejects unredacted secret-looking Event content", () => {
    const event = parseClaudeCodeJsonl([
      {
        raw: JSON.stringify({
          type: "user",
          cwd: "/tmp/repo",
          sessionId: "s2",
          timestamp: "2026-06-04T00:00:00Z",
          message: { content: "hello" },
        }),
        lineNumber: 1,
        byteOffset: 0,
      },
    ]).events[0];
    if (!event) throw new Error("fixture event missing");
    const index = new LocalFtsIndex();
    expect(() =>
      index.addEvent({
        ...event,
        content_redacted: "sk-abcdefghijklmnopqrstuvwxyz123456",
      }),
    ).toThrow(/unredacted/);
  });
});
