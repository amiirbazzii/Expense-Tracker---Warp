import { CONTEXT_SIZE, MAX_INPUT } from "../../../convex/aiLimits";
import moment from "jalali-moment";
import { analyze, ask, askGrowthPeriods, type Data } from "./analysis";
import { intentFor } from "./intent";
import type { Comparison, Selection } from "./details";
import { followUp, isMore, previousSelection, wantsDetails } from "./followUp";
import { dateFormat, normalize, periods } from "./periods";
import { planSchema, statedReduction, transportPlan, type Plan } from "./plan";
import type { Doc } from "../../../convex/_generated/dataModel";

type SavedTurn = Doc<"aiChats">["turns"][number];
export type Chat = Pick<Doc<"aiChats">, "chatId" | "updatedAt"> & {
  turns: (SavedTurn & { selection?: Selection | Comparison })[];
};
export type Settings = Pick<Doc<"userSettings">, "calendar" | "currency">;
export type Parse = (data: {
  stage: "time" | "filters";
  latest: string;
  history: { role: "user" | "assistant"; content: string }[];
  today: string;
  calendar: Settings["calendar"];
}) => Promise<string>;

export function pendingTurns(turns: Chat["turns"]) {
  let start = turns.length;
  while (start && turns[start - 1].pending) start--;
  return turns.slice(start);
}

export async function answer(
  question: string,
  turns: Chat["turns"],
  data: Data,
  settings: Settings,
  parse: Parse,
  now = new Date(),
) {
  const pending = pendingTurns(turns);
  const active =
    pending.length > 3 ? [pending[0], ...pending.slice(-2)] : pending;
  const messages = [...active.map((t) => t.question), question];
  const fa = /[\u0600-\u06ff]/.test(messages.join(" "));
  const last = turns.at(-1);
  const previous = previousSelection(last);
  const comparison =
    last?.selection && "windows" in last.selection ? last.selection : undefined;
  if (previous && isMore(question) && previous.plan.details) {
    if (previous.next !== undefined)
      return analyze(
        previous.plan,
        { current: previous.period },
        data,
        settings,
        fa,
        previous.next,
      );
    return {
      pending: false,
      answer: fa ? "مورد دیگری باقی نمونده." : "That was the last item.",
      selection: previous,
    };
  }
  const follow = previous && followUp(question, previous.plan.kind);
  // Preserve the original request even when several clarifications follow.
  // Keep a pending request intact, but only send short excerpts of completed
  // questions and the scope line, never computed results or transaction rows.
  const context =
    pending.length > 2
      ? [pending[0], ...pending.slice(-2)]
      : turns.slice(-Math.ceil(CONTEXT_SIZE / 2));
  const history = context.flatMap((t) => [
    {
      role: "user" as const,
      content: t.question.slice(0, t.pending ? MAX_INPUT : 200),
    },
    {
      role: "assistant" as const,
      content: t.answer
        .split("\n", 1)[0]
        .split(/ · (?:[<>]|کارت |Card )/)[0]
        .slice(0, t.pending ? 200 : 100),
    },
  ]);
  if (history.length > CONTEXT_SIZE)
    history.splice(pending.length > 2 ? 1 : 0, history.length - CONTEXT_SIZE);
  // Bound history by text size as well as by message count. Reserve space
  // for the original pending request even after multiple clarifications.
  const budget = 600;
  let remaining = budget;
  for (const [index, message] of history.entries()) {
    const limit = remaining - 40 * (history.length - index - 1);
    message.content = message.content.slice(0, limit);
    remaining -= message.content.length;
  }
  const input = {
    latest: question,
    history,
    calendar: settings.calendar,
    today: moment(now).format(dateFormat(settings.calendar)),
  };
  const priorMessages = messages.slice(0, -1);
  const previousPrompt = pending.at(-1)?.answer;
  const growth =
    /رشد|افزایش|growth|increase/.test(normalize(messages.join(" "))) &&
    /دسته|categor/i.test(messages.join(" "));
  const text = messages.join(" ");
  // Do not inspect transaction data before establishing a period on the
  // first turn. A known selection can supply the date for a filter change.
  const hint =
    !follow && (previous || comparison)
      ? intentFor(text, data, fa, previous, comparison)
      : undefined;
  const priorPeriod = previous
    ? { current: previous.period }
    : comparison?.windows;
  const fallback =
    follow || hint?.inheritTime || (growth && comparison?.windows.previous)
      ? priorPeriod
      : undefined;
  let windows = await periods(
    input,
    priorMessages,
    parse,
    now,
    growth,
    fallback,
  );
  let reuseDetails = false;
  if (windows && "reference" in windows) {
    reuseDetails = windows.reference === "details";
    windows = priorPeriod ?? null;
  }
  if (growth && !windows?.previous) return askGrowthPeriods(fa);
  if (!windows)
    return ask(
      fa
        ? "چه بازه‌ای مدنظرته؟ مثلاً این ماه، ماه قبل یا کلاً؟"
        : "Which period should I check? This month, last month or all time?",
    );

  const clarifiedPeriod =
    previousPrompt &&
    /^(چه بازه‌ای|Which period should I check)/.test(previousPrompt);
  const intent =
    hint ??
    (!follow && !reuseDetails && (!pending.length || clarifiedPeriod)
      ? intentFor(text, data, fa)
      : undefined);
  let plan: Plan | undefined;
  if (previous && (follow || reuseDetails) && !intent?.plan) {
    plan = {
      ...previous.plan,
      calculation:
        follow?.operation || follow?.details || reuseDetails
          ? undefined
          : previous.plan.calculation,
      operation: follow?.operation ?? previous.plan.operation,
      details:
        reuseDetails ||
        follow?.details ||
        (!follow?.operation && previous.plan.details),
    };
  } else {
    plan = transportPlan(messages[0], previousPrompt, question) ?? intent?.plan;
  }

  if (
    growth &&
    comparison?.windows.previous &&
    windows === comparison.windows &&
    comparison.groups.length === 1
  )
    plan = {
      kind: "growth",
      by: /درصد|percent/i.test(text) ? "percent" : "amount",
      filter: comparison.groups[0],
    };

  if (!plan) {
    // A newly dated request should not inherit an old recipient or topic.
    const standalone =
      !pending.length && windows !== priorPeriod && (previous || comparison);
    const parsed = planSchema.safeParse(
      JSON.parse(
        await parse({
          ...input,
          history: standalone ? [] : history,
          stage: "filters",
        }),
      ),
    );
    if (parsed.success) plan = parsed.data;
    if (
      plan &&
      (plan.kind === "expense" || plan.kind === "income") &&
      intent?.constraints
    ) {
      const { ranking, calculation } = intent.constraints;
      if (calculation?.type === "share" && !plan.terms.length && !plan.person)
        return ask(
          fa
            ? "سهم کدوم دسته رو حساب کنم؟"
            : "Which category should I calculate a share for?",
        );
      plan = { ...plan, ...intent.constraints };
      if (ranking) {
        plan.operation = "sum";
        plan.details = true;
      }
    }
  }
  if (!plan || plan.kind === "unsupported") {
    return ask(
      fa
        ? "کدوم هزینه یا درآمد رو بررسی کنم؟"
        : "Which expense or income should I check?",
    );
  }
  if (plan.kind === "clarify") return ask(plan.question);
  if (
    (plan.kind === "expense" || plan.kind === "income") &&
    !follow &&
    messages.some(wantsDetails)
  )
    plan.details = true;
  if (plan.kind === "reduce" && !statedReduction(messages, plan.percent)) {
    return ask(
      fa
        ? "هزینه رو چند درصد کم کنیم؟"
        : "By what percentage should I reduce spending?",
    );
  }
  return analyze(plan, windows, data, settings, fa);
}
