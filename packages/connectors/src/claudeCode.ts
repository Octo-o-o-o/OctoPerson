import type { Event } from "@octoperson/core";
import { summarizeToolResult } from "@octoperson/redaction";
import {
  asRecord,
  type ConnectorResult,
  contentToText,
  createEvent,
  nullableString,
  stringValue,
} from "./common.js";
import type { JsonlLine } from "./jsonl.js";
import { parseJsonlLine } from "./jsonl.js";

export function parseClaudeCodeJsonl(
  lines: JsonlLine[],
  sourceFile = "claude.jsonl",
): ConnectorResult {
  const events: Event[] = [];
  const warnings: string[] = [];
  for (const line of lines) {
    const parsed = parseJsonlLine(line);
    if (!parsed.ok) {
      warnings.push(parsed.warning);
      continue;
    }
    const raw = asRecord(parsed.value);
    const rawType = stringValue(raw.type, "unknown");
    const message = asRecord(raw.message);
    const content = message.content ?? raw.content ?? "";
    const cwd = stringValue(raw.cwd, "<unknown>");
    const sessionId = stringValue(
      raw.sessionId,
      stringValue(raw.session_id, "claude-session-unknown"),
    );
    const rawPointer = `${sourceFile}#byte:${line.byteOffset}`;
    const base = {
      source: "claude_code" as const,
      sourceVersion: nullableString(raw.version),
      sessionId,
      nativeUuid: nullableString(raw.uuid),
      parentUuid: nullableString(raw.parentUuid ?? raw.parent_uuid),
      cwd,
      gitBranch: nullableString(raw.gitBranch ?? raw.git_branch),
      timestamp: stringValue(raw.timestamp, new Date(0).toISOString()),
      rawPointer,
      rawType,
    };
    if (rawType === "user") {
      const hasToolResult =
        Array.isArray(content) &&
        content.some((block) => asRecord(block).type === "tool_result");
      events.push(
        createEvent({
          ...base,
          role: hasToolResult ? "tool" : "user",
          eventType: hasToolResult ? "tool_result" : "user_message",
          content: contentToText(content),
          toolResultSummary: hasToolResult
            ? summarizeToolResult({
                output: contentToText(content),
                exitCode: extractExitCode(content),
              })
            : null,
        }),
      );
    } else if (rawType === "assistant") {
      const blocks = Array.isArray(message.content)
        ? message.content.map(asRecord)
        : [];
      events.push(
        createEvent({
          ...base,
          role: "assistant",
          eventType: blocks.some((block) => block.type === "tool_use")
            ? "tool_call"
            : "assistant_message",
          content: contentToText(message.content),
          metadata: {
            tool_name: blocks
              .map((block) => block.name)
              .find((name): name is string => typeof name === "string"),
          },
        }),
      );
    } else if (
      rawType === "system" &&
      stringValue(raw.subtype).includes("compact")
    ) {
      events.push(
        createEvent({
          ...base,
          role: "system",
          eventType: "compact_summary",
          content: contentToText(content),
        }),
      );
    } else {
      events.push(
        createEvent({
          ...base,
          role: "system",
          eventType: "unknown",
          content: contentToText(content || raw),
          parseWarnings: [`unknown claude-code type: ${rawType}`],
        }),
      );
    }
  }
  return {
    events,
    warnings,
    unknownCount: events.filter((event) => event.event_type === "unknown")
      .length,
  };
}

function extractExitCode(content: unknown): number | undefined {
  const text = contentToText(content);
  const match = text.match(/exit[_ ]code["': ]+(\d+)/i);
  return match ? Number(match[1]) : undefined;
}
