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

export function parseCodexJsonl(
  lines: JsonlLine[],
  sourceFile = "codex.jsonl",
): ConnectorResult {
  const events: Event[] = [];
  const warnings: string[] = [];
  const seenAssistantMessages = new Set<string>();
  let sessionId = "codex-session-unknown";
  let cwd = "<unknown>";
  for (const line of lines) {
    const parsed = parseJsonlLine(line);
    if (!parsed.ok) {
      warnings.push(parsed.warning);
      continue;
    }
    const raw = asRecord(parsed.value);
    const rawType = stringValue(raw.type ?? raw.kind, "unknown");
    const payload = asRecord(raw.payload ?? raw.msg ?? raw.item ?? raw);
    if (/session[_-]?meta/i.test(rawType)) {
      sessionId = stringValue(
        payload.id ?? payload.session_id ?? payload.sessionId,
        sessionId,
      );
      cwd = stringValue(payload.cwd ?? payload.working_dir, cwd);
    }
    const rawPointer = `${sourceFile}#byte:${line.byteOffset}`;
    const base = {
      source: "codex" as const,
      sourceVersion: nullableString(payload.version ?? raw.version),
      sessionId,
      nativeUuid: null,
      parentUuid: null,
      cwd,
      gitBranch: nullableString(payload.git_branch ?? payload.gitBranch),
      timestamp: stringValue(
        raw.timestamp ?? payload.timestamp,
        new Date(0).toISOString(),
      ),
      rawPointer,
      rawType,
    };
    const event = mapCodexRecord(rawType, payload, base);
    if (!event) {
      events.push(
        createEvent({
          ...base,
          role: "system",
          eventType: "unknown",
          content: raw,
          parseWarnings: [`unknown codex type: ${rawType}`],
        }),
      );
      continue;
    }
    if (event.event_type === "assistant_message") {
      // Dedup the agent_message/response_item double-emit on the RAW text, not the
      // redacted text — otherwise two different secrets both redact to the same
      // <REDACTED:…> placeholder and one distinct message is wrongly dropped.
      const key = contentToText(
        payload.text ?? payload.content ?? payload.message ?? payload,
      ).trim();
      if (key.length > 0) {
        if (seenAssistantMessages.has(key)) continue;
        seenAssistantMessages.add(key);
      }
    }
    events.push(event);
  }
  return {
    events,
    warnings,
    unknownCount: events.filter((event) => event.event_type === "unknown")
      .length,
  };
}

function mapCodexRecord(
  rawType: string,
  payload: Record<string, unknown>,
  base: Omit<
    Parameters<typeof createEvent>[0],
    "role" | "eventType" | "content"
  >,
): Event | null {
  const itemType = stringValue(
    payload.type ?? payload.item_type ?? payload.event_type,
    rawType,
  );
  if (/user_message|user_input|prompt/i.test(itemType)) {
    return createEvent({
      ...base,
      role: "user",
      eventType: "user_message",
      content: stripIdeContext(
        contentToText(
          payload.text ?? payload.content ?? payload.message ?? payload,
        ),
      ),
    });
  }
  if (
    /agent_message|assistant_message|message/i.test(itemType) &&
    !/function_call/.test(itemType)
  ) {
    return createEvent({
      ...base,
      role: "assistant",
      eventType: "assistant_message",
      content: contentToText(
        payload.text ?? payload.content ?? payload.message ?? payload,
      ),
    });
  }
  if (/function_call_output|tool_result/i.test(itemType)) {
    const output = payload.output ?? payload.content ?? payload;
    return createEvent({
      ...base,
      role: "tool",
      eventType: "tool_result",
      content: contentToText(output),
      toolResultSummary: summarizeToolResult({
        command:
          nullableString(payload.command) ??
          nullableString(payload.name) ??
          undefined,
        output,
        exitCode:
          typeof payload.exit_code === "number" ? payload.exit_code : undefined,
      }),
    });
  }
  if (/function_call|tool_call/i.test(itemType)) {
    return createEvent({
      ...base,
      role: "assistant",
      eventType: "tool_call",
      content: contentToText(payload.arguments ?? payload.input ?? payload),
      metadata: { tool_name: nullableString(payload.name) ?? undefined },
    });
  }
  if (/compact/i.test(itemType)) {
    return createEvent({
      ...base,
      role: "system",
      eventType: "compact_summary",
      content: contentToText(payload.summary ?? payload),
    });
  }
  return null;
}

function stripIdeContext(text: string): string {
  const marker = "## My request for Codex:";
  const index = text.indexOf(marker);
  return index >= 0 ? text.slice(index + marker.length).trim() : text;
}
