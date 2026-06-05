import type { ToolResultSummarySchema } from "@octoperson/core";
import type { z } from "zod";
import { redactText } from "./redact.js";

export type ToolResultSummary = z.infer<typeof ToolResultSummarySchema>;

export function summarizeToolResult(input: {
  command?: string | undefined;
  output?: unknown;
  exitCode?: number | undefined;
  filesCreated?: string[] | undefined;
}): ToolResultSummary {
  const outputText =
    typeof input.output === "string"
      ? input.output
      : JSON.stringify(input.output ?? "");
  const redacted = redactText(outputText);
  return {
    command: input.command,
    exit_code: input.exitCode,
    output_class: classifyOutput(outputText, input.exitCode),
    files_created: input.filesCreated,
    evidence_usable_for_gate:
      input.exitCode !== undefined || (input.filesCreated?.length ?? 0) > 0,
    // ≤200 chars to match the evidence excerpt cap (docs/03 §1/§4).
    redacted_excerpt: redacted.text.slice(0, 200) || undefined,
  };
}

function classifyOutput(
  output: string,
  exitCode?: number,
): ToolResultSummary["output_class"] {
  const lower = output.toLowerCase();
  if (exitCode === 0 && /test|pass|passed/.test(lower)) return "test_pass";
  if (
    exitCode !== undefined &&
    exitCode !== 0 &&
    /test|fail|failed/.test(lower)
  )
    return "test_failure";
  if (/build.*(ok|success|succeeded)|compiled successfully/.test(lower))
    return "build_ok";
  if (/lint.*(error|fail)/.test(lower)) return "lint_error";
  if (/diff --git|@@ /.test(output)) return "diff_present";
  if (/created|written|saved/.test(lower)) return "file_created";
  return "unknown";
}
