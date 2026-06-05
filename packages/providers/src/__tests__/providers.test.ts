import { describe, expect, it } from "vitest";

import { HostCliProvider, RulesOnlyProvider } from "../providers.js";

describe("Phase 4 provider contract", () => {
  it("keeps rules-only available and host-cli disabled without sandbox proof", async () => {
    await expect(
      new RulesOnlyProvider().checkCapabilities(),
    ).resolves.toMatchObject({ capable: true });
    await expect(
      new HostCliProvider(false).checkCapabilities(),
    ).resolves.toMatchObject({
      capable: false,
      reason: expect.stringContaining("sandbox runner proof missing"),
    });
  });
});
