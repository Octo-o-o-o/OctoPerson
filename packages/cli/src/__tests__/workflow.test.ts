import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  runApply,
  runColdStart,
  runCompile,
  runDistill,
  runEval,
  runReview,
  runRollback,
  runScan,
} from "../workflow.js";

describe("Phase 11 CLI workflow", () => {
  it("runs scan through eval and rollback on a local JSONL fixture", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-cli-"));
    const fixture = join(dir, "codex.jsonl");
    await writeFile(
      fixture,
      [
        JSON.stringify({
          type: "session_meta",
          payload: { id: "s1", cwd: "/tmp/project" },
          timestamp: "2026-06-04T00:00:00Z",
        }),
        JSON.stringify({
          type: "user_message",
          payload: {
            type: "user_message",
            text: "复杂任务请先给方案。调研必须有来源。生成文件要给路径。未跑测试不能说通过。",
          },
          timestamp: "2026-06-04T00:01:00Z",
        }),
      ].join("\n"),
    );

    await expect(
      runScan({
        outDir: dir,
        sources: ["codex"],
        maxFiles: 1,
        maxLines: 10,
        fixture,
        fixtureSource: "codex",
      }),
    ).resolves.toMatchObject({ events: 2 });
    await expect(runDistill(dir)).resolves.toMatchObject({
      cards: expect.any(Number),
    });
    await expect(runReview(dir, true)).resolves.toMatchObject({
      cards: expect.any(Number),
    });
    await expect(runCompile(dir)).resolves.toMatchObject({ ok: true });
    const apply = await runApply(dir, join(dir, "targets"), true);
    expect(apply.applied).toBe(2);
    await expect(runEval(dir)).resolves.toMatchObject({ passed: true });
    await expect(runRollback(apply.manifests)).resolves.toMatchObject({
      rolledBack: 2,
    });
    expect(await readFile(join(dir, "targets", "AGENTS.md"), "utf8")).toContain(
      "bootstrap",
    );
  });

  it("imports cold-start markdown as cards", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-cli-"));
    const source = join(dir, "AGENTS.md");
    await writeFile(
      source,
      "- Always cite sources\n- Never claim tests passed without running them\n",
    );
    await expect(runColdStart(dir, source)).resolves.toMatchObject({
      cards: 2,
    });
  });

  it("deep-redacts private paths before export asset compilation", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-cli-"));
    const fixture = join(dir, "codex.jsonl");
    await writeFile(
      fixture,
      [
        JSON.stringify({
          type: "session_meta",
          payload: { id: "s1", cwd: "/Users/alice/private-project" },
          timestamp: "2026-06-04T00:00:00Z",
        }),
        JSON.stringify({
          type: "user_message",
          payload: {
            type: "user_message",
            text: "生成文件后必须给路径，例如 /Users/alice/private-project/report.md",
          },
          timestamp: "2026-06-04T00:01:00Z",
        }),
      ].join("\n"),
    );

    await runScan({
      outDir: dir,
      sources: ["codex"],
      maxFiles: 1,
      maxLines: 10,
      fixture,
      fixtureSource: "codex",
    });
    await runDistill(dir);
    await runReview(dir, true);
    const compile = await runCompile(dir);

    expect(compile.ok).toBe(true);
    const ledger = await readFile(
      join(compile.assets, "evidence", "export-evidence.jsonl"),
      "utf8",
    );
    expect(ledger).not.toContain("/Users/");
  });

  it("exports repeated cross-project core workflow cards into target markdown", async () => {
    const dir = await mkdtemp(join(tmpdir(), "octoperson-cli-"));
    const fixture = join(dir, "codex.jsonl");
    await writeFile(
      fixture,
      [
        JSON.stringify({
          type: "session_meta",
          payload: { id: "s1", cwd: "/Users/alice/project-a" },
          timestamp: "2026-06-04T00:00:00Z",
        }),
        JSON.stringify({
          type: "user_message",
          payload: {
            type: "user_message",
            text: "复杂任务请先给方案。调研必须有来源。",
          },
          timestamp: "2026-06-04T00:01:00Z",
        }),
        JSON.stringify({
          type: "session_meta",
          payload: { id: "s2", cwd: "/tmp/project-b" },
          timestamp: "2026-06-04T00:02:00Z",
        }),
        JSON.stringify({
          type: "user_message",
          payload: {
            type: "user_message",
            text: "复杂任务请先给方案。调研必须有来源。",
          },
          timestamp: "2026-06-04T00:03:00Z",
        }),
      ].join("\n"),
    );

    await runScan({
      outDir: dir,
      sources: ["codex"],
      maxFiles: 1,
      maxLines: 10,
      fixture,
      fixtureSource: "codex",
    });
    await runDistill(dir);
    await runReview(dir, true);
    const compile = await runCompile(dir);

    expect(compile.ok).toBe(true);
    expect(await readFile(join(dir, "AGENTS.generated.md"), "utf8")).toContain(
      "复杂任务先输出方案和实施计划",
    );
  });
});
