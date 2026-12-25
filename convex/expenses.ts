import moment from "jalali-moment";
import { idempotentMutation } from "./idempotency";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { linkProblem, unlinkFirst } from "./refundRules";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { ConvexError } from "convex/values";

// Helper function to get user by token
async function getUserByToken(ctx: QueryCtx, token: string) {
  const user = await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", token))
    .first();

  if (!user) {
    throw new ConvexError("Authentication required");
  }

  return user;
}

// A `v.id("cards")` argument only proves the ID is well-formed, not that the
// caller owns the card. Without this check a user can attach their records to
// another user's card and corrupt that user's computed balances.
async function assertCardOwned(ctx: QueryCtx, cardId: Id<"cards"> | undefined, userId: Id<"users">) {
  if (cardId === undefined) return;

  const card = await ctx.db.get(cardId);
  if (!card || card.userId !== userId) {
    throw new ConvexError("Card not found or not authorized");
  }
}

function ledgerAmount({ amount, refund, cardId, category }: {
  amount: number;
  refund?: true;
  cardId?: string;
  category: string[];
}) {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ConvexError("Amount must be a positive number");
  }
  if (refund && (!cardId || !category.some(name => name.trim()) || category.includes("Card Transfer"))) {
    throw new ConvexError("A refund requires a destination card and an expense category.");
  }
  return refund ? -amount : amount;
}

function refundsOf(ctx: MutationCtx, id: Id<"expenses">) {
  return ctx.db.query("expenses").withIndex("by_originalExpenseId", q => q.eq("originalExpenseId", id));
}

// Read only this purchase's refunds. Convex serializes concurrent changes
// against the same index range, including two refunds from different phones.
async function linkedFields(
  ctx: MutationCtx,
  userId: Id<"users">,
  args: Pick<Doc<"expenses">, "category" | "for" | "date"> & {
    originalExpenseId?: Id<"expenses"> | null;
  },
  amount: number,
  current?: Doc<"expenses">,
) {
  // Older clients omit the field. An explicit null unlinks an existing credit.
  const id = args.originalExpenseId === undefined ? current?.originalExpenseId : args.originalExpenseId;
  if (id && amount >= 0) throw new ConvexError("Only refunds can link to purchases.");
  const purchaseId = id ?? (amount > 0 ? current?._id : undefined);
  const purchase = id ? await ctx.db.get(id) : undefined;
  if (id && (!purchase || purchase.userId !== userId || id === current?._id)) {
    throw new ConvexError("Purchase not found or not authorized.");
  }
  if (purchaseId) {
    let refunded = id ? -amount : 0;
    let earliest = id ? args.date : Infinity;
    for await (const refund of refundsOf(ctx, purchaseId)) {
      if (refund._id === current?._id) continue;
      refunded -= refund.amount;
      earliest = Math.min(earliest, refund.date);
    }
    if (refunded > 0) {
      const problem = linkProblem(purchase ?? { amount, category: args.category, date: args.date, loanId: current?.loanId }, refunded, earliest);
      if (problem) throw new ConvexError(problem);
    }
  }
  return {
    originalExpenseId: id ?? undefined,
    category: purchase?.category ?? args.category,
    for: purchase?.for ?? args.for,
  };
}

export const createExpense = idempotentMutation({
  args: {
    token: v.string(),
    amount: v.number(),
    refund: v.optional(v.literal(true)),
    originalExpenseId: v.optional(v.union(v.id("expenses"), v.null())),
    title: v.string(),
    category: v.array(v.string()),
    for: v.array(v.string()),
    date: v.number(),
    cardId: v.optional(v.id("cards")),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    const amount = ledgerAmount(args);
    await assertCardOwned(ctx, args.cardId, user._id);

    const fields = await linkedFields(ctx, user._id, args, amount);
    const expense = await ctx.db.insert("expenses", {
      amount,
      title: args.title,
      ...fields,
      date: args.date,
      createdAt: Date.now(),
      userId: user._id,
      cardId: args.cardId,
    });

    // Add categories to user's categories if they don't exist
    for (const categoryName of fields.category) {
      const existingCategory = await ctx.db
        .query("categories")
        .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", categoryName))
        .first();

      if (!existingCategory) {
        await ctx.db.insert("categories", {
          name: categoryName,
          userId: user._id,
        });
      }
    }

    // Add "for" values to user's forValues if they don't exist
    for (const forValue of fields.for) {
      const existingForValue = await ctx.db
        .query("forValues")
        .withIndex("by_user_value", (q) => q.eq("userId", user._id).eq("value", forValue))
        .first();

      if (!existingForValue) {
        await ctx.db.insert("forValues", {
          value: forValue,
          userId: user._id,
        });
      }
    }

    return expense;
  },
});

export const getExpenses = query({
  args: {
    token: v.string(),
    month: v.optional(v.number()),
    year: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const query = ctx.db
      .query("expenses")
      .withIndex("by_user", (q) => q.eq("userId", user._id));

    const expenses = await query.collect();

    // Filter by month/year if provided
    if (args.month !== undefined && args.year !== undefined) {
      const date = moment(`${args.year}/${args.month}`, 'jYYYY/jM');
      const startOfMonth = date.startOf('jMonth').valueOf();
      const endOfMonth = date.endOf('jMonth').valueOf();

      return expenses.filter(expense => 
        expense.date >= startOfMonth && expense.date <= endOfMonth
      );
    }

    return expenses;
  },
});

export const getExpensesByDateRange = query({
  args: {
    token: v.string(),
    startDate: v.number(),
    endDate: v.number(),
    key: v.optional(v.number()), // Add a key for cache busting
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    // Range-scan the `by_user_date` index instead of collecting the user's
    // entire history and filtering in JS.
    return await ctx.db
      .query("expenses")
      .withIndex("by_user_date", (q) =>
        q
          .eq("userId", user._id)
          .gte("date", args.startDate)
          .lte("date", args.endDate),
      )
      .collect();
  },
});

export const updateExpense = idempotentMutation({
  args: {
    token: v.string(),
    expenseId: v.id("expenses"),
    amount: v.number(),
    refund: v.optional(v.literal(true)),
    originalExpenseId: v.optional(v.union(v.id("expenses"), v.null())),
    title: v.string(),
    category: v.array(v.string()),
    for: v.array(v.string()),
    date: v.number(),
    cardId: v.optional(v.id("cards")),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    const amount = ledgerAmount(args);
    await assertCardOwned(ctx, args.cardId, user._id);

    // Verify the expense belongs to the user
    const expense = await ctx.db.get(args.expenseId);
    if (!expense || expense.userId !== user._id) {
      throw new ConvexError("Expense not found or not authorized");
    }
    if ((expense.amount < 0) !== (amount < 0)) {
      throw new ConvexError("Editing a transaction cannot change its refund status.");
    }

    const fields = await linkedFields(ctx, user._id, args, amount, expense);
    await ctx.db.patch(args.expenseId, {
      amount,
      title: args.title,
      ...fields,
      date: args.date,
      cardId: args.cardId,
      updatedAt: Date.now(),
    });

    // Add new categories to user's categories if they don't exist
    for (const categoryName of fields.category) {
      const existingCategory = await ctx.db
        .query("categories")
        .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", categoryName))
        .first();

      if (!existingCategory) {
        await ctx.db.insert("categories", {
          name: categoryName,
          userId: user._id,
        });
      }
    }

    // Add "for" values to user's forValues if they don't exist
    for (const forValue of fields.for) {
      const existingForValue = await ctx.db
        .query("forValues")
        .withIndex("by_user_value", (q) => q.eq("userId", user._id).eq("value", forValue))
        .first();

      if (!existingForValue) {
        await ctx.db.insert("forValues", {
          value: forValue,
          userId: user._id,
        });
      }
    }

    return { success: true };
  },
});

export const getExpenseById = query({
  args: {
    token: v.string(),
    expenseId: v.id("expenses"),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const expense = await ctx.db.get(args.expenseId);
    if (!expense || expense.userId !== user._id) {
      throw new ConvexError("Expense not found or not authorized");
    }

    return expense;
  },
});

export const getCategories = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const categories = await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    return categories.filter((c) => c.isArchived !== true);
  },
});

export const getAllCategories = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    return await ctx.db
      .query("categories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
  },
});

export const archiveCategory = idempotentMutation({
  args: {
    token: v.string(),
    categoryName: v.string(),
    isArchived: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const category = await ctx.db
      .query("categories")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", args.categoryName))
      .first();

    if (!category) {
      // Category doesn't exist on server yet (created locally only) — nothing to archive
      return { success: true };
    }

    await ctx.db.patch(category._id, {
      isArchived: args.isArchived,
      updatedAt: Date.now(),
    });
    return { success: true };
  },
});

export const deleteCategory = idempotentMutation({
  args: {
    token: v.string(),
    categoryName: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const category = await ctx.db
      .query("categories")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", args.categoryName))
      .first();

    if (!category) {
      // Category doesn't exist on server yet — nothing to delete
      return { success: true };
    }

    // Check if any expense uses this category name
    const expensesUsingCategory = await ctx.db
      .query("expenses")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    const hasTransactions = expensesUsingCategory.some((e) =>
      e.category.includes(args.categoryName),
    );

    if (hasTransactions) {
      throw new ConvexError(
        "Cannot delete category that is used in transactions. Archive it instead.",
      );
    }

    await ctx.db.delete(category._id);
    return { success: true };
  },
});

export const deleteExpense = idempotentMutation({
  args: {
    token: v.string(),
    expenseId: v.id("expenses"),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const expense = await ctx.db.get(args.expenseId);

    if (!expense) {
      throw new ConvexError("Expense not found");
    }

    if (expense.userId !== user._id) {
      throw new ConvexError("You are not authorized to delete this expense");
    }

    if (expense.amount > 0 && await refundsOf(ctx, expense._id).first()) {
      throw new ConvexError(unlinkFirst);
    }
    await ctx.db.delete(args.expenseId);

    return { success: true };
  },
});

export const createCategory = idempotentMutation({
  args: {
    token: v.string(),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    const formattedName = args.name
      .trim()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');

    if (!formattedName) {
      throw new ConvexError("Category name cannot be empty.");
    }

    const existingCategory = await ctx.db
      .query("categories")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", formattedName))
      .first();

    if (existingCategory) {
      // If archived, unarchive it so it becomes active again
      if (existingCategory.isArchived) {
        await ctx.db.patch(existingCategory._id, {
          isArchived: false,
          updatedAt: Date.now(),
        });
      }
      return existingCategory._id;
    }

    return await ctx.db.insert("categories", {
      name: formattedName,
      userId: user._id,
    });
  },
});

export const createForValue = idempotentMutation({
  args: {
    token: v.string(),
    value: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    const formattedValue = args.value
      .trim()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join(' ');

    if (!formattedValue) {
      throw new ConvexError("'For' value cannot be empty.");
    }

    const existingForValue = await ctx.db
      .query("forValues")
      .withIndex("by_user_value", (q) => q.eq("userId", user._id).eq("value", formattedValue))
      .first();

    if (existingForValue) {
      return existingForValue._id;
    }

    return await ctx.db.insert("forValues", {
      value: formattedValue,
      userId: user._id,
    });
  },
});

export const getForValues = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    return await ctx.db
      .query("forValues")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
  },
});
