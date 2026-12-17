/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as aiLimits from "../aiLimits.js";
import type * as askAI from "../askAI.js";
import type * as auth from "../auth.js";
import type * as cardsAndIncome from "../cardsAndIncome.js";
import type * as expenses from "../expenses.js";
import type * as idempotency from "../idempotency.js";
import type * as internal_ from "../internal.js";
import type * as investments from "../investments.js";
import type * as loans from "../loans.js";
import type * as userSettings from "../userSettings.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  aiLimits: typeof aiLimits;
  askAI: typeof askAI;
  auth: typeof auth;
  cardsAndIncome: typeof cardsAndIncome;
  expenses: typeof expenses;
  idempotency: typeof idempotency;
  internal: typeof internal_;
  investments: typeof investments;
  loans: typeof loans;
  userSettings: typeof userSettings;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
