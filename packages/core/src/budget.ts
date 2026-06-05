import type { WorkflowCard } from "./schemas.js";

export interface BudgetLimit {
  carrier: WorkflowCard["recommended_carrier"];
  maxChars: number;
  /** CLAUDE.md is constrained by lines (≤200), not only characters (docs/06 §5.4). */
  maxLines?: number;
}

export interface BudgetAllocation {
  cardId: string;
  carrier: WorkflowCard["recommended_carrier"];
  included: boolean;
  reason: string;
}

const defaultBudgets: BudgetLimit[] = [
  { carrier: "claude_md", maxChars: 12_000, maxLines: 200 },
  { carrier: "agents_md", maxChars: 32 * 1024 },
  { carrier: "skill", maxChars: 16_000 },
  { carrier: "hook", maxChars: 8_000 },
  { carrier: "project_file", maxChars: 12_000 },
  { carrier: "references", maxChars: 64_000 },
  { carrier: "policy", maxChars: 8_000 },
  { carrier: "none", maxChars: 0 },
];

export function compileContextBudget(
  cards: WorkflowCard[],
  budgets: BudgetLimit[] = defaultBudgets,
): BudgetAllocation[] {
  const remainingChars = new Map(
    budgets.map((budget) => [budget.carrier, budget.maxChars]),
  );
  const remainingLines = new Map(
    budgets
      .filter((budget) => budget.maxLines !== undefined)
      .map((budget) => [budget.carrier, budget.maxLines as number]),
  );
  return [...cards]
    .sort(
      (a, b) =>
        (b.scoring?.export_priority ?? 0) - (a.scoring?.export_priority ?? 0),
    )
    .map((card) => {
      const carrier = card.recommended_carrier;
      if (carrier === "none") {
        return {
          cardId: card.id,
          carrier,
          included: false,
          reason: "carrier none",
        };
      }
      const cost = estimateCardCost(card);
      const lineCost = estimateCardLines(card);
      const leftChars = remainingChars.get(carrier) ?? 0;
      const leftLines = remainingLines.get(carrier);
      const fitsChars = cost <= leftChars;
      const fitsLines = leftLines === undefined || lineCost <= leftLines;
      if (fitsChars && fitsLines) {
        remainingChars.set(carrier, leftChars - cost);
        if (leftLines !== undefined) {
          remainingLines.set(carrier, leftLines - lineCost);
        }
        return {
          cardId: card.id,
          carrier,
          included: true,
          reason: `allocated ${cost} chars / ${lineCost} lines`,
        };
      }
      // Degrade to references — and actually charge the references bucket so it can
      // overflow too (otherwise references silently grows unbounded).
      const refLeft = remainingChars.get("references") ?? 0;
      const overReason = !fitsChars
        ? `over char budget for ${carrier}`
        : `over line budget for ${carrier}`;
      if (cost <= refLeft) {
        remainingChars.set("references", refLeft - cost);
        return {
          cardId: card.id,
          carrier: "references",
          included: true,
          reason: `${overReason}; degraded to references`,
        };
      }
      return {
        cardId: card.id,
        carrier: "references",
        included: false,
        reason: `${overReason}; references also full; excluded`,
      };
    });
}

export function estimateCardCost(card: WorkflowCard): number {
  return cardLines(card).join("\n").length;
}

export function estimateCardLines(card: WorkflowCard): number {
  // Count the REAL rendered line count (mirrors renderCardsMarkdown), so an embedded
  // newline in statement/steps/not_applicable counts against the CLAUDE.md line budget.
  const rendered: string[] = [`- ${card.statement}`];
  if (card.steps.length > 0) {
    rendered.push(`  - steps: ${card.steps.join(" / ")}`);
  }
  if (card.not_applicable.length > 0) {
    rendered.push(`  - not applicable: ${card.not_applicable.join(" / ")}`);
  }
  return rendered.join("\n").split("\n").length;
}

function cardLines(card: WorkflowCard): string[] {
  return [
    card.statement,
    ...card.trigger,
    ...card.preconditions,
    ...card.steps,
    ...card.postconditions,
    ...card.fallback,
    ...card.not_applicable,
  ];
}
