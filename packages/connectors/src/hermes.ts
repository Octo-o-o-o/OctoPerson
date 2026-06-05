import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Event } from "@octoperson/core";
import { isExcludedSourcePath } from "@octoperson/redaction";

import { createEvent } from "./common.js";
import { resolveFileTimestamp } from "./openclaw.js";

export type HermesSourceKind =
  | "memory"
  | "user"
  | "soul"
  | "skill"
  | "config"
  | "state_db";

export interface HermesSourceDescriptor {
  path: string;
  kind: HermesSourceKind;
}

export interface HermesConnectorResult {
  events: Event[];
  sources: HermesSourceDescriptor[];
  warnings: string[];
}

export async function discoverHermesSources(
  rootDir: string,
  limit = 200,
): Promise<HermesSourceDescriptor[]> {
  const sources: HermesSourceDescriptor[] = [
    { path: join(rootDir, "memories", "MEMORY.md"), kind: "memory" },
    { path: join(rootDir, "memories", "USER.md"), kind: "user" },
    { path: join(rootDir, "SOUL.md"), kind: "soul" },
    { path: join(rootDir, "config.toml"), kind: "config" },
    { path: join(rootDir, "state.db"), kind: "state_db" },
  ];
  sources.push(
    ...(await listMatching(
      join(rootDir, "skills"),
      /SKILL\.md$/i,
      "skill",
      limit,
    )),
  );
  // L1 source exclusion: never read .env/credentials/auth.json/*.pem/*.key/id_rsa.
  return sources
    .filter((source) => !isExcludedSourcePath(source.path))
    .slice(0, limit);
}

export async function readHermesSources(
  rootDir: string,
  limit = 200,
): Promise<HermesConnectorResult> {
  const sources = await discoverHermesSources(rootDir, limit);
  const events: Event[] = [];
  const warnings: string[] = [];
  for (const source of sources) {
    if (source.kind === "state_db") {
      if (await fileExists(source.path)) {
        warnings.push(
          `state.db discovered but not parsed without schema audit: ${source.path}`,
        );
      }
      continue;
    }
    const content = await readFile(source.path, "utf8").catch(() => null);
    if (content === null || content.trim().length === 0) continue;
    events.push(
      createEvent({
        source: "hermes",
        sourceVersion: null,
        sessionId: `hermes:${source.kind}`,
        nativeUuid: null,
        parentUuid: null,
        cwd: rootDir,
        gitBranch: null,
        timestamp: await resolveFileTimestamp(source.path),
        role: source.kind === "user" ? "user" : "system",
        eventType:
          source.kind === "memory" || source.kind === "user"
            ? "memory_write"
            : "user_message",
        content,
        rawPointer: `${source.path}#file`,
        rawType: source.kind,
        metadata: { tool_name: `hermes:${source.kind}` },
      }),
    );
  }
  return { events, sources, warnings };
}

async function listMatching(
  root: string,
  pattern: RegExp,
  kind: HermesSourceKind,
  limit: number,
): Promise<HermesSourceDescriptor[]> {
  const output: HermesSourceDescriptor[] = [];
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

async function fileExists(path: string): Promise<boolean> {
  return readFile(path)
    .then(() => true)
    .catch(() => false);
}
