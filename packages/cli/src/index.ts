#!/usr/bin/env node
import { createTestCoreDeps, smokeTestCore } from "@octoperson/core";
import { Command } from "commander";
import {
  runApply,
  runChannelPromote,
  runColdStart,
  runCompile,
  runDistill,
  runEval,
  runExportVault,
  runIndex,
  runReport,
  runReview,
  runRollback,
  runScan,
  runStatus,
} from "./workflow.js";

const program = new Command();

program
  .name("octoperson")
  .description("Personal AI Workflow Compiler")
  .version("0.1.0");

program
  .command("scan")
  .description(
    "Read local Claude Code/Codex JSONL history into redacted local Events",
  )
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .option(
    "--sources <list>",
    "comma-separated sources: claude,codex",
    "claude,codex",
  )
  .option("--max-files <n>", "max JSONL files per run", parseInteger, 60)
  .option("--max-lines <n>", "max JSONL lines per file", parseInteger, 1000)
  .option(
    "--fixture <path>",
    "parse one JSONL fixture instead of local home history",
  )
  .option(
    "--fixture-source <source>",
    "fixture parser: claude or codex",
    "codex",
  )
  .action(async (options) => {
    const result = await runScan({
      outDir: options.out,
      sources: splitList(options.sources),
      maxFiles: options.maxFiles,
      maxLines: options.maxLines,
      fixture: options.fixture,
      fixtureSource: options.fixtureSource,
    });
    print(result);
  });

program
  .command("index")
  .description(
    "Build a local in-memory index smoke report from redacted Events",
  )
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .action(async (options) => print(await runIndex(options.out)));

program
  .command("distill")
  .description("Segment Events and extract rule-signal Workflow Cards")
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .action(async (options) => print(await runDistill(options.out)));

program
  .command("review")
  .description(
    "Render review queue and optionally accept cards for local simulation",
  )
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .option("--auto-accept", "accept cards without interactive UI")
  .action(async (options) =>
    print(await runReview(options.out, Boolean(options.autoAccept))),
  );

program
  .command("compile")
  .description("Lint reviewed cards and write workflow-pack assets")
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .option(
    "--privacy-mode <mode>",
    "evidence privacy mode: redacted_snippet | hash_only | local_summary | no_evidence_export",
  )
  .action(async (options) =>
    print(await runCompile(options.out, options.privacyMode)),
  );

program
  .command("apply")
  .description(
    "Apply generated Markdown into marker regions under a target directory",
  )
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .option(
    "--target-dir <dir>",
    "target directory for CLAUDE.md and AGENTS.md (default: <out>/targets)",
  )
  .option(
    "--init-marker",
    "create bootstrap marker files when targets do not exist",
  )
  .option("--dry-run", "preview marker diffs without writing any target file")
  .option("--patch", "write .patch files instead of modifying target files")
  .action(async (options) => {
    const mode = options.dryRun ? "dry-run" : options.patch ? "patch" : "write";
    print(
      await runApply(
        options.out,
        options.targetDir ?? "",
        Boolean(options.initMarker),
        mode,
      ),
    );
  });

program
  .command("lint")
  .description("Run export linter through compile without applying")
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .option(
    "--privacy-mode <mode>",
    "evidence privacy mode: redacted_snippet | hash_only | local_summary | no_evidence_export",
  )
  .action(async (options) =>
    print(await runCompile(options.out, options.privacyMode)),
  );

program
  .command("rollback")
  .description("Rollback one or more apply manifests")
  .argument("[manifests...]", "apply manifest paths")
  .action(async (manifests: string[]) => print(await runRollback(manifests)));

program
  .command("eval")
  .description("Run local replay/shadow eval from reviewed cards")
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .action(async (options) => print(await runEval(options.out)));

program
  .command("report")
  .description("Write a local summary report")
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .action(async (options) => print(await runReport(options.out)));

program
  .command("cold-start")
  .description(
    "Import existing CLAUDE.md/AGENTS.md bullets as low-confidence advisory cards",
  )
  .requiredOption("--from <path>", "Markdown file to import")
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .action(async (options) =>
    print(await runColdStart(options.out, options.from)),
  );

program
  .command("export-vault")
  .description(
    "Render a browsable Obsidian-compatible Markdown vault + static HTML viewer (read-only inspection, not a review UI)",
  )
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .option(
    "--vault-dir <dir>",
    "output directory for the vault (default: <out>/vault)",
  )
  .action(async (options) =>
    print(await runExportVault(options.out, options.vaultDir)),
  );

program
  .command("status")
  .description(
    "Show the Install Matrix and hook-trust state from the pack manifest",
  )
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .option("--stale", "only show stale/conflict targets")
  .action(async (options) =>
    print(await runStatus(options.out, { stale: Boolean(options.stale) })),
  );

const channel = program
  .command("channel")
  .description("Manage per-target release channels in the Install Matrix");
channel
  .command("promote")
  .description("Promote one card+target one step (draft→canary→active→stable)")
  .requiredOption("--card <id>", "card id")
  .requiredOption("--to-target <target>", "claude|codex|openclaw|hermes")
  .option("--out <dir>", "local work directory", ".octoperson-work")
  .action(async (options) =>
    print(await runChannelPromote(options.out, options.card, options.toTarget)),
  );

program
  .command("doctor")
  .description("Run a local smoke test for the core dependency graph")
  .action(async () => {
    await smokeTestCore(createTestCoreDeps());
    print({ ok: true });
  });

function parseInteger(value: string): number {
  return Number.parseInt(value, 10);
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function print(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

await program.parseAsync(process.argv);
