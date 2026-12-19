import { isSameDay } from "date-fns";

/**
 * The picker supplies a local calendar day, never a time. New rows use the
 * submit time. Edits use the original instant, including seconds and millis.
 * Avoid rebuilding an unchanged instant even during a repeated DST hour.
 */
export function transactionTimestamp(day?: Date, reference = Date.now()): number {
  if (!day || isSameDay(day, reference)) return reference;
  const date = new Date(reference);
  return date.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
}

type Transaction = { date: number; _creationTime: number; _id: string };

export function newestTransactionFirst(a: Transaction, b: Transaction) {
  return b.date - a.date || b._creationTime - a._creationTime || b._id.localeCompare(a._id);
}
