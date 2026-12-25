/**
 * HydrationService — Reconciles IndexedDB with Convex.
 *
 * Fetches all primary collections via ConvexClient and merges them into
 * LocalDataStore's IndexedDB:
 *
 *  • A server document is matched to an existing local row by its `cloudId`,
 *    never inserted a second time under its Convex id.
 *  • Rows with unsent local changes are never overwritten — local writes win.
 *  • References between rows (a transaction's `cardId`) are rewritten to the
 *    local key of the row they point at, so everything stored locally speaks
 *    one id vocabulary.
 *  • Rows that are fully synced but no longer exist on the server are deleted,
 *    so a deletion made on another device propagates here.
 *
 * Unlike the first version this is safe to run repeatedly: `hydrate()` is
 * cheap to call on reconnect, on tab focus, and on a timer.
 */

import type { PaginationResult } from "convex/server";
import type { Doc } from "../../../convex/_generated/dataModel";
import { ConvexClient } from "convex/browser";
import { api } from "../../../convex/_generated/api";
import { localDataStore } from "../store/LocalDataStore";
import { mutationQueue } from "../queue/MutationQueueManager";
import { localStorageManager } from "../storage/LocalStorageManager";
import { EntityType, LocalEntity } from "../types/local-storage";
import { getTombstonedIds, pruneTombstones } from "./tombstones";
import { runSyncPhase } from "./syncPhaseLock";

// ── Types ───────────────────────────────────────────────────────────────────

interface HydrationState {
  hydrated: boolean;
  inProgress: boolean;
  lastHydratedAt: number;
}

/** Ignore refresh requests that arrive within this window of the last run. */
const MIN_REHYDRATE_INTERVAL_MS = 30_000;

/**
 * Collections whose Convex query returns the user's complete set, so a row
 * missing from the response really was deleted upstream.
 *
 * `categories` and `incomeCategories` are deliberately absent: their queries
 * filter out archived rows, so "missing from the response" would wrongly
 * delete every category the user has archived.
 */
const DELETION_AUTHORITATIVE: ReadonlySet<string> = new Set([
  "expenses",
  "income",
  "cards",
  "forValues",
  "loans",
]);

async function investmentHistory(client: ConvexClient, token: string) {
  const entries: Doc<"investments">[] = [];
  let cursor: string | null = null;
  while (true) {
    const result: PaginationResult<Doc<"investments">> = await client.query(api.investments.list, {
      token, paginationOpts: { cursor, numItems: 100 },
    });
    entries.push(...result.page);
    if (result.isDone) return entries;
    cursor = result.continueCursor;
  }
}

// ── Service ─────────────────────────────────────────────────────────────────

class HydrationService {
  private state: HydrationState = {
    hydrated: false,
    inProgress: false,
    lastHydratedAt: 0,
  };
  private queue = mutationQueue;
  private storage = localStorageManager;

  isHydrated(): boolean {
    return this.state.hydrated;
  }

  isInProgress(): boolean {
    return this.state.inProgress;
  }

  /**
   * Pull every Convex collection and reconcile it into IndexedDB.
   *
   * The first call seeds the database. Later calls refresh it — that is how a
   * change made on another device reaches this one. Concurrent calls collapse,
   * and repeat calls inside `MIN_REHYDRATE_INTERVAL_MS` are ignored unless
   * `force` is set.
   */
  async hydrate(
    client: ConvexClient,
    token: string,
    options: { force?: boolean } = {},
  ): Promise<void> {
    if (this.state.inProgress) return;

    const sinceLast = Date.now() - this.state.lastHydratedAt;
    if (
      this.state.hydrated &&
      !options.force &&
      sinceLast < MIN_REHYDRATE_INTERVAL_MS
    ) {
      return;
    }

    this.state.inProgress = true;
    console.log("[HydrationService] Starting hydration");

    try {
      // Fetch AND merge inside the sync-phase lock. The fetch used to run
      // outside it: on reconnect the drain and this pull start together, the
      // queries return the pre-drain server state, and by the time the merge
      // acquired the lock the drain had linked every freshly-created row to
      // its cloud id — so the merge treated those rows as "deleted upstream"
      // and removed the user's own entries. Holding the lock across the fetch
      // means the snapshot always reflects whatever drain finished before us.
      await runSyncPhase(async () => {
      const fetchStartedAt = Date.now();
      const [expenses, income, categories, forValues, cards, incomeCategories, loans, investments] =
        await Promise.all([
          client.query(api.expenses.getExpenses, { token }),
          client.query(api.cardsAndIncome.getIncome, { token }),
          client.query(api.expenses.getCategories, { token }),
          client.query(api.expenses.getForValues, { token }),
          client.query(api.cardsAndIncome.getMyCards, { token }),
          client.query(api.cardsAndIncome.getIncomeCategories, { token }),
          client.query(api.loans.getLoans, { token }),
          // A rolling backend deploy must not block the other collections.
          investmentHistory(client, token).then(entries => {
            localDataStore.setInvestmentBackendMissing(false);
            return entries;
          }).catch(error => {
            if (/could not find public function|function not found/i.test(String(error))) {
              localDataStore.setInvestmentBackendMissing(true);
            }
            console.warn("[HydrationService] Investment history unavailable", error);
            return [];
          }),
        ]);

      // Rows touched by a queued mutation must not be overwritten by the
      // server's older copy. Built inside the lock so a drain finishing just
      // before us is fully reflected.
      const pendingLocalIds = await this.buildPendingIdSet();

      // Cards first: transactions reference them, and the merges below need a
      // complete cloudId → local key map to rewrite those references.
      await this.mergeCollection("cards", cards, pendingLocalIds, fetchStartedAt);
      const cardKeyByCloudId = await this.storage.getCloudIdIndex("cards");

      await this.mergeCollection("categories", categories, pendingLocalIds, fetchStartedAt);
      await this.mergeCollection(
        "incomeCategories",
        incomeCategories,
        pendingLocalIds,
        fetchStartedAt,
      );
      await this.mergeCollection("forValues", forValues, pendingLocalIds, fetchStartedAt);
      // Append-only history. A closed position has an explicit zero valuation.
      await this.mergeCollection("investments", investments, pendingLocalIds, fetchStartedAt);
      await this.mergeCollection("loans", loans, pendingLocalIds, fetchStartedAt);
      await this.mergeCollection(
        "expenses",
        expenses,
        pendingLocalIds,
        fetchStartedAt,
        cardKeyByCloudId,
      );
      await this.mergeCollection(
        "income",
        income,
        pendingLocalIds,
        fetchStartedAt,
        cardKeyByCloudId,
      );
      });

      // Re-read all collections into memory and notify subscribers
      await localDataStore.refresh();

      this.state.hydrated = true;
      this.state.lastHydratedAt = Date.now();
      console.log("[HydrationService] Hydration complete");
    } catch (err) {
      console.error("[HydrationService] Hydration failed:", err);
      // Leave `hydrated` as it was so a later attempt retries.
    } finally {
      this.state.inProgress = false;
    }
  }

  /** Reset state — called on logout so the next login re-hydrates. */
  reset(): void {
    this.state = { hydrated: false, inProgress: false, lastHydratedAt: 0 };
  }

  // ── Pending-mutation tracking ───────────────────────────────────────────

  /**
   * Local keys referenced by anything still sitting in the mutation queue.
   *
   * Reading ids straight off the queue payloads — rather than enumerating each
   * action's shape — means a newly added mutation type cannot accidentally let
   * hydration clobber an unsent local write.
   */
  private async buildPendingIdSet(): Promise<Set<string>> {
    const mutations = await this.queue.getAll();
    const ids = new Set<string>();

    const ID_FIELDS = [
      "__localId",
      "expenseId",
      "originalExpenseId",
      "incomeId",
      "cardId",
      "loanId",
      "categoryId",
      "localExpenseId",
      "localIncomeId",
    ];

    for (const mutation of mutations) {
      const payload = mutation.payload ?? {};
      for (const field of ID_FIELDS) {
        const value = payload[field];
        if (typeof value === "string") ids.add(value);
      }
    }

    return ids;
  }

  // ── IndexedDB merge ─────────────────────────────────────────────────────

  /**
   * Reconcile one collection of Convex documents into IndexedDB.
   *
   * For each server document:
   *  - resolve it to an existing local row via `cloudId` (or its own key)
   *  - skip it if that row has unsent local changes
   *  - otherwise update in place, or insert when it is new here
   *
   * Then remove synced local rows the server no longer has.
   */
  private async mergeCollection(
    collection: EntityType,
    serverDocs: any[],
    pendingLocalIds: Set<string>,
    fetchStartedAt: number,
    cardKeyByCloudId?: Map<string, string>,
  ): Promise<void> {
    const localCollection =
      await this.storage.getEntityCollection<LocalEntity>(collection);

    // Rows deleted locally whose delete mutation may not have landed yet.
    // Re-inserting the server's copy would resurrect them.
    const tombstoned = await getTombstonedIds(collection);

    // cloudId → local key, for rows already linked to the server.
    const keyByCloudId = new Map<string, string>();
    for (const [key, row] of Object.entries(localCollection)) {
      if (row.cloudId) keyByCloudId.set(row.cloudId, key);
    }

    let skipped = 0;
    const seenKeys = new Set<string>();

    // Accumulate the whole pass, then write each collection ONCE. Writing per
    // document rewrote the entire collection N times and froze the UI on
    // reconnect, when hydration and queue drain fire together.
    const updates: Record<string, Record<string, any>> = {};
    const inserts: Record<string, Record<string, any>> = {};

    for (const doc of serverDocs) {
      const cloudId = doc._id;

      // Deleted here while offline — skip until the delete reaches the server.
      if (tombstoned.has(cloudId)) {
        skipped++;
        continue;
      }

      const key =
        keyByCloudId.get(cloudId) ??
        (localCollection[cloudId] ? cloudId : undefined);
      const fields = this.toLocalFields(collection, doc, cardKeyByCloudId, keyByCloudId);

      if (key === undefined) {
        // Unknown here — insert under the Convex id.
        inserts[cloudId] = fields;
        seenKeys.add(cloudId);
        continue;
      }

      seenKeys.add(key);
      const existing = localCollection[key];

      // Never overwrite a row with an unsent local change.
      if (existing.syncStatus !== "synced" || pendingLocalIds.has(key)) {
        skipped++;
        continue;
      }

      // Last-write-wins against the local copy.
      const serverUpdatedAt = fields.updatedAt ?? 0;
      if (serverUpdatedAt >= (existing.updatedAt ?? 0)) {
        updates[key] = fields;
      } else {
        skipped++;
      }
    }

    const inserted = Object.keys(inserts).length;
    const updated = Object.keys(updates).length;
    await this.storage.bulkMergeServerDocs(collection, updates, inserts);

    // A tombstoned id the server no longer returns has finished deleting.
    if (tombstoned.size > 0) {
      await pruneTombstones(
        collection,
        new Set(serverDocs.map((doc) => doc._id as string)),
      );
    }

    // Anything synced that the server no longer returns was deleted elsewhere.
    // Rows that never reached the server are always kept, and collections
    // whose query is filtered server-side never take part. A row that was
    // linked to the server *after* this snapshot was requested (e.g. by a
    // drain in another tab, which this tab's lock cannot serialize) is not
    // "missing upstream" — the snapshot simply predates it.
    let removed = 0;
    if (DELETION_AUTHORITATIVE.has(collection)) {
      const removable = Object.keys(localCollection).filter(
        (key) =>
          !seenKeys.has(key) &&
          !pendingLocalIds.has(key) &&
          !((localCollection[key].lastSyncedAt ?? 0) >= fetchStartedAt),
      );
      removed = await this.storage.removeSyncedEntities(collection, removable);
    }

    console.log(
      `[HydrationService] ${collection}: +${inserted} new, ~${updated} updated, =${skipped} kept local, -${removed} deleted upstream`,
    );
  }

  /**
   * Map Convex document fields to LocalEntity base fields.
   * The storage layer adds id, localId, syncStatus, version.
   */
  private toLocalFields(
    collection: string,
    doc: any,
    cardKeyByCloudId?: Map<string, string>,
    keyByCloudId?: Map<string, string>,
  ): Record<string, any> {
    // A transaction's cardId arrives as a Convex id; store the local key of
    // the card row instead, so every local reference uses one vocabulary.
    const localCardId = (cloudCardId: string | undefined) =>
      cloudCardId
        ? (cardKeyByCloudId?.get(cloudCardId) ?? cloudCardId)
        : cloudCardId;

    const base = {
      cloudId: doc._id,
      updatedAt: doc.updatedAt || doc._creationTime || Date.now(),
      createdAt: doc._creationTime || Date.now(),
    };

    switch (collection) {
      case "expenses":
        return {
          ...base,
          amount: doc.amount,
          ...(doc.amount < 0 ? { refund: true } : {}),
          originalExpenseId: keyByCloudId?.get(doc.originalExpenseId) ?? doc.originalExpenseId,
          title: doc.title,
          category: doc.category,
          for: doc.for,
          date: doc.date,
          cardId: localCardId(doc.cardId),
          loanId: doc.loanId,
          installmentIndex: doc.installmentIndex,
        };
      case "income":
        return {
          ...base,
          amount: doc.amount,
          cardId: localCardId(doc.cardId),
          date: doc.date,
          source: doc.source,
          category: doc.category,
          notes: doc.notes,
        };
      case "categories":
        return {
          ...base,
          name: doc.name,
          type: "expense" as const,
          isArchived: doc.isArchived,
        };
      case "incomeCategories":
        return {
          ...base,
          name: doc.name,
          type: "income" as const,
          isArchived: doc.isArchived,
        };
      case "forValues":
        return {
          ...base,
          value: doc.value,
        };
      case "cards":
        return {
          ...base,
          name: doc.name,
          isArchived: doc.isArchived,
        };
      case "loans":
        return {
          ...base,
          name: doc.name,
          totalAmount: doc.totalAmount,
          totalInstallments: doc.totalInstallments,
          paidInstallments: doc.paidInstallments,
          installmentAmount: doc.installmentAmount,
          monthlyPaymentDay: doc.monthlyPaymentDay,
          startMonth: doc.startMonth,
          startYear: doc.startYear,
          calendar: doc.calendar,
          userId: doc.userId,
        };
      default:
        return { ...base, ...doc };
    }
  }
}

// ── Singleton ───────────────────────────────────────────────────────────────

export const hydrationService = new HydrationService();
