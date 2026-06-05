import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@octoperson/core": resolve("packages/core/src/index.ts"),
      "@octoperson/connectors": resolve("packages/connectors/src/index.ts"),
      "@octoperson/redaction": resolve("packages/redaction/src/index.ts"),
      "@octoperson/index": resolve("packages/index/src/index.ts"),
      "@octoperson/providers": resolve("packages/providers/src/index.ts"),
      "@octoperson/exporters": resolve("packages/exporters/src/index.ts"),
      "@octoperson/linter": resolve("packages/linter/src/index.ts"),
      "@octoperson/review-ui": resolve("packages/review-ui/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: ["packages/**/*.test.ts"],
    coverage: {
      reporter: ["text", "lcov"],
    },
  },
});
