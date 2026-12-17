import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { query, type QueryCtx } from "./_generated/server";
import { getUserByToken } from "./auth";
import { idempotentMutation } from "./idempotency";
import { valuationFields } from "./schema";
import { valuationError } from "../src/features/investments/model";

async function owner(ctx: QueryCtx, token: string) {
  const user = await getUserByToken({ ctx, token });
  if (!user) throw new ConvexError("Authentication required");
  return user._id;
}

export const record = idempotentMutation({
  args: { token: v.string(), ...valuationFields },
  handler: async (ctx, { token, ...entry }) => {
    const userId = await owner(ctx, token);
    if (
      !Number.isSafeInteger(entry.recordedAt) ||
      entry.recordedAt <= 0 ||
      entry.recordedAt > 8640000000000000
    ) {
      throw new ConvexError("Invalid update time.");
    }
    const error = valuationError(entry);
    if (error) throw new ConvexError(error);
    return ctx.db.insert("investments", { ...entry, userId });
  },
});

export const list = query({
  args: { token: v.string(), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { token, paginationOpts }) => {
    const userId = await owner(ctx, token);
    return ctx.db
      .query("investments")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .paginate(paginationOpts);
  },
});
