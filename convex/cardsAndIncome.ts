import { v } from "convex/values";
import { idempotentMutation } from "./idempotency";
import { query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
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

function assertValidAmount(amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ConvexError("Amount must be a positive number");
  }
}

// Card Operations
export const addCard = idempotentMutation({
  args: {
    token: v.string(),
    name: v.string(),
    __localId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    return await ctx.db.insert("cards", {
      name: args.name,
      userId: user._id,
      createdAt: Date.now(),
    });
  },
});

export const getMyCards = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    return await ctx.db
      .query("cards")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
  },
});

export const deleteCard = idempotentMutation({
  args: {
    token: v.string(),
    cardId: v.id("cards"),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const card = await ctx.db.get(args.cardId);

    if (!card || card.userId !== user._id) {
      throw new ConvexError("Card not found or not authorized to delete");
    }

    // Only the owner's own records can block deletion. Scanning `by_card`
    // across all users let anyone permanently block a card from being deleted
    // by pointing a record of their own at it.
    const expensesUsingCard = await ctx.db
      .query("expenses")
      .withIndex("by_card", (q) => q.eq("cardId", args.cardId))
      .filter((q) => q.eq(q.field("userId"), user._id))
      .first();

    if (expensesUsingCard) {
      throw new ConvexError("Cannot delete card used in expenses");
    }

    const incomeUsingCard = await ctx.db
      .query("income")
      .withIndex("by_card", (q) => q.eq("cardId", args.cardId))
      .filter((q) => q.eq(q.field("userId"), user._id))
      .first();

    if (incomeUsingCard) {
      throw new ConvexError("Cannot delete card used in income");
    }

    await ctx.db.delete(args.cardId);
  },
});

export const updateCard = idempotentMutation({
  args: {
    token: v.string(),
    cardId: v.id("cards"),
    isArchived: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const card = await ctx.db.get(args.cardId);
    if (!card || card.userId !== user._id) {
      throw new ConvexError("Card not found or not authorized to update");
    }

    await ctx.db.patch(args.cardId, {
      isArchived: args.isArchived,
      updatedAt: Date.now(),
    });
  },
});

// Income Operations
export const createIncome = idempotentMutation({
  args: {
    token: v.string(),
    amount: v.number(),
    cardId: v.id("cards"),
    date: v.number(),
    source: v.string(),
    category: v.string(),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    assertValidAmount(args.amount);
    await assertCardOwned(ctx, args.cardId, user._id);

    const income = await ctx.db.insert("income", {
      amount: args.amount,
      cardId: args.cardId,
      date: args.date,
      source: args.source,
      category: args.category,
      notes: args.notes,
      userId: user._id,
      createdAt: Date.now(),
    });

    // Add category to user's incomeCategories table if it doesn't already exist
    const existingCategory = await ctx.db
      .query("incomeCategories")
      .withIndex("by_user_name", (q) =>
        q.eq("userId", user._id).eq("name", args.category),
      )
      .first();

    if (existingCategory) {
      // If archived, unarchive it so it becomes active again
      if (existingCategory.isArchived) {
        await ctx.db.patch(existingCategory._id, {
          isArchived: false,
          updatedAt: Date.now(),
        });
      }
    } else {
      await ctx.db.insert("incomeCategories", {
        name: args.category,
        userId: user._id,
      });
    }

    return income;
  },
});

export const getIncome = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    return await ctx.db
      .query("income")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
  },
});

export const getIncomeByDateRange = query({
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
      .query("income")
      .withIndex("by_user_date", (q) =>
        q
          .eq("userId", user._id)
          .gte("date", args.startDate)
          .lte("date", args.endDate),
      )
      .collect();
  },
});

export const getUniqueIncomeCategories = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    if (!user) {
      return [];
    }

    const categories = await ctx.db
      .query("incomeCategories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
    return categories.filter((c) => c.isArchived !== true).map((c) => c.name);
  },
});

export const getIncomeCategories = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    if (!user) {
      return [];
    }

    const categories = await ctx.db
      .query("incomeCategories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    return categories.filter((c) => c.isArchived !== true);
  },
});

export const getAllIncomeCategories = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    if (!user) {
      return [];
    }

    return await ctx.db
      .query("incomeCategories")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();
  },
});

export const createIncomeCategory = idempotentMutation({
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
      .query("incomeCategories")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", formattedName))
      .first();

    if (existingCategory) {
      if (existingCategory.isArchived) {
        await ctx.db.patch(existingCategory._id, {
          isArchived: false,
          updatedAt: Date.now(),
        });
      }
      return existingCategory._id;
    }

    return await ctx.db.insert("incomeCategories", {
      name: formattedName,
      userId: user._id,
    });
  },
});

export const archiveIncomeCategory = idempotentMutation({
  args: {
    token: v.string(),
    categoryName: v.string(),
    isArchived: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const category = await ctx.db
      .query("incomeCategories")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", args.categoryName))
      .first();

    if (!category) {
      return { success: true };
    }

    await ctx.db.patch(category._id, {
      isArchived: args.isArchived,
      updatedAt: Date.now(),
    });
    return { success: true };
  },
});

export const deleteIncomeCategory = idempotentMutation({
  args: {
    token: v.string(),
    categoryName: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const category = await ctx.db
      .query("incomeCategories")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", args.categoryName))
      .first();

    if (!category) {
      return { success: true };
    }

    // Check if any income uses this category name
    const incomeUsingCategory = await ctx.db
      .query("income")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    const hasTransactions = incomeUsingCategory.some(
      (i) => i.category === args.categoryName,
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

export const getIncomeById = query({
  args: {
    token: v.string(),
    incomeId: v.id("income"),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const income = await ctx.db.get(args.incomeId);
    if (!income || income.userId !== user._id) {
      throw new ConvexError("Income not found or not authorized");
    }

    return income;
  },
});

export const updateIncome = idempotentMutation({
  args: {
    token: v.string(),
    incomeId: v.id("income"),
    amount: v.number(),
    source: v.string(),
    category: v.string(),
    date: v.number(),
    cardId: v.id("cards"),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);
    assertValidAmount(args.amount);
    await assertCardOwned(ctx, args.cardId, user._id);

    const income = await ctx.db.get(args.incomeId);
    if (!income || income.userId !== user._id) {
      throw new ConvexError("Income not found or not authorized");
    }

    await ctx.db.patch(args.incomeId, {
      amount: args.amount,
      source: args.source,
      category: args.category,
      date: args.date,
      cardId: args.cardId,
      notes: args.notes,
      updatedAt: Date.now(),
    });

    // Ensure the updated category exists in incomeCategories
    const existingCategory = await ctx.db
      .query("incomeCategories")
      .withIndex("by_user_name", (q) =>
        q.eq("userId", user._id).eq("name", args.category),
      )
      .first();

    if (existingCategory) {
      if (existingCategory.isArchived) {
        await ctx.db.patch(existingCategory._id, {
          isArchived: false,
          updatedAt: Date.now(),
        });
      }
    } else {
      await ctx.db.insert("incomeCategories", {
        name: args.category,
        userId: user._id,
      });
    }

    return { success: true };
  },
});

export const deleteIncome = idempotentMutation({
  args: {
    token: v.string(),
    incomeId: v.id("income"),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    const income = await ctx.db.get(args.incomeId);

    if (!income) {
      throw new ConvexError("Income record not found");
    }

    if (income.userId !== user._id) {
      throw new ConvexError(
        "You are not authorized to delete this income record",
      );
    }

    await ctx.db.delete(args.incomeId);

    return { success: true };
  },
});

export const getCardBalances = query({
  args: {
    token: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    // Get all cards for the user
    const cards = await ctx.db
      .query("cards")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    // Get all income and expenses for the user
    const income = await ctx.db
      .query("income")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    const expenses = await ctx.db
      .query("expenses")
      .withIndex("by_user", (q) => q.eq("userId", user._id))
      .collect();

    // Calculate balances for each card
    const cardBalances = cards.map((card) => {
      const cardIncome = income
        .filter((inc) => inc.cardId === card._id)
        .reduce((sum, inc) => sum + inc.amount, 0);

      const cardExpenses = expenses
        .filter((exp) => exp.cardId === card._id)
        .reduce((sum, exp) => sum + exp.amount, 0);

      return {
        cardId: card._id,
        cardName: card.name,
        totalIncome: cardIncome,
        totalExpenses: cardExpenses,
        balance: cardIncome - cardExpenses,
      };
    });

    return cardBalances;
  },
});

export const transferFunds = idempotentMutation({
  args: {
    token: v.string(),
    fromCardId: v.id("cards"),
    toCardId: v.id("cards"),
    amount: v.number(),
    fee: v.optional(v.number()),
    date: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await getUserByToken(ctx, args.token);

    if (args.fromCardId === args.toCardId) {
      throw new ConvexError("Cannot transfer funds to the same card.");
    }

    if (!Number.isFinite(args.amount) || args.amount <= 0) {
      throw new ConvexError("Transfer amount must be positive.");
    }
    // Old clients queued any fee separately. Never infer one on replay.
    const fee = args.fee ?? 0;
    if (!Number.isFinite(fee) || fee < 0) {
      throw new ConvexError("Invalid transfer fee.");
    }

    const fromCard = await ctx.db.get(args.fromCardId);
    const toCard = await ctx.db.get(args.toCardId);

    if (
      !fromCard ||
      fromCard.userId !== user._id ||
      !toCard ||
      toCard.userId !== user._id
    ) {
      throw new ConvexError("One or both cards not found or not authorized.");
    }

    // We record a transfer that already happened. Missing history can make
    // the source card's tracked balance negative.
    const now = Date.now();
    // Older clients did not send a transaction time. Offline transfers from
    // newer clients keep their original instant on both sides of the transfer.
    const date = args.date ?? now;
    if (!Number.isFinite(date)) throw new ConvexError("Invalid transfer date.");

    // Create an expense for the 'from' card
    const expenseId = await ctx.db.insert("expenses", {
      amount: args.amount,
      cardId: args.fromCardId,
      date,
      title: `Transfer to ${toCard.name}`,
      category: ["Card Transfer"],
      for: [],
      userId: user._id,
      createdAt: now,
    });

    // Create an income for the 'to' card
    const incomeId = await ctx.db.insert("income", {
      amount: args.amount,
      cardId: args.toCardId,
      date,
      source: "Card Transfer",
      category: "Card Transfer",
      notes: `Transfer from ${fromCard.name}`,
      userId: user._id,
      createdAt: now,
    });

    if (fee === 0) return { expenseId, incomeId };

    // The principal, fee and idempotency result commit in one mutation.
    const category = "Bank fees";
    const feeExpenseId = await ctx.db.insert("expenses", {
      amount: fee,
      cardId: args.fromCardId,
      date,
      title: "Transfer fee",
      category: [category],
      for: [],
      userId: user._id,
      createdAt: now,
    });
    const existing = await ctx.db
      .query("categories")
      .withIndex("by_user_name", (q) => q.eq("userId", user._id).eq("name", category))
      .first();
    if (!existing) {
      await ctx.db.insert("categories", { name: category, userId: user._id });
    }
    return { expenseId, incomeId, feeExpenseId };
  },
});
