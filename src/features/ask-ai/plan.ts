import { z } from "zod";
import { digits, normalize } from "./periods";

const keyword = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .regex(/^[^\r\n]+$/)
  .refine((s) => !!normalize(s));
const terms = z.array(keyword).max(24);
const operation = z.enum(["sum", "count", "average", "min", "max"]);
const filter = z.object({
  kind: z.enum(["expense", "income"]),
  terms,
  exclude: terms.optional(),
  person: z
    .string()
    .max(100)
    .regex(/^[^\r\n]*$/)
    .default(""),
});
const group = filter.extend({ label: keyword });
const clarification = z.object({
  kind: z.literal("clarify"),
  question: z
    .string()
    .trim()
    .min(4)
    .max(250)
    .regex(/^[^\n\r]+[?؟]$/),
});
const single = filter.extend({
  operation: operation.default("sum"),
  details: z.boolean().optional(),
});

// These constraints are bound to the user's literal request on the device.
// Never accept a model-supplied amount, row limit or card ID.
export type Constraints = {
  cardId?: string;
  bounds?: { comparison: "<" | ">" | "<=" | ">="; amount: number }[];
  ranking?: { order: "highest" | "lowest" | "latest"; count: number };
  calculation?: { type: "share" | "net" } | { type: "budget"; amount: number };
};
export type Single = z.infer<typeof single> & Constraints;
export const planSchema = z.union([
  single,
  z.object({
    kind: z.literal("compare"),
    operation,
    groups: z.array(group).min(2).max(4),
  }),
  z.object({
    kind: z.literal("growth"),
    by: z.enum(["amount", "percent"]),
    filter,
  }),
  z.object({
    kind: z.literal("reduce"),
    percent: z.number().positive().max(100),
    group: group.extend({ kind: z.literal("expense") }),
  }),
  clarification,
  z.object({ kind: z.literal("unsupported") }),
]);

export type Filter = z.infer<typeof filter> &
  Pick<Constraints, "cardId" | "bounds">;
export type Plan =
  Exclude<z.infer<typeof planSchema>, z.infer<typeof single>> | Single;
export type Operation = z.infer<typeof operation>;

// The scope of ownership costs is a user choice. Keep the suggested set
// identical to the one applied for a short confirmation, even after a reload.
const carCosts = [
  ["بنزین", "سوخت", "gasoline", "petrol", "fuel"],
  ["تعمیرات", "تعمیر خودرو", "تعمیر ماشین", "car repair"],
  ["بیمه خودرو", "بیمه ماشین", "بیمه بدنه", "بیمه شخص ثالث", "car insurance"],
  ["سرویس خودرو", "سرویس ماشین", "تعویض روغن", "car service"],
];
const scopeQuestion =
  "برای ماشین شخصی، موارد ثبت‌شده با عنوان یا دستهٔ ماشین و خودرو، بنزین، تعمیرات، بیمهٔ خودرو و سرویس رو حساب کنم یا فقط بعضی‌هاشون رو؟";

export function transportPlan(
  original: string,
  lastPrompt: string | undefined,
  reply: string,
): Plan | undefined {
  const text = normalize(original);
  if (
    !/اسنپ(?!\s*(فود|مارکت))/.test(text) ||
    !/ماشین|خودرو/.test(text) ||
    !/بیشتر|کمتر|مقایسه|یا |نسبت به/.test(text) ||
    /میانگین|تعداد|درآمد|اگه|اگر|فقط|بنزین|تعمیر|بیمه|سرویس|به جز|بدون|برای (?!ماشین|خودرو|خودم)\S+/.test(
      text,
    )
  )
    return;
  if (!lastPrompt || lastPrompt.startsWith("چه بازه‌ای"))
    return { kind: "clarify", question: scopeQuestion };
  if (lastPrompt !== scopeQuestion) return;

  // More nuanced answers (exclusions, a different scope, etc.) go to the model.
  const selection = normalize(reply).replace(/[!.؟]+$/, "");
  const confirmed =
    /^(آره|اره|بله|باشه|همه|همشو|همش|همشون|تایید|yes|ok)(?:[ ،]+(?:همه|همشو|همشون|همینها|رو|را|حساب کن|درسته|باشه))*$/.test(
      selection,
    );
  const names = selection.replace(/^فقط /, "").split(/\s*[,،]\s*| و /);
  const selected = carCosts.filter((cost) =>
    names.some(
      (name) =>
        cost.includes(name) || (name === "بیمه" && cost[0] === "بیمه خودرو"),
    ),
  );
  if (!confirmed && selected.length !== names.length) return;
  const car = confirmed
    ? ["ماشین", "خودرو", "car", ...carCosts.flat()]
    : selected.flat();
  return {
    kind: "compare",
    operation: "sum",
    groups: [
      {
        kind: "expense",
        label: "اسنپ",
        terms: ["اسنپ", "snapp"],
        exclude: [
          "اسنپ فود",
          "اسنپفود",
          "اسنپ مارکت",
          "اسنپمارکت",
          "snappfood",
          "snapp food",
          "snappmarket",
          "snapp market",
        ],
        person: "",
      },
      {
        kind: "expense",
        label: confirmed ? "ماشین شخصی" : selected.map((c) => c[0]).join(" و "),
        terms: car,
        person: "",
      },
    ],
  };
}

// A hypothetical reduction must come from the user, not a model default.
export function statedReduction(messages: string[], percent: number) {
  for (const message of messages.slice().reverse()) {
    const text = digits(normalize(message));
    const number =
      text.match(/(\d+(?:\.\d+)?)\s*(?:درصد|٪|%|percent)/) ??
      text.match(/^\s*(\d+(?:\.\d+)?)\s*$/);
    if (number) return Number(number[1]) === percent;
    if (/نصف|نیمه|\b(half|halve|halved)\b/.test(text)) return percent === 50;
    if (/حذف|صفر|کلا نخر|\b(eliminate|stop|cut out)\b/.test(text))
      return percent === 100;
  }
  return false;
}
