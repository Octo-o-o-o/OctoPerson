import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { readOpenClawSources } from "../openclaw.js";

describe("Phase 12 OpenClaw connector", () => {
  it("reads workspace and memory markdown while leaving sqlite as descriptor-only", async () => {
    const root = join(tmpdir(), `octoperson-openclaw-${Date.now()}`);
    await mkdir(join(root, "memory"), { recursive: true });
    await mkdir(join(root, "skills", "local"), { recursive: true });
    await writeFile(join(root, "MEMORY.md"), "Always plan first.");
    await writeFile(
      join(root, "memory", "2026-06-04-1200.md"),
      "Daily memory cite sources.",
    );
    await writeFile(
      join(root, "skills", "local", "SKILL.md"),
      "Skill content.",
    );
    await writeFile(join(root, "state.sqlite"), "not parsed");

    const result = await readOpenClawSources(root);
    expect(result.events.length).toBeGreaterThanOrEqual(3);
    expect(
      result.sources.some((source) => source.kind === "agent_sqlite"),
    ).toBe(true);
    expect(
      result.warnings.some((warning) =>
        warning.includes("sqlite source discovered"),
      ),
    ).toBe(true);
  });
});
