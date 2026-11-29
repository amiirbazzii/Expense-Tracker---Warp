export const RECENT_TRANSACTION_BALANCE_LIMIT = 30;

export interface BalanceTransaction {
  id: string;
  cardId?: string;
  amount: number;
  date: number;
  createdAt: number;
  syncStatus?: string;
}

interface CardIdentity {
  id: string;
  cloudId?: string;
}

type SignedTransaction = BalanceTransaction & {
  balanceKey: string;
  effect: number;
};

const oldestFirst = (a: BalanceTransaction, b: BalanceTransaction) =>
  a.date - b.date || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

const newestFirst = (a: BalanceTransaction, b: BalanceTransaction) =>
  b.date - a.date || b.createdAt - a.createdAt || b.id.localeCompare(a.id);

/**
 * Calculates each card's running balance in transaction-date order, then keeps
 * only the 30 newest income/expense rows across all cards. Rows on the same
 * date follow registration order. Rejected rows do not affect balances or
 * consume one of the 30 slots.
 */
export function calculateRecentTransactionBalances(
  expenses: BalanceTransaction[],
  income: BalanceTransaction[],
  cards: CardIdentity[],
): Map<string, number> {
  const cardKeys = new Map<string, string>();

  for (const card of cards) {
    cardKeys.set(card.id, card.id);
    if (card.cloudId) cardKeys.set(card.cloudId, card.id);
  }

  const withBalanceEffect = (
    transaction: BalanceTransaction,
    direction: 1 | -1,
  ): SignedTransaction => ({
    ...transaction,
    balanceKey:
      (transaction.cardId && cardKeys.get(transaction.cardId)) ??
      transaction.cardId ??
      "",
    effect: direction * transaction.amount,
  });

  const transactions: SignedTransaction[] = [
    ...expenses.map((transaction) => withBalanceEffect(transaction, -1)),
    ...income.map((transaction) => withBalanceEffect(transaction, 1)),
  ].filter(
    (transaction) =>
      transaction.syncStatus !== "failed" && transaction.balanceKey,
  );

  const recentIds = new Set(
    [...transactions]
      .sort(newestFirst)
      .slice(0, RECENT_TRANSACTION_BALANCE_LIMIT)
      .map((transaction) => transaction.id),
  );

  const runningBalances = new Map<string, number>();
  const result = new Map<string, number>();

  for (const transaction of [...transactions].sort(oldestFirst)) {
    const balance =
      (runningBalances.get(transaction.balanceKey) ?? 0) + transaction.effect;
    runningBalances.set(transaction.balanceKey, balance);

    if (recentIds.has(transaction.id)) {
      result.set(transaction.id, balance);
    }
  }

  return result;
}
