// Shared by the offline ledger and the Convex transaction.
export type Purchase = {
  amount: number;
  date: number;
  category: string[];
  loanId?: string;
  originalExpenseId?: string;
};

export function isPurchase(row: Purchase) {
  return Number.isFinite(row.amount) && row.amount > 0 && Number.isFinite(row.date) &&
    !row.originalExpenseId && !row.loanId && row.category.length > 0 &&
    !row.category.includes("Card Transfer");
}

// Amounts can include tenths of a toman. Suppress binary rounding residue.
export function remaining(amount: number, refunded: number) {
  if (refunded === 0) return amount;
  const left = amount - refunded;
  if (Math.abs(left) <= Number.EPSILON * Math.max(amount, refunded) * 4) return 0;
  return Number(left.toPrecision(15));
}

export function linkProblem(purchase: Purchase | undefined, refunded: number, firstRefund: number) {
  if (!purchase || !isPurchase(purchase)) return "Select an eligible purchase or unlink the refund.";
  if (!Number.isFinite(firstRefund) || firstRefund < purchase.date) return "A refund cannot precede the purchase.";
  if (!Number.isFinite(refunded) || remaining(purchase.amount, refunded) < 0)
    return "Refunds cannot exceed the original purchase.";
}

export const unlinkFirst = "Unlink or delete the refunds before deleting this purchase.";
