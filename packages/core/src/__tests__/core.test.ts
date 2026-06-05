import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createSilentLogger,
  createTestCoreDeps,
  DefaultWorkflowPackResolver,
  type InMemoryTraceSink,
  smokeTestCore,
} from "../index.js";

const tmpRoot = path.resolve(".tmp/core-phase0-test");

afterEach(async () => {
  await fsp.rm(tmpRoot, { recursive: true, force: true });
});

describe("octoperson-core Phase 0 skeleton", () => {
  it("instantiates DI deps and records an append-only audit event", async () => {
    const deps = createTestCoreDeps({
      uuid: { create: () => "00000000-0000-4000-8000-000000000001" },
    });
    await expect(smokeTestCore(deps)).resolves.toEqual({ ok: true });
    expect((deps.traceSink as InMemoryTraceSink).list()).toEqual([
      expect.objectContaining({
        eventName: "core.smoke_tested",
        prevHash: null,
        rowHash: expect.stringMatching(/^sha256:/),
      }),
    ]);
  });

  it("loads and syncs a minimal builtin workflow pack", async () => {
    const sourcePack = path.join(tmpRoot, "builtin", "workflow-compiler");
    const runtimeRoot = path.join(tmpRoot, "runtime");
    await fsp.mkdir(sourcePack, { recursive: true });
    await fsp.writeFile(
      path.join(sourcePack, "manifest.json"),
      JSON.stringify({
        id: "workflow-compiler",
        version: "0.1.0",
        source: "builtin",
      }),
      "utf8",
    );
    await fsp.mkdir(path.join(sourcePack, "templates"), { recursive: true });
    await fsp.writeFile(
      path.join(sourcePack, "templates", "CLAUDE.md"),
      "# template\n",
      "utf8",
    );

    const resolver = new DefaultWorkflowPackResolver({
      sourceDir: path.join(tmpRoot, "builtin"),
      runtimeDir: runtimeRoot,
      logger: createSilentLogger(),
    });

    await expect(resolver.listPacks()).resolves.toEqual([
      expect.objectContaining({ id: "workflow-compiler", version: "0.1.0" }),
    ]);
    await expect(resolver.syncToRuntime("workflow-compiler")).resolves.toEqual({
      packVersion: "0.1.0",
      copiedFiles: 2,
    });
    await expect(
      fsp.readFile(
        path.join(runtimeRoot, "workflow-compiler", "templates", "CLAUDE.md"),
        "utf8",
      ),
    ).resolves.toContain("template");
  });
});
