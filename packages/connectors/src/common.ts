import { createHash, randomUUID } from "node:crypto";
import type { Event } from "@octoperson/core";
import { EventSchema } from "@octoperson/core";
import {
  deepScanAndRedactText,
  hashPath,
  redactPath,
} from "@octoperson/redaction";

export interface ConnectorEventInput {
  source: Event["source"];
  sourceVersion: string | null;
  sessionId: string;
  nativeUuid: string | null;
  parentUuid: string | null;
  cwd: string;
  gitBranch: string | null;
  timestamp: string;
  role: Event["role"];
  eventType: Event["event_type"];
  content: unknown;
  rawPointer: string;
  rawType: string | null;
  parseWarnings?: string[];
  metadata?: Event["metadata"];
  toolResultSummary?: Event["tool_result_summary"] | null;
}

export interface ConnectorResult {
  events: Event[];
  warnings: string[];
  unknownCount: number;
}

export function createEvent(input: ConnectorEventInput): Event {
  const redacted = deepScanAndRedactText(input.content);
  return EventSchema.parse({
    id: deterministicEventId(input.source, input.sessionId, input.rawPointer),
    source: input.source,
    source_version: input.sourceVersion,
    session_id: input.sessionId,
    uuid: input.nativeUuid,
    parent_uuid: input.parentUuid,
    project_path_hash: hashPath(input.cwd),
    project_path_redacted: redactPath(input.cwd),
    git_branch: input.gitBranch,
    timestamp: normalizeTimestamp(input.timestamp),
    role: input.role,
    event_type: input.eventType,
    content_redacted: redacted.text,
    raw_pointer: input.rawPointer,
    sensitivity: redacted.sensitivity,
    schema_version: "1.0",
    raw_type: input.rawType,
    unknown_payload_pointer:
      input.eventType === "unknown" ? input.rawPointer : null,
    parse_warnings: input.parseWarnings ?? [],
    tool_result_summary: input.toolResultSummary ?? null,
    metadata: input.metadata,
  });
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

export function stringValue(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function deterministicEventId(
  source: string,
  sessionId: string,
  rawPointer: string,
): string {
  const hash = createHash("sha256")
    .update(`${source}:${sessionId}:${rawPointer}`)
    .digest("hex");
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function normalizeTimestamp(value: string): string {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? new Date(0).toISOString()
    : parsed.toISOString();
}

export function fallbackSessionId(source: string): string {
  return `${source}-${randomUUID()}`;
}

export function contentToText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        const block = asRecord(item);
        if (typeof block.text === "string") return block.text;
        if (typeof block.content === "string") return block.content;
        if (typeof block.input === "string") return block.input;
        return JSON.stringify(block);
      })
      .join("\n");
  }
  return JSON.stringify(content ?? "");
}
