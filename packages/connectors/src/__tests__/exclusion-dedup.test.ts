import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { parseCodexJsonl } from "../codex.js";
import { discoverOpenClawSources } from "../openclaw.js";

function codexLine(text: string, line: number) {
  return {
    raw: JSON.stringify({
      type: "response_item",
      payload: { type: "agent_message", text },
    }),
    lineNumber: line,
    byteOffset: line * 100,
  };
}

describe("codex assistant dedup keys on raw text (P1-1 regression)", () => {
  it("keeps two distinct messages that redact to the same placeholder", () => {
    const result = parseCodexJsonl([
      codexLine("key sk-AAAAAAAAAAAAAAAAAAAAAAAA", 1),
      codexLine("key sk-BBBBBBBBBBBBBBBBBBBBBBBB", 2),
    ]);
    const assistant = result.events.filter(
      (event) => event.event_type === "assistant_message",
    );
    // Both redact to "key <REDACTED:openai_key>"; dedup on raw text must keep both.
    expect(assistant).toHaveLength(2);
    expect(assistant[0]?.content_redacted).toContain("<REDACTED:openai_key>");
  });

  it("still dedups a genuine double-emit of identical raw text", () => {
    const result = parseCodexJsonl([
      codexLine("identical assistant reply", 1),
      codexLine("identical assistant reply", 2),
    ]);
    const assistant = result.events.filter(
      (event) => event.event_type === "assistant_message",
    );
    expect(assistant).toHaveLength(1);
  });
});

describe("openclaw L1 source exclusion (P0 regression)", () => {
  it("never discovers files under a credentials/ directory", async () => {
    const root = await mkdtemp(join(tmpdir(), "octoperson-oc-"));
    await mkdir(join(root, "wiki", "credentials"), { recursive: true });
    await writeFile(join(root, "wiki", "note.md"), "normal wiki note");
    await writeFile(
      join(root, "wiki", "credentials", "secret.md"),
      "AKIAEXAMPLE0123456789 do not read",
    );
    const sources = await discoverOpenClawSources(root);
    const paths = sources.map((source) => source.path);
    expect(paths.some((path) => path.endsWith("note.md"))).toBe(true);
    expect(paths.some((path) => path.includes("credentials"))).toBe(false);
  });
});
