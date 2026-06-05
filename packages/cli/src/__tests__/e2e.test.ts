import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  runApply,
  runCompile,
  runDistill,
  runEval,
  runIndex,
  runReview,
  runRollback,
  runScan,
} from "../workflow.js";

describe("Phase 14 end-to-end integration", () => {
  it("runs the full public path with at least ten reviewable cards", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-e2e-"));
    const fixture = join(dir, "codex.jsonl");
    const userMessages = [
      "复杂任务先给方案再实施。",
      "调研必须有来源，不要编。",
      "未实际运行测试时不能说测试通过。",
      "生成文件后请给文件路径。",
      ...Array.from(
        { length: 8 },
        (_, index) => `必须遵守本地工作偏好 ${index}`,
      ),
    ];
    await writeFile(
      fixture,
      [
        JSON.stringify({
          type: "session_meta",
          payload: { id: "s1", cwd: "/tmp/project" },
          timestamp: "2026-06-04T00:00:00Z",
        }),
        ...userMessages.map((text, index) =>
          JSON.stringify({
            type: "user_message",
            payload: { type: "user_message", text },
            timestamp: `2026-06-04T00:${String(index + 1).padStart(2, "0")}:00Z`,
          }),
        ),
      ].join("\n"),
    );

    await runScan({
      outDir: dir,
      sources: ["codex"],
      maxFiles: 1,
      maxLines: 100,
      fixture,
      fixtureSource: "codex",
    });
    await expect(runIndex(dir)).resolves.toMatchObject({
      stats: { events: 13 },
    });
    const distilled = await runDistill(dir);
    expect(distilled.cards).toBeGreaterThanOrEqual(10);
    const reviewed = await runReview(dir, true);
    expect(reviewed.cards).toBeGreaterThanOrEqual(10);
    await expect(runCompile(dir)).resolves.toMatchObject({ ok: true });
    const apply = await runApply(dir, join(dir, "targets"), true);
    expect(apply.applied).toBe(2);
    await expect(runEval(dir)).resolves.toMatchObject({ passed: true });
    await runRollback(apply.manifests);
    expect(await readFile(join(dir, "targets", "CLAUDE.md"), "utf8")).toContain(
      "bootstrap",
    );
  });
});
