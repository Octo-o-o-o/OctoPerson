import type { Episode, Event, LocalEvidenceRecord } from "@octoperson/core";
import { EventSchema } from "@octoperson/core";
import { deepScanAndRedactText } from "@octoperson/redaction";
import Database from "better-sqlite3";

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

// SQLite + FTS5 schema. The FTS table is an external-content index over events
// (trigram tokenizer so CJK/substring queries work); triggers keep it in sync on
// insert/replace/delete. Only redacted text is ever persisted — raw_pointer and
// plaintext paths never enter the index.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS events (
  rowid INTEGER PRIMARY KEY,
  id TEXT UNIQUE NOT NULL,
  content_redacted TEXT NOT NULL,
  sensitivity TEXT NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
  content_redacted,
  content='events',
  content_rowid='rowid',
  tokenize='trigram'
);
CREATE TRIGGER IF NOT EXISTS events_ai AFTER INSERT ON events BEGIN
  INSERT INTO events_fts(rowid, content_redacted) VALUES (new.rowid, new.content_redacted);
END;
CREATE TRIGGER IF NOT EXISTS events_ad AFTER DELETE ON events BEGIN
  INSERT INTO events_fts(events_fts, rowid, content_redacted) VALUES ('delete', old.rowid, old.content_redacted);
END;
CREATE TABLE IF NOT EXISTS episodes (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY,
  excerpt_redacted TEXT NOT NULL
);
`;

/**
 * Local full-text index backed by better-sqlite3 + FTS5. Replaces the previous
 * in-memory map so the redacted index persists across CLI invocations when given a
 * file path. The constructor defaults to an in-memory database (`:memory:`), which
 * preserves the original transient behavior for tests and ad-hoc use.
 */
export class LocalFtsIndex {
  private readonly db: Database.Database;
  private readonly quarantined: Array<{ id: string; reason: string }> = [];
  private readonly insertEventStmt: Database.Statement;
  private readonly insertEpisodeStmt: Database.Statement;
  private readonly insertEvidenceStmt: Database.Statement;
  private readonly ftsQueryStmt: Database.Statement;
  private readonly likeQueryStmt: Database.Statement;
  private readonly countEventsStmt: Database.Statement;
  private readonly countEpisodesStmt: Database.Statement;
  private readonly countEvidenceStmt: Database.Statement;

  constructor(dbPath = ":memory:") {
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(SCHEMA);
    this.insertEventStmt = this.db.prepare(
      "INSERT OR REPLACE INTO events(id, content_redacted, sensitivity) VALUES(?, ?, ?)",
    );
    this.insertEpisodeStmt = this.db.prepare(
      "INSERT OR REPLACE INTO episodes(id, data) VALUES(?, ?)",
    );
    this.insertEvidenceStmt = this.db.prepare(
      "INSERT OR REPLACE INTO evidence(id, excerpt_redacted) VALUES(?, ?)",
    );
    this.ftsQueryStmt = this.db.prepare(
      "SELECT e.id AS id, e.content_redacted AS content FROM events_fts f JOIN events e ON e.rowid = f.rowid WHERE events_fts MATCH ?",
    );
    this.likeQueryStmt = this.db.prepare(
      "SELECT id, content_redacted AS content FROM events WHERE LOWER(content_redacted) LIKE ? ESCAPE '\\'",
    );
    this.countEventsStmt = this.db.prepare("SELECT COUNT(*) AS c FROM events");
    this.countEpisodesStmt = this.db.prepare(
      "SELECT COUNT(*) AS c FROM episodes",
    );
    this.countEvidenceStmt = this.db.prepare(
      "SELECT COUNT(*) AS c FROM evidence",
    );
  }

  addEvent(event: Event): void {
    const parsed = EventSchema.parse(event);
    const scan = deepScanAndRedactText(parsed.content_redacted);
    if (scan.hits.some((hit) => RESIDUAL_SECRET_TYPES.has(hit.type))) {
      throw new Error(
        `Refusing to index event that still appears unredacted: ${event.id}`,
      );
    }
    // Benign residue caught by the deep pass: persist the further-redacted text so no
    // residue is ever stored, and bump sensitivity if the deep pass found something
    // higher. Never silently drop the event. scan.text equals the input when clean.
    const sensitivity =
      scan.text !== parsed.content_redacted &&
      sensitivityRank[scan.sensitivity] > sensitivityRank[parsed.sensitivity]
        ? scan.sensitivity
        : parsed.sensitivity;
    this.insertEventStmt.run(parsed.id, scan.text, sensitivity);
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
    // no_export episodes may exist locally but stay query-only / non-exportable.
    this.insertEpisodeStmt.run(episode.id, JSON.stringify(episode));
  }

  addEvidence(record: LocalEvidenceRecord): void {
    const scan = deepScanAndRedactText(record.excerpt_redacted);
    if (scan.hits.some((hit) => RESIDUAL_SECRET_TYPES.has(hit.type))) {
      throw new Error(
        `Refusing to index evidence that still appears unredacted: ${record.evidence_id}`,
      );
    }
    // Index only the redacted excerpt for search/count; raw_pointer never enters the index.
    this.insertEvidenceStmt.run(record.evidence_id, scan.text);
  }

  searchEvents(query: string, limit = 10): SearchHit[] {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (terms.length === 0) return [];
    const scores = new Map<string, { score: number; excerpt: string }>();
    for (const term of terms) {
      // FTS5 trigram needs ≥3-char tokens; shorter terms (e.g. 2-char CJK words) fall
      // back to a substring LIKE. Both honor the redaction guarantee: redacted text
      // (<REDACTED:…>) never contains the original term, so it stays unsearchable.
      const rows =
        term.length >= 3 ? this.matchTerm(term) : this.likeTerm(term);
      for (const row of rows) {
        const existing = scores.get(row.id);
        if (existing) existing.score += 1;
        else scores.set(row.id, { score: 1, excerpt: row.excerpt });
      }
    }
    return [...scores.entries()]
      .map(([id, value]) => ({
        id,
        score: value.score,
        excerpt: value.excerpt,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }

  stats(): { events: number; episodes: number; evidence: number } {
    return {
      events: (this.countEventsStmt.get() as { c: number }).c,
      episodes: (this.countEpisodesStmt.get() as { c: number }).c,
      evidence: (this.countEvidenceStmt.get() as { c: number }).c,
    };
  }

  /** Drop all indexed rows so the index can be rebuilt from scratch for a fresh scan. */
  clear(): void {
    this.db.exec(
      "DELETE FROM events; DELETE FROM episodes; DELETE FROM evidence;",
    );
  }

  close(): void {
    this.db.close();
  }

  private matchTerm(term: string): Array<{ id: string; excerpt: string }> {
    // Wrap as an FTS5 phrase so punctuation in the term doesn't break query syntax.
    const phrase = `"${term.replace(/"/g, '""')}"`;
    const rows = this.ftsQueryStmt.all(phrase) as Array<{
      id: string;
      content: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      excerpt: row.content.slice(0, 160),
    }));
  }

  private likeTerm(term: string): Array<{ id: string; excerpt: string }> {
    const escaped = term.replace(/[\\%_]/g, "\\$&");
    const rows = this.likeQueryStmt.all(`%${escaped}%`) as Array<{
      id: string;
      content: string;
    }>;
    return rows.map((row) => ({
      id: row.id,
      excerpt: row.content.slice(0, 160),
    }));
  }
}
