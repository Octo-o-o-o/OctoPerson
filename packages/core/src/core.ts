import { randomUUID } from "node:crypto";
import { InMemoryTraceSink } from "./audit.js";
import type { OctoCoreDeps } from "./deps.js";
import { createSilentLogger } from "./deps.js";
import { MemoryDbAdapter } from "./memoryDb.js";
import { DefaultWorkflowPackResolver } from "./packResolver.js";

export function createTestCoreDeps(
  overrides: Partial<OctoCoreDeps> = {},
): OctoCoreDeps {
  const clock = overrides.clock ?? {
    now: () => new Date("2026-06-04T00:00:00.000Z"),
  };
  const uuid = overrides.uuid ?? { create: () => randomUUID() };
  const logger = overrides.logger ?? createSilentLogger();
  return {
    db: overrides.db ?? new MemoryDbAdapter(),
    config: overrides.config ?? {
      appHome: ".octoperson-test",
      privacyMode: "redacted_snippet",
      allowHostCli: false,
      airgap: true,
    },
    logger,
    modelProvider: overrides.modelProvider ?? {
      name: "rules-only",
      complete: async () => {
        throw new Error("rules-only provider has no completion backend");
      },
      checkCapabilities: async () => ({ capable: false, reason: "rules-only" }),
    },
    packResolver:
      overrides.packResolver ??
      new DefaultWorkflowPackResolver({
        sourceDir: "builtin-packs",
        runtimeDir: ".octoperson-test/runtime-packs",
        logger,
      }),
    traceSink: overrides.traceSink ?? new InMemoryTraceSink(clock, uuid),
    clock,
    uuid,
    historyReader: overrides.historyReader ?? {
      readJsonl() {
        return {
          [Symbol.asyncIterator]() {
            return {
              async next() {
                return { done: true, value: undefined };
              },
            };
          },
        };
      },
    },
  };
}

export async function smokeTestCore(deps: OctoCoreDeps): Promise<{ ok: true }> {
  await deps.db.migrate();
  await deps.db.put("smoke", "core", { ok: true });
  const row = await deps.db.get<{ ok: boolean }>("smoke", "core");
  if (!row?.ok) throw new Error("core smoke test failed");
  await deps.traceSink.record({
    eventName: "core.smoke_tested",
    resourceType: "core",
    resourceId: "octoperson-core",
    actorId: "system",
  });
  return { ok: true };
}
