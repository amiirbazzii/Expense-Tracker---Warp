import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const valuationFields = {
  category: v.string(),
  icon: v.optional(v.string()),
  assetKey: v.optional(v.string()),
  currency: v.union(v.literal("USD"), v.literal("EUR"), v.literal("GBP"), v.literal("IRR")),
  value: v.number(),
  recordedAt: v.number(),
  holdings: v.array(v.object({
    name: v.string(),
    quantity: v.optional(v.number()),
    unit: v.optional(v.string()),
    value: v.optional(v.number()),
  })),
};

export default defineSchema({
  investments: defineTable({
    userId: v.id("users"),
    ...valuationFields,
  }).index("by_userId", ["userId"]),

  aiUsage: defineTable({
    userId: v.id("users"),
    questions: v.array(v.object({
      id: v.string(),
      at: v.number(),
      timeChecks: v.number(),
      complete: v.boolean(),
    })),
  }).index("by_user", ["userId"]),

  aiChats: defineTable({
    userId: v.id("users"),
    chatId: v.string(),
    updatedAt: v.number(),
    turns: v.array(v.object({
      question: v.string(),
      answer: v.string(),
      sent: v.number(),
      received: v.number(),
      pending: v.boolean(),
    })),
  }).index("by_user_updated", ["userId", "updatedAt"]),

  users: defineTable({
    username: v.string(),
    hashedPassword: v.string(),
    tokenIdentifier: v.string(),
    hasSeenOnboarding: v.optional(v.boolean()),
    hashedRecoveryCode: v.optional(v.string()),
    recoveryCodeCreatedAt: v.optional(v.number()),
  })
    .index("by_username", ["username"])
    .index("by_token", ["tokenIdentifier"])
    // Indexed so recovery-code lookups never scan the whole users table.
    .index("by_recovery_code", ["hashedRecoveryCode"]),

  expenses: defineTable({
    amount: v.number(),
    title: v.string(),
    category: v.array(v.string()),
    for: v.array(v.string()),
    date: v.number(),
    createdAt: v.number(),
    userId: v.id("users"),
    cardId: v.optional(v.id("cards")),
    // A refund keeps its own card and settlement time.
    originalExpenseId: v.optional(v.id("expenses")),
    // Set only on loan-installment expenses: which loan and which installment
    // (0-based) this payment covers. The pair is the idempotency key that
    // lets payInstallment retries detect an already-applied payment.
    loanId: v.optional(v.id("loans")),
    installmentIndex: v.optional(v.number()),
    // Set by every update mutation; absent on documents created before it
    // existed (clients fall back to _creationTime). Drives last-write-wins
    // during hydration so an edit made on another device replaces a row this
    // device edited earlier.
    updatedAt: v.optional(v.number()),
  }).index("by_user", ["userId"]).index("by_user_date", ["userId", "date"]).index("by_card", ["cardId"]).index("by_loan", ["loanId"])
    .index("by_originalExpenseId", ["originalExpenseId"]),

  categories: defineTable({
    name: v.string(),
    userId: v.id("users"),
    isArchived: v.optional(v.boolean()),
    // Set by every update mutation; absent on documents created before it
    // existed (clients fall back to _creationTime). Drives last-write-wins
    // during hydration so an edit made on another device replaces a row this
    // device edited earlier.
    updatedAt: v.optional(v.number()),
  }).index("by_user", ["userId"]).index("by_user_name", ["userId", "name"]),

  forValues: defineTable({
    value: v.string(),
    userId: v.id("users"),
  }).index("by_user", ["userId"]).index("by_user_value", ["userId", "value"]),

  cards: defineTable({
    name: v.string(),
    userId: v.id("users"),
    createdAt: v.number(),
    isArchived: v.optional(v.boolean()),
    // Set by every update mutation; absent on documents created before it
    // existed (clients fall back to _creationTime). Drives last-write-wins
    // during hydration so an edit made on another device replaces a row this
    // device edited earlier.
    updatedAt: v.optional(v.number()),
  }).index("by_user", ["userId"]).index("by_user_name", ["userId", "name"]),

  income: defineTable({
    amount: v.number(),
    cardId: v.id("cards"),
    date: v.number(),
    source: v.string(),
    category: v.string(),
    notes: v.optional(v.string()),
    userId: v.id("users"),
    createdAt: v.number(),
    // Set by every update mutation; absent on documents created before it
    // existed (clients fall back to _creationTime). Drives last-write-wins
    // during hydration so an edit made on another device replaces a row this
    // device edited earlier.
    updatedAt: v.optional(v.number()),
  }).index("by_user", ["userId"]).index("by_user_date", ["userId", "date"]).index("by_card", ["cardId"]),

  userSettings: defineTable({
    userId: v.id("users"),
    currency: v.union(
      v.literal("USD"),
      v.literal("EUR"),
      v.literal("GBP"),
      v.literal("IRR")
    ),
    calendar: v.union(v.literal("gregorian"), v.literal("jalali")),
    language: v.optional(v.union(v.literal("en"), v.literal("fa"))),
    updatedAt: v.number(),
  }).index("by_user", ["userId"]),

  incomeCategories: defineTable({
    name: v.string(),
    userId: v.id("users"),
    isArchived: v.optional(v.boolean()),
    // Set by every update mutation; absent on documents created before it
    // existed (clients fall back to _creationTime). Drives last-write-wins
    // during hydration so an edit made on another device replaces a row this
    // device edited earlier.
    updatedAt: v.optional(v.number()),
  }).index("by_user", ["userId"]).index("by_user_name", ["userId", "name"]),

  loans: defineTable({
    name: v.string(),
    totalAmount: v.number(),
    totalInstallments: v.number(),
    paidInstallments: v.number(),
    installmentAmount: v.number(),
    monthlyPaymentDay: v.number(), // 1-31
    startMonth: v.number(), // 1-12
    startYear: v.number(),  // e.g. 2025
    // Optional so existing Gregorian rows remain valid and keep their old behavior.
    calendar: v.optional(v.union(v.literal("gregorian"), v.literal("jalali"))),
    userId: v.id("users"),
    createdAt: v.number(),
    // Set by every update mutation; absent on documents created before it
    // existed (clients fall back to _creationTime). Drives last-write-wins
    // during hydration so an edit made on another device replaces a row this
    // device edited earlier.
    updatedAt: v.optional(v.number()),
  }).index("by_user", ["userId"]),

  // One row per applied client mutation, keyed by the offline queue item's
  // idempotency key. A retry whose first attempt actually committed (response
  // lost to a crash or dropped connection) finds its key here and gets the
  // recorded result back instead of writing a duplicate.
  mutationLog: defineTable({
    userId: v.id("users"),
    key: v.string(),
    result: v.any(),
    createdAt: v.number(),
  }).index("by_user_key", ["userId", "key"]),
});
