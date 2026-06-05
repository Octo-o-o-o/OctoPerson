import { createHash } from "node:crypto";

import type { ModelProvider } from "@octoperson/core";

/** One audit record per provider call (docs/04 §4.3 provider contract). */
export interface ProviderAuditEntry {
  provider: string;
  schema_name: string;
  input_hash: string;
  outcome: "completed" | "blocked" | "error";
  reason?: string | undefined;
  at: string;
}

export type ProviderAuditSink = (entry: ProviderAuditEntry) => void;

export interface ProviderOptions {
  /** Called on every complete() invocation, including blocked/disabled paths. */
  audit?: ProviderAuditSink;
  /** Injected clock for deterministic tests (defaults to Date at call time). */
  now?: () => string;
}

function inputHash(prompt: string): string {
  return `sha256:${createHash("sha256").update(prompt).digest("hex")}`;
}

abstract class AuditedProvider implements ModelProvider {
  abstract readonly name: string;

  constructor(protected readonly options: ProviderOptions = {}) {}

  protected audit(
    schemaName: string,
    prompt: string,
    outcome: ProviderAuditEntry["outcome"],
    reason?: string,
  ): void {
    this.options.audit?.({
      provider: this.name,
      schema_name: schemaName,
      input_hash: inputHash(prompt),
      outcome,
      reason,
      at: this.options.now?.() ?? new Date().toISOString(),
    });
  }

  abstract complete(
    prompt: string,
    schemaName: string,
    opts?: { timeoutMs?: number },
  ): Promise<unknown>;

  abstract checkCapabilities(): Promise<{ capable: boolean; reason?: string }>;
}

export class RulesOnlyProvider extends AuditedProvider {
  readonly name = "rules-only";

  async complete(prompt: string, schemaName: string): Promise<unknown> {
    const reason = "rules-only provider does not perform LLM completion";
    this.audit(schemaName, prompt, "blocked", reason);
    throw new Error(reason);
  }

  async checkCapabilities(): Promise<{ capable: boolean; reason?: string }> {
    return { capable: true, reason: "pure local rules; no model endpoint" };
  }
}

export class HostCliProvider extends AuditedProvider {
  readonly name = "host-cli/experimental";

  constructor(
    private readonly sandboxProven: boolean,
    options: ProviderOptions = {},
  ) {
    super(options);
  }

  async complete(prompt: string, schemaName: string): Promise<unknown> {
    const capability = await this.checkCapabilities();
    // Always audit the attempt — recording blocked Host CLI access is the point.
    this.audit(schemaName, prompt, "blocked", capability.reason);
    throw new Error(capability.reason ?? "Host CLI provider disabled");
  }

  async checkCapabilities(): Promise<{ capable: boolean; reason?: string }> {
    // Two honest disabled states (both capable:false in this release):
    if (!this.sandboxProven) {
      return {
        capable: false,
        reason:
          "disabled: sandbox runner proof missing (env scrub + read-only FS + egress allowlist + audit log required)",
      };
    }
    return {
      capable: false,
      reason:
        "disabled: sandbox proven but JSON-only no-tool runner not yet implemented",
    };
  }
}
