import type { Episode, Event, LocalEvidenceRecord } from "@octoperson/core";
import { EventSchema } from "@octoperson/core";
import { deepScanAndRedactText } from "@octoperson/redaction";

export interface SearchHit {
  id: string;
  score: number;
  excerpt: string;
}

// Secret-class hits mean the connector-level redaction missed an actual credential —
// refuse to index (defense in depth). Benign residue (private paths, high-entropy
// tokens like git SHAs, PII) is further-redacted in place instead, never aborting.
const RESIDUAL_SECRET_TYPES = new Set([
  "openai_key",
  "anthropic_key",
  "github_token",
  "aws_key",
  "jwt",
  "bearer_token",
  "db_uri",
  "ssh_private_key",
]);

const sensitivityRank: Record<Event["sensitivity"], number> = {
  low: 0,
  medium: 1,
  high: 2,
  secret: 3,
};

export class LocalFtsIndex {
  private readonly events = new Map<string, Event>();
  private readonly episodes = new Map<string, Episode>();
  private readonly evidence = new Map<string, LocalEvidenceRecord>();
  private readonly quarantined: Array<{ id: string; reason: string }> = [];

  addEvent(event: Event): void {
    const parsed = EventSchema.parse(event);
    const scan = deepScanAndRedactText(parsed.content_redacted);
    if (scan.hits.some((hit) => RESIDUAL_SECRET_TYPES.has(hit.type))) {
      throw new Error(
        `Refusing to index event that still appears unredacted: ${event.id}`,
      );
    }
    if (scan.text !== parsed.content_redacted) {
      // Benign residue caught by the deep pass: store the further-redacted text so no
      // residue is ever persisted, but keep the event (never silently drop).
      this.events.set(parsed.id, {
        ...parsed,
        content_redacted: scan.text,
        sensitivity:
          sensitivityRank[scan.sensitivity] >
          sensitivityRank[parsed.sensitivity]
            ? scan.sensitivity
            : parsed.sensitivity,
      });
      return;
    }
    this.events.set(parsed.id, parsed);
  }

  addEvents(events: Event[]): void {
    // Resilient: one residual-secret event is quarantined (skipped + recorded), never
    // aborting the whole batch and dropping every subsequent event.
    for (const event of events) {
      try {
        this.addEvent(event);
      } catch (error) {
        this.quarantined.push({ id: event.id, reason: String(error) });
      }
    }
  }

  quarantinedEvents(): ReadonlyArray<{ id: string; reason: string }> {
    return this.quarantined;
  }

  addEpisode(episode: Episode): void {
    if (episode.privacy_class === "no_export") {
      // The episode can exist locally but must remain query-only and non-exportable.
      this.episodes.set(episode.id, episode);
      return;
    }
    this.episodes.set(episode.id, episode);
  }

  addEvidence(record: LocalEvidenceRecord): void {
    const scan = deepScanAndRedactText(record.excerpt_redacted);
    if (scan.hits.some((hit) => RESIDUAL_SECRET_TYPES.has(hit.type))) {
      throw new Error(
        `Refusing to index evidence that still appears unredacted: ${record.evidence_id}`,
      );
    }
    if (scan.text !== record.excerpt_redacted) {
      this.evidence.set(record.evidence_id, {
        ...record,
        excerpt_redacted: scan.text,
      });
      return;
    }
    this.evidence.set(record.evidence_id, record);
  }

  searchEvents(query: string, limit = 10): SearchHit[] {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    return [...this.events.values()]
      .map((event) => {
        const text = event.content_redacted.toLowerCase();
        const score = terms.reduce(
          (sum, term) => sum + (text.includes(term) ? 1 : 0),
          0,
        );
        return {
          id: event.id,
          score,
          excerpt: event.content_redacted.slice(0, 160),
        };
      })
      .filter((hit) => hit.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  stats(): { events: number; episodes: number; evidence: number } {
    return {
      events: this.events.size,
      episodes: this.episodes.size,
      evidence: this.evidence.size,
    };
  }
}
