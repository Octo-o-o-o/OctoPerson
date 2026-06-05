import { parseClaudeCodeJsonl } from "@octoperson/connectors";
import { describe, expect, it } from "vitest";

import { LocalFtsIndex } from "../localIndex.js";

function event(content: string, line: number) {
  return {
    raw: JSON.stringify({
      type: "user",
      cwd: "/tmp/repo",
      sessionId: "s1",
      timestamp: "2026-06-04T00:00:00Z",
      message: { content },
    }),
    lineNumber: line,
    byteOffset: line * 100,
  };
}

describe("local index resilience (P1-2 regression)", () => {
  it("quarantines a residual-secret event without aborting the whole batch", () => {
    const events = parseClaudeCodeJsonl([
      event("plain redacted content one", 1),
      event("more redacted content two", 2),
      event("done three", 3),
    ]).events;
    // Inject a residual secret into the middle event (connector-level pass "missed" it).
    const withSecret = events.map((event, i) =>
      i === 1
        ? {
            ...event,
            content_redacted: "leaked sk-abcdefghijklmnopqrstuvwxyz0123456789",
          }
        : event,
    );
    const index = new LocalFtsIndex();
    index.addEvents(withSecret);
    // The two clean events are still indexed; the batch did not abort at the secret.
    expect(index.stats().events).toBe(2);
    expect(index.quarantinedEvents()).toHaveLength(1);
    expect(index.quarantinedEvents()[0]?.reason).toMatch(/unredacted/);
  });

  it("further-redacts benign private-path residue instead of dropping the event", () => {
    const [base] = parseClaudeCodeJsonl([event("placeholder", 1)]).events;
    if (!base) throw new Error("fixture missing");
    const index = new LocalFtsIndex();
    index.addEvent({
      ...base,
      // A leftover private path is benign (not a credential): re-redact in place, keep event.
      content_redacted: "see /Users/bob/.claude/projects/x for details",
    });
    expect(index.stats().events).toBe(1);
    expect(index.searchEvents("/Users/bob")).toHaveLength(0);
  });
});
