import { readdir, readFile, stat } from "node:fs/promises";
import { basename, join } from "node:path";

import type { Event } from "@octoperson/core";
import { isExcludedSourcePath } from "@octoperson/redaction";

import { createEvent } from "./common.js";

/** Resolve a usable timestamp from a daily-memory filename (YYYY-MM-DD-HHMM) or file mtime. */
export async function resolveFileTimestamp(filePath: string): Promise<string> {
  const match = basename(filePath).match(
    /(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})(\d{2}))?/,
  );
  if (match) {
    const [, y, mo, d, hh = "00", mm = "00"] = match;
    const iso = `${y}-${mo}-${d}T${hh}:${mm}:00.000Z`;
    if (!Number.isNaN(Date.parse(iso))) return iso;
  }
  const stats = await stat(filePath).catch(() => null);
  return stats ? stats.mtime.toISOString() : new Date(0).toISOString();
}

export type OpenClawSourceKind =
  | "workspace_memory"
  | "daily_memory"
  | "user"
  | "agents"
  | "skill"
  | "wiki"
  | "agent_sqlite";

export interface OpenClawSourceDescriptor {
  path: string;
  kind: OpenClawSourceKind;
  skillPriority?: 1 | 2 | 3 | 4 | 5 | 6;
}

export interface OpenClawConnectorResult {
  events: Event[];
  sources: OpenClawSourceDescriptor[];
  warnings: string[];
}

export async function discoverOpenClawSources(
  rootDir: string,
  limit = 200,
): Promise<OpenClawSourceDescriptor[]> {
  const candidates: OpenClawSourceDescriptor[] = [
    { path: join(rootDir, "MEMORY.md"), kind: "workspace_memory" },
    { path: join(rootDir, "USER.md"), kind: "user" },
    { path: join(rootDir, "AGENTS.md"), kind: "agents" },
  ];
  candidates.push(
    ...(await listMatching(
      join(rootDir, "memory"),
      /\.md$/i,
      "daily_memory",
      limit,
    )),
  );
  candidates.push(
    ...(await listMatching(join(rootDir, "wiki"), /\.md$/i, "wiki", limit)),
  );
  candidates.push(
    ...(
      await listMatching(join(rootDir, "skills"), /SKILL\.md$/i, "skill", limit)
    ).map((source) => ({
      ...source,
      skillPriority: 1 as const,
    })),
  );
  candidates.push(
    ...(await listMatching(
      rootDir,
      /\.(sqlite|sqlite3|db)$/i,
      "agent_sqlite",
      limit,
    )),
  );
  // L1 source exclusion: never read .env/credentials/auth.json/*.pem/*.key/id_rsa.
  return candidates
    .filter((source) => !isExcludedSourcePath(source.path))
    .slice(0, limit);
}

export async function readOpenClawSources(
  rootDir: string,
  limit = 200,
): Promise<OpenClawConnectorResult> {
  const sources = await discoverOpenClawSources(rootDir, limit);
  const events: Event[] = [];
  const warnings: string[] = [];
  for (const source of sources) {
    if (source.kind === "agent_sqlite") {
      warnings.push(
        `sqlite source discovered but not parsed without schema audit: ${source.path}`,
      );
      continue;
    }
    const content = await readFile(source.path, "utf8").catch(
      (error: unknown) => {
        warnings.push(`cannot read ${source.path}: ${String(error)}`);
        return null;
      },
    );
    if (content === null || content.trim().length === 0) continue;
    events.push(
      createEvent({
        source: "openclaw",
        sourceVersion: null,
        sessionId: `openclaw:${source.kind}`,
        nativeUuid: null,
        parentUuid: null,
        cwd: rootDir,
        gitBranch: null,
        timestamp: await resolveFileTimestamp(source.path),
        role: source.kind === "user" ? "user" : "system",
        eventType:
          source.kind === "daily_memory" || source.kind === "workspace_memory"
            ? "memory_write"
            : "user_message",
        content,
        rawPointer: `${source.path}#file`,
        rawType: source.kind,
        metadata: { tool_name: `openclaw:${source.kind}` },
      }),
    );
  }
  return { events, sources, warnings };
}

async function listMatching(
  root: string,
  pattern: RegExp,
  kind: OpenClawSourceKind,
  limit: number,
): Promise<OpenClawSourceDescriptor[]> {
  const output: OpenClawSourceDescriptor[] = [];
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const child = join(root, entry.name);
    if (entry.isDirectory()) {
      output.push(
        ...(await listMatching(child, pattern, kind, limit - output.length)),
      );
    } else if (entry.isFile() && pattern.test(entry.name)) {
      output.push({ path: child, kind });
    }
    if (output.length >= limit) break;
  }
  return output;
}
