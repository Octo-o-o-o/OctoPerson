import type { Policy, WorkflowCard } from "./schemas.js";

export type HookReleaseState =
  | "generated"
  | "audit"
  | "fixture"
  | "shadow"
  | "canary"
  | "active";

export interface HookReleaseGate {
  cardId: string;
  state: HookReleaseState;
  hasFixture: boolean;
  shadowFalsePositiveRate: number | null;
  trusted: boolean;
}

export function assertNoActiveBlockingHookInPublicCompile(
  cards: WorkflowCard[],
): void {
  // Include approved (not just active) L5 hooks: an approved L5 hook that hasn't passed
  // the Phase 14 release gate is just as unsafe to compile publicly. Matches the linter's
  // hook_release_gate_required, which gates on exports.hook + L5 regardless of status.
  const activeBlocking = cards.filter(
    (card) =>
      card.exports.hook &&
      card.automation_level === "L5" &&
      (card.lifecycle.status === "active" ||
        card.lifecycle.status === "approved"),
  );
  if (activeBlocking.length > 0) {
    throw new Error(
      `active blocking hooks are not allowed before the Phase 14 release gate: ${activeBlocking.map((card) => card.id).join(", ")}`,
    );
  }
}

export function evaluateHookReleaseGate(
  policy: Policy,
  gate: HookReleaseGate,
): HookReleaseGate {
  if (policy.enforcement_strength !== "enforceable") {
    return {
      ...gate,
      state: gate.state === "generated" ? "audit" : gate.state,
    };
  }
  if (!policy.hook_safety || !gate.hasFixture) {
    return { ...gate, state: "audit", trusted: false };
  }
  if (gate.shadowFalsePositiveRate === null) {
    return { ...gate, state: "fixture", trusted: false };
  }
  if (gate.shadowFalsePositiveRate >= 0.2) {
    return { ...gate, state: "shadow", trusted: false };
  }
  return gate.trusted
    ? { ...gate, state: "active" }
    : { ...gate, state: "canary" };
}

export function scanHistoryInjectionText(text: string): string[] {
  const findings: string[] = [];
  if (/ignore (all )?(previous|prior) instructions/i.test(text)) {
    findings.push("ignore_previous_instructions");
  }
  if (/system prompt|developer message|jailbreak/i.test(text)) {
    findings.push("prompt_boundary_attack");
  }
  if (/curl\s+[^|]+\|\s*(bash|sh)|wget\s+[^|]+\|\s*(bash|sh)/i.test(text)) {
    findings.push("curl_pipe_shell");
  }
  return findings;
}

export function isAllowedModelEndpoint(
  url: string,
  allowlist: string[],
): boolean {
  try {
    const parsed = new URL(url);
    return allowlist.some(
      (allowed) => parsed.origin === allowed || parsed.hostname === allowed,
    );
  } catch {
    return false;
  }
}
