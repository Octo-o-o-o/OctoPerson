import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { readHermesSources } from "../hermes.js";

describe("Phase 13 Hermes connector", () => {
  it("reads memories and skills while leaving state.db descriptor-only", async () => {
    const root = join(tmpdir(), `octoperson-hermes-${Date.now()}`);
    await mkdir(join(root, "memories"), { recursive: true });
    await mkdir(join(root, "skills", "local"), { recursive: true });
    await writeFile(
      join(root, "memories", "MEMORY.md"),
      "Keep memory concise.",
    );
    await writeFile(join(root, "memories", "USER.md"), "User prefers sources.");
    await writeFile(join(root, "SOUL.md"), "Soul content.");
    await writeFile(
      join(root, "skills", "local", "SKILL.md"),
      "Skill content.",
    );
    await writeFile(join(root, "state.db"), "not parsed");

    const result = await readHermesSources(root);
    expect(result.events.length).toBeGreaterThanOrEqual(4);
    expect(result.sources.some((source) => source.kind === "state_db")).toBe(
      true,
    );
    expect(
      result.warnings.some((warning) =>
        warning.includes("state.db discovered"),
      ),
    ).toBe(true);
  });
});
