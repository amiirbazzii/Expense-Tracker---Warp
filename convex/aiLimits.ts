export const MAX_INPUT = 500;
export const CONTEXT_SIZE = 5;
const HOUR = 60 * 60 * 1000;
const LIMIT = 10;

type Usage = { id: string; at: number; timeChecks: number; complete: boolean };

// Time detection and confirmed model clarifications share a bounded allowance.
// A completed filter call can be reopened only by the server, never the client.
// Consume each step atomically so concurrent requests can't reuse a slot.
export function reserveQuestion(
  usage: Usage[],
  now: number,
  id: string,
  stage: "time" | "filters" | "clarification",
) {
  const active = usage.filter((q) => q.at > now - HOUR);
  if (stage === "clarification") {
    const index = active.map((q) => q.id).lastIndexOf(id);
    const question = active[index];
    if (question?.complete && question.timeChecks < 2) {
      active[index] = {
        ...question,
        complete: false,
        timeChecks: question.timeChecks + 1,
      };
    }
    return { active };
  }
  const index = active.findIndex((q) => q.id === id && !q.complete);
  const previous = active[index];
  if (previous && (stage === "filters" || previous.timeChecks < 2)) {
    active[index] = {
      ...previous,
      complete: stage === "filters",
      timeChecks: previous.timeChecks + Number(stage === "time"),
    };
  } else {
    if (active.length >= LIMIT) return { retryAt: active[0].at + HOUR };
    if (previous) active[index] = { ...previous, complete: true };
    active.push({
      id,
      at: now,
      timeChecks: Number(stage === "time"),
      complete: stage === "filters",
    });
  }
  return { active };
}
