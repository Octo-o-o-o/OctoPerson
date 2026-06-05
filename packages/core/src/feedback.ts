import { sha256 } from "./hash.js";
import {
  type RuntimeFeedbackEvent,
  RuntimeFeedbackEventSchema,
} from "./schemas.js";

export interface FeedbackLogEntry {
  event: RuntimeFeedbackEvent;
  prev_hash: string | null;
  row_hash: string;
}

export function appendRuntimeFeedback(
  log: FeedbackLogEntry[],
  event: RuntimeFeedbackEvent,
): FeedbackLogEntry[] {
  const parsed = RuntimeFeedbackEventSchema.parse(event);
  const prev_hash = log.at(-1)?.row_hash ?? null;
  const row_hash = sha256(`${prev_hash ?? ""}:${JSON.stringify(parsed)}`);
  return [...log, { event: parsed, prev_hash, row_hash }];
}

export function summarizeRuntimeFeedback(log: FeedbackLogEntry[]): {
  total: number;
  falsePositiveRate: number;
  overrideRate: number;
  correctionRate: number;
} {
  const total = log.length;
  if (total === 0) {
    return { total, falsePositiveRate: 0, overrideRate: 0, correctionRate: 0 };
  }
  return {
    total,
    falsePositiveRate:
      log.filter((entry) => entry.event.false_positive).length / total,
    overrideRate:
      log.filter((entry) => entry.event.user_overrode).length / total,
    correctionRate:
      log.filter((entry) => entry.event.user_correction_after).length / total,
  };
}
