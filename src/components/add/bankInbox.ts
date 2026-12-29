import { z } from "zod";
import type { ExpenseDoc, IncomeDoc } from "@/lib/store";

// Keys mirror BankDirectory on Android. Only exact words count as aliases.
const banks = {
  blu: ["Blu", "بلو", "blubank", "بلو بانک"],
  mellat: ["Mellat", "ملت"],
  sepah: ["Sepah", "سپه"],
  resalat: ["Resalat", "رسالت", "rqbank"],
  melli: ["Melli", "ملی", "bmi"],
  pasargad: ["Pasargad", "پاسارگاد", "bpi", "bpasargad"],
  tobank: ["Tobank", "تو بانک", "توبانک", "to bank"],
  wepod: ["Wepod", "ویپاد", "وی پاد", "wipod", "vipad"],
  hibank: ["HiBank", "های بانک", "هایبانک", "hi bank", "highbank"],
  saderat: ["Saderat", "صادرات", "bsi"],
  tejarat: ["Tejarat", "تجارت"],
  saman: ["Saman", "سامان", "sb24"],
  refah: ["Refah", "رفاه"],
  maskan: ["Maskan", "مسکن"],
  keshavarzi: ["Keshavarzi", "کشاورزی", "bki"],
  mehr: ["Mehr Iran", "مهر ایران", "مهرایران", "mehriran", "qmb"],
  parsian: ["Parsian", "پارسیان"],
  eghtesad: ["Eghtesad Novin", "اقتصاد نوین", "اقتصادنوین", "enbank"],
  shahr: ["Shahr", "شهر"],
  gardeshgari: ["Gardeshgari", "گردشگری", "tourismbank"],
  khavarmianeh: ["Middle East", "خاورمیانه", "خاور میانه", "khavarmianeh"],
  bankino: ["Bankino", "بانکینو"],
  sina: ["Sina", "سینا"],
  sarmayeh: ["Sarmayeh", "سرمایه"],
  ayandeh: ["Ayandeh", "آینده"],
  day: ["Day", "دی", "daybank"],
  iranzamin: ["Iran Zamin", "ایران زمین", "iranzamin", "ایرانزمین"],
  postbank: ["Post Bank", "پست بانک", "پستبانک", "postbank"],
  karafarin: ["Karafarin", "کارآفرین"],
  sanat: ["Sanat va Madan", "صنعت و معدن"],
  taavon: ["Tosee Taavon", "توسعه تعاون", "ttbank"],
  export: ["Tosee Saderat", "توسعه صادرات", "edbi"],
  melal: ["Melal", "ملل"],
  iranvenezuela: ["Iran Venezuela", "ایران و ونزوئلا", "ivbb"],
  sepino: ["Sepino", "سپینو"],
  abank: ["Abank", "آبانک"],
  omidbank: ["Omidbank", "امید بانک", "امیدبانک"],
  bajet: ["Bajet", "باجت"],
  other: ["Other bank"],
};

const identifier = z.string().regex(/^\d+-\d+$/);
const candidate = z.object({
  id: identifier,
  date: z.number().int().positive().max(8.64e15),
  bank: z.enum(Object.keys(banks) as [keyof typeof banks, ...(keyof typeof banks)[]]),
  kind: z.enum(["expense", "income"]).optional(),
  detail: z.enum(["pol", "partialRepayment", "installment", "refund"]).optional(),
  receiptKeys: z.array(z.string().regex(/^[ro]:[A-Za-z0-9+/]{43}=$/)).max(2).optional(),
  receiptCount: z.number().int().positive().optional(),
  roundUp: z.number().positive().optional(),
  assumedRial: z.boolean().optional(),
  amount: z.number().nullish(),
  last4: z.string().regex(/^(?:\d{4})?$/),
  title: z.string().max(48),
});
const response = z.object({
  user: z.string(),
  status: z.enum(["off", "denied", "ready", "error"]),
  alerts: z.enum(["on", "off", "blocked"]).optional(),
  reviewId: identifier.nullable().optional(),
  extraIncome: z.array(identifier).default([]),
  extraExpenses: z.array(identifier).default([]),
  rows: z.array(candidate).max(300).transform(rows =>
    rows.flatMap(row => row.amount != null && row.amount > 0 ? [{
      ...row, amount: row.amount,
      // Older Android readers report the direction of the bank credit.
      kind: row.detail === "refund" ? "expense" as const : row.kind,
    }] : []),
  ),
});
export type BankInbox = z.infer<typeof response>;
export type BankRow = BankInbox["rows"][number];
export type Kind = "expense" | "income";
type Card = { _id: string; name: string };

export function readInbox(data: string, user: string): BankInbox | null {
  try {
    const result = response.safeParse(JSON.parse(data));
    if (!result.success || result.data.user !== user) return null;
    const rows = Array.from(new Map(result.data.rows.map(row => [row.id, row])).values());
    rows.sort((a, b) => b.date - a.date || b.id.localeCompare(a.id, "en", { numeric: true }));
    return { ...result.data, rows };
  } catch {
    return null;
  }
}

export function bankLabel(row: BankRow, language: "en" | "fa" = "en") {
  if (row.detail === "refund" && row.bank === "other") return row.title;
  const name = language === "fa" ? banks[row.bank][1] ?? "بانک دیگر" : banks[row.bank][0];
  return name + (row.last4 ? " • " + row.last4 : "");
}

function normalize(text: string) {
  return text.toLowerCase().replace(/[يى]/g, "ی").replace(/ك/g, "ک")
    .replace(/[۰-۹٠-٩]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/[\s\u200c]+/g, " ").trim();
}

const aliases = Object.entries(banks).map(([key, names]) => ({
  key, names: names.flatMap(name => {
    const word = normalize(name);
    const bank = /[a-z]/.test(word) ? "bank" : "بانک";
    return [word, bank + word, word + bank];
  }),
}));

// Never use the first card as a fallback or ignore a mismatched name or suffix.
export function matchCard(row: BankRow, cards: Card[]) {
  if (row.bank === "other") return "";
  const candidates = cards.flatMap(card => {
    const name = normalize(card.name);
    const suffix = name.match(/\d{4}(?!\d)/)?.[0];
    if (row.last4 && suffix && row.last4 !== suffix) return [];
    const exact = !!row.last4 && suffix === row.last4;
    const words = " " + name.replace(/[^\p{L}]+/gu, " ").trim() + " ";
    const labels = aliases.filter(bank => bank.names.some(alias => words.includes(" " + alias + " ")));
    // "Tosee Saderat" contains the name of a separate bank, Saderat.
    const matches = labels.some(label => label.key === "export")
      ? labels.filter(label => label.key !== "saderat") : labels;
    if (matches.some(bank => bank.key !== row.bank) || (!matches.length && !exact)) return [];
    return [{ id: card._id, exact }];
  });
  const exact = candidates.filter(m => m.exact);
  const choices = exact.length ? exact : candidates;
  return choices.length === 1 ? choices[0].id : "";
}

export type Transfer = {
  debit: BankRow;
  credit: BankRow;
  from?: Card;
  to?: Card;
  fee: number;
};

// Both observed POL pairs have a difference of 2 basis points. Use that
// relationship only to match amounts, never to invent a fee or a deposit.
function matchesPol(debit: BankRow, credit: BankRow, principal: number, difference: number) {
  if (debit.bank === credit.bank || debit.bank === "other" || credit.bank === "other") return false;
  const outgoing = debit.detail === "pol";
  const incoming = credit.detail === "pol";
  if (!outgoing && !incoming) return false;
  if (difference < 0 || difference > principal / 100) return false;

  // A plain signed statement may have no payment-system label. In that
  // case require an exact amount or the observed ratio rounded to a rial.
  const proportional = Math.round(principal / 5_000);
  if (!outgoing || !incoming) return difference === 0 || difference === proportional;
  return difference <= Math.max(20_000, proportional);
}

export function findTransfers(rows: BankRow[], cards: Card[]) {
  const result = new Map<string, Transfer>();
  if (cards.length < 2) return result;
  // Payments with a known purpose, including refunds, cannot form transfers.
  const eligible = rows.filter(row => !row.assumedRial && !row.roundUp && (!row.detail || row.detail === "pol"));
  const byAccount = new Map<string, Card | undefined>();
  const resolved = eligible.map(row => {
    const key = row.bank + ":" + row.last4;
    if (!byAccount.has(key)) {
      const id = matchCard(row, cards);
      byAccount.set(key, cards.find(card => card._id === id));
    }
    return { row, card: byAccount.get(key) };
  });
  const credits = resolved.filter(({ row }) => row.kind === "income");
  const matches = new Map<string, Transfer | null>();
  for (const { row: debit, card: from } of resolved) {
    if (debit.kind === "income") continue;
    for (const { row: credit, card: to } of credits) {
      if (Math.abs(debit.date - credit.date) > 5 * 60_000 || (from && from._id === to?._id)) continue;
      const principal = Math.round(credit.amount * 10);
        const gross = Math.round(debit.amount * 10);
        if (!Number.isSafeInteger(principal) || !Number.isSafeInteger(gross) || principal <= 0) continue;
        const difference = gross - principal;
        if (!matchesPol(debit, credit, principal, difference) &&
            (!from || !to || debit.amount !== credit.amount)) continue;
      const pair = { debit, credit, from, to, fee: difference / 10 };
      // Once a message has multiple candidates, neither side may claim it.
      for (const id of [debit.id, credit.id]) matches.set(id, matches.has(id) ? null : pair);
    }
  }
  for (const [id, pair] of matches) {
    if (pair && matches.get(pair.debit.id) === pair && matches.get(pair.credit.id) === pair) {
      result.set(id, pair);
    }
  }
  return result;
}

type HistoryRow = Pick<ExpenseDoc, "title" | "category" | "date" | "syncStatus">
  | Pick<IncomeDoc, "source" | "category" | "date" | "syncStatus">;

// Learn only from this account's existing local history. An edited title or
// source can match even when the bank never supplies a merchant.
export function suggestCategories(history: HistoryRow[], label: string) {
  const key = normalize(label);
  if (!key) return [];
  let latest = -1;
  let suggestion: string[] = [];
  for (const item of history) {
    if (item.syncStatus === "failed" || item.date <= latest) continue;
    if (normalize("title" in item ? item.title : item.source) !== key) continue;
    const categories = Array.isArray(item.category) ? item.category : [item.category];
    if (categories.includes("Card Transfer")) continue;
    suggestion = categories.filter(Boolean);
    latest = item.date;
  }
  return suggestion;
}
