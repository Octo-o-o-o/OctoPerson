import type { AuditEventInput, Clock, TraceSink, UuidFactory } from "./deps.js";
import { sha256, stableStringify } from "./hash.js";

export interface AuditEnvelope {
  eventId: string;
  eventName: string;
  resourceType: string;
  resourceId: string;
  actorId: string;
  occurredAt: string;
  payload: Record<string, unknown>;
  prevHash: string | null;
  rowHash: string;
}

export function isCanonicalEventName(eventName: string): boolean {
  return /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$/.test(
    eventName,
  );
}

export class InMemoryTraceSink implements TraceSink {
  private readonly events: AuditEnvelope[] = [];

  constructor(
    private readonly clock: Clock,
    private readonly uuid: UuidFactory,
  ) {}

  async record(input: AuditEventInput): Promise<void> {
    if (!isCanonicalEventName(input.eventName)) {
      throw new Error(`Audit event name is not canonical: ${input.eventName}`);
    }
    const prevHash = this.events.at(-1)?.rowHash ?? null;
    const envelopeBase = {
      eventId: this.uuid.create(),
      eventName: input.eventName,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      actorId: input.actorId,
      occurredAt: input.occurredAt ?? this.clock.now().toISOString(),
      payload: input.payload ?? {},
      prevHash,
    };
    const rowHash = sha256(stableStringify(envelopeBase));
    this.events.push({ ...envelopeBase, rowHash });
  }

  list(): AuditEnvelope[] {
    return [...this.events];
  }
}
