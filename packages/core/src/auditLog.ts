import { sha256 } from "./hash.js";

export interface AuditLogEntry {
  schema_version: "1.0";
  event_type: string;
  actor: string;
  payload_hash: string;
  recorded_at: string;
  prev_hash: string | null;
  row_hash: string;
}

export function appendAuditLog(
  log: AuditLogEntry[],
  event: Omit<AuditLogEntry, "schema_version" | "prev_hash" | "row_hash">,
): AuditLogEntry[] {
  const prev_hash = log.at(-1)?.row_hash ?? null;
  const row_hash = sha256(`${prev_hash ?? ""}:${JSON.stringify(event)}`);
  return [...log, { schema_version: "1.0", ...event, prev_hash, row_hash }];
}

export function verifyAuditLog(log: AuditLogEntry[]): boolean {
  let prev: string | null = null;
  for (const entry of log) {
    const expected = sha256(
      `${prev ?? ""}:${JSON.stringify({
        event_type: entry.event_type,
        actor: entry.actor,
        payload_hash: entry.payload_hash,
        recorded_at: entry.recorded_at,
      })}`,
    );
    if (entry.prev_hash !== prev || entry.row_hash !== expected) return false;
    prev = entry.row_hash;
  }
  return true;
}
