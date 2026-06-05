import * as fsp from "node:fs/promises";
import * as path from "node:path";
import { parse as parseYaml } from "yaml";
import type { Logger, PackResolver, WorkflowPackSummary } from "./deps.js";

export interface WorkflowPackResolverDeps {
  sourceDir: string;
  runtimeDir: string;
  logger: Logger;
}

interface AssistantPackManifest {
  id: string;
  version: string;
  source?: "builtin" | "local";
}

export class DefaultWorkflowPackResolver implements PackResolver {
  readonly sourceDir: string;
  readonly runtimeDir: string;

  constructor(private readonly deps: WorkflowPackResolverDeps) {
    this.sourceDir = deps.sourceDir;
    this.runtimeDir = deps.runtimeDir;
  }

  async listPacks(): Promise<WorkflowPackSummary[]> {
    const roots = [
      { root: this.sourceDir, source: "builtin" as const },
      { root: this.runtimeDir, source: "local" as const },
    ];
    const packs: WorkflowPackSummary[] = [];
    for (const candidate of roots) {
      for (const dirName of await this.safeReaddir(candidate.root)) {
        const manifest = await this.readManifest(
          path.join(candidate.root, dirName),
        );
        if (!manifest) continue;
        packs.push({
          id: manifest.id,
          version: manifest.version,
          source: manifest.source ?? candidate.source,
          sourceDir: path.join(candidate.root, dirName),
          runtimeDir: path.join(this.runtimeDir, dirName),
        });
      }
    }
    const seen = new Set<string>();
    return packs.filter((pack) => {
      const key = `${pack.id}:${pack.sourceDir}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  async getPack(id: string): Promise<WorkflowPackSummary> {
    const pack = (await this.listPacks()).find((item) => item.id === id);
    if (!pack) throw new Error(`Workflow pack not found: ${id}`);
    return pack;
  }

  async syncToRuntime(
    id: string,
  ): Promise<{ packVersion: string; copiedFiles: number }> {
    const pack = await this.getPack(id);
    const sourceManifest = await this.readManifest(pack.sourceDir);
    if (!sourceManifest)
      throw new Error(`Workflow pack manifest missing: ${pack.sourceDir}`);
    const runtimeManifest = await this.readManifest(pack.runtimeDir);
    if (runtimeManifest?.version === sourceManifest.version) {
      return { packVersion: sourceManifest.version, copiedFiles: 0 };
    }
    await fsp.rm(pack.runtimeDir, { recursive: true, force: true });
    await fsp.mkdir(path.dirname(pack.runtimeDir), { recursive: true });
    await fsp.cp(pack.sourceDir, pack.runtimeDir, { recursive: true });
    const copiedFiles = await this.countFiles(pack.runtimeDir);
    this.deps.logger.info("workflow_pack.synced", {
      id,
      version: sourceManifest.version,
      copiedFiles,
    });
    return { packVersion: sourceManifest.version, copiedFiles };
  }

  private async readManifest(
    dir: string,
  ): Promise<AssistantPackManifest | null> {
    for (const fileName of ["manifest.json", "workflow-pack.yaml"]) {
      try {
        const content = await fsp.readFile(path.join(dir, fileName), "utf8");
        const parsed = fileName.endsWith(".json")
          ? JSON.parse(content)
          : parseYaml(content);
        if (
          typeof parsed?.id === "string" &&
          typeof parsed?.version === "string"
        ) {
          return {
            id: parsed.id,
            version: parsed.version,
            source: parsed.source,
          };
        }
        if (
          typeof parsed?.pack_id === "string" &&
          typeof parsed?.version === "string"
        ) {
          return { id: parsed.pack_id, version: parsed.version };
        }
      } catch {
        // Try the next manifest shape.
      }
    }
    return null;
  }

  private async safeReaddir(dir: string): Promise<string[]> {
    try {
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      return entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch {
      return [];
    }
  }

  private async countFiles(dir: string): Promise<number> {
    let count = 0;
    for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
      count += entry.isDirectory()
        ? await this.countFiles(path.join(dir, entry.name))
        : 1;
    }
    return count;
  }
}
