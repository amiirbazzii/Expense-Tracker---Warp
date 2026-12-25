import type { ExpenseDoc } from "./store";
import { isPurchase, remaining } from "../../convex/refundRules";

export class RefundError extends Error {}

function totals(rows: ExpenseDoc[], editing?: string) {
  const credits = new Map<string, number>();
  for (const row of rows) {
    const id = row.originalExpenseId;
    if (id && row.amount < 0 && row._id !== editing && row.syncStatus !== "failed")
      credits.set(id, (credits.get(id) ?? 0) - row.amount);
  }
  return credits;
}

// Project only the spending report. Keep the ledger and running card balances
// in settlement order, including when a different card received the money.
export function reportExpenses(rows: ExpenseDoc[]) {
  const credits = totals(rows);
  if (!credits.size) return rows.some(row => row.syncStatus === "failed") ? rows.filter(row => row.syncStatus !== "failed") : rows;
  const purchases = new Set<string>();
  for (const row of rows) {
    if (credits.has(row._id) && row.syncStatus !== "failed" && isPurchase(row)) purchases.add(row._id);
  }
  const net: ExpenseDoc[] = [];
  for (const row of rows) {
    if (row.syncStatus === "failed" || (row.originalExpenseId && purchases.has(row.originalExpenseId))) continue;
    if (!purchases.has(row._id)) {
      net.push(row);
      continue;
    }
    const refundedAmount = credits.get(row._id)!;
    net.push({ ...row, refundedAmount, amount: remaining(row.amount, refundedAmount) });
  }
  return net;
}

export function normalizeSearch(value: string) {
  return value.toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک")
    .replace(/[۰-۹٠-٩]/g, c => String(c.charCodeAt(0) & 15))
    .replace(/[^\p{L}\p{N}]/gu, "").replace(/دیجیکالا/g, "digikala");
}

export type PurchaseOption = {
  row: ExpenseDoc;
  available: number;
  merchant: string;
  card?: string;
};

// Only built for an open refund editor. Reuse normalized values across edits.
export function purchaseOptions(rows: ExpenseDoc[], cards: { _id: string; name: string }[], editing?: string) {
  const credits = totals(rows, editing);
  const names = new Map(cards.map(c => [c._id, c.name]));
  const options = new Map<string, PurchaseOption>();
  for (const row of rows) {
    if (row.syncStatus === "failed" || !isPurchase(row) || row._id === editing) continue;
    const available = remaining(row.amount, credits.get(row._id) ?? 0);
    if (available <= 0) continue;
    const card = row.cardId ? names.get(row.cardId) : undefined;
    const merchant = normalizeSearch(row.title);
    options.set(row._id, { row, available, card, merchant });
  }
  return options;
}

export function searchPurchase(option: PurchaseOption, query: string) {
  if (!query || option.merchant.includes(query)) return true;
  const { row, card, available } = option;
  return [String(row.amount), String(available), card, ...row.category, ...row.for]
    .some(value => value && normalizeSearch(value).includes(query));
}

type Match = { amount: number; date: number; title: string; cardId?: string; receiptKeys?: string[] };

// Keep a bounded set of the strongest candidates. A recent or equal amount
// alone is never enough to preselect a purchase.
export function rankPurchases(options: Map<string, PurchaseOption>, match: Match) {
  const best: { option: PurchaseOption; score: number }[] = [];
  const name = normalizeSearch(match.title);
  const specific = name.length > 2 && name !== "refund" && name !== "storerefund";
  let strong = 0;
  let suggested: string | undefined;
  for (const option of options.values()) {
    const { row, available, merchant } = option;
    if (row.date > match.date || available < match.amount) continue;
    const ref = match.receiptKeys?.some(key => row.receiptKeys?.includes(key));
    const exact = match.amount > 0 && available === match.amount;
    const sameCard = !!match.cardId && match.cardId === row.cardId;
    const sameName = specific && merchant === name;
    const similar = specific && merchant.includes(name);
    const age = (match.date - row.date) / 86400000;
    const score = (ref ? 100 : 0) + (sameName ? 40 : similar ? 24 : 0) +
      (exact ? 30 : 0) + (sameCard ? 10 : 0) + 8 / (1 + age / 30);
    if (match.amount > 0 && (ref || (sameName && exact && (!match.cardId || sameCard) && age <= 90))) {
      strong++;
      suggested = row._id;
    }
    if (!ref && !similar && !exact) continue;
    if (best.length === 3 && score <= best[2].score) continue;
    const at = best.findIndex(item => score > item.score);
    best.splice(at < 0 ? best.length : at, 0, { option, score });
    if (best.length > 3) best.pop();
  }
  return { best: best.map(item => item.option), suggested: strong === 1 ? suggested : undefined };
}
