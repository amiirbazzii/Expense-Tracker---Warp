export const MAX_INPUT = 500;
export const CONTEXT_SIZE = 5;
const HOUR = 60 * 60 * 1000;
const LIMIT = 10;

type Usage = { id: string; at: number; timeChecks: number; complete: boolean };

// A question can need time detection, one clarification and one filter pass.
// Consume each step atomically so concurrent requests can't reuse a slot.
export function reserveQuestion(
  usage: Usage[],
  now: number,
  id: string,
  stage: "time" | "filters",
) {
  const active = usage.filter((q) => q.at > now - HOUR);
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
