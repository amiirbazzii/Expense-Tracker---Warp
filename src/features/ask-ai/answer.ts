import { CONTEXT_SIZE, MAX_INPUT } from "../../../convex/aiLimits";
import moment from "jalali-moment";
import { analyze, ask, askGrowthPeriods, type Data } from "./analysis";
import { dateFormat, normalize, periods } from "./periods";
import { planSchema, statedReduction, transportPlan } from "./plan";
import type { Doc } from "../../../convex/_generated/dataModel";

export type Chat = Pick<Doc<"aiChats">, "chatId" | "turns" | "updatedAt">;
type Settings = Pick<Doc<"userSettings">, "calendar" | "currency">;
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
  const messages = [...pending.map((t) => t.question), question];
  const fa = /[\u0600-\u06ff]/.test(messages.join(" "));
  // Preserve the original request even when several clarifications follow.
  // First lines contain scope only. Computed results and category names stay local.
  const context =
    pending.length > 2
      ? [pending[0], ...pending.slice(-2)]
      : turns.slice(-Math.ceil(CONTEXT_SIZE / 2));
  const history = context.flatMap((t) => [
    { role: "user" as const, content: t.question.slice(0, MAX_INPUT) },
    {
      role: "assistant" as const,
      content: t.answer.split("\n")[0].slice(0, MAX_INPUT),
    },
  ]);
  if (history.length > CONTEXT_SIZE)
    history.splice(pending.length > 2 ? 1 : 0, history.length - CONTEXT_SIZE);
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
  const windows = await periods(input, priorMessages, parse, now, growth);
  if (growth && !windows?.previous) return askGrowthPeriods(fa);
  if (!windows)
    return ask(
      fa
        ? "چه بازه‌ای مدنظرته؟ مثلاً این ماه، ماه قبل یا کلاً؟"
        : "Which period should I check? This month, last month or all time?",
    );

  const local = transportPlan(messages[0], previousPrompt, question);
  const parsed = planSchema.safeParse(
    local ?? JSON.parse(await parse({ ...input, stage: "filters" })),
  );
  if (!parsed.success || parsed.data.kind === "unsupported") {
    return ask(
      fa
        ? "می‌خوای کدوم هزینه‌ها یا درآمدها رو مقایسه کنم، رشد کدوم دسته‌ها رو بررسی کنم یا صرفه‌جویی رو با چه تغییری حساب کنم؟"
        : "Which expenses or income should I compare, or what spending change should I estimate?",
    );
  }
  const plan = parsed.data;
  if (plan.kind === "clarify") return ask(plan.question);
  if (plan.kind === "reduce" && !statedReduction(messages, plan.percent)) {
    return ask(
      fa
        ? "هزینه رو چند درصد کم کنیم؟"
        : "By what percentage should I reduce spending?",
    );
  }
  return analyze(plan, windows, data, settings.currency, fa);
}
