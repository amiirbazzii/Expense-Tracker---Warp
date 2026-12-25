import { renderHook } from "@testing-library/react";
import { useDashboardDerivedData } from "@/hooks/useDashboardDerivedData";
import type { DashboardFilters } from "@/features/dashboard/components/DashboardFilterSheet";

const baseFilters: DashboardFilters = {
  datePreset: "thisMonth",
  categories: [],
  forValues: undefined,
};

const expenses = [
  { _id: "e1", amount: 10, category: ["Food"], date: 1, for: "Personal" },
  { _id: "e2", amount: 20, category: ["Food"], date: 2, for: "Work" },
  { _id: "e3", amount: 30, category: ["Transport"], date: 3, for: "Personal" },
  { _id: "e4", amount: 40, category: ["Card Transfer"], date: 4 },
];

const income = [
  { _id: "i1", amount: 100, category: "Salary", date: 1 },
  { _id: "i2", amount: 200, category: "Gifts", date: 2 },
  { _id: "i3", amount: 300, category: "Card Transfer", date: 3 },
];

const unfiltered = { expenses: baseFilters, income: baseFilters };

const derive = (filters: DashboardFilters, mode: "expenses" | "income" = "expenses") =>
  renderHook(() =>
    useDashboardDerivedData(mode, expenses, income, { ...unfiltered, [mode]: filters }),
  ).result.current;

describe("useDashboardDerivedData", () => {
  it("nets refunds against expenses without affecting income, even on a refund-only day", () => {
    const refund = { ...expenses[0], _id: "refund", date: 86400001, amount: -15, category: ["Refund"] };
    const { result } = renderHook(() =>
      useDashboardDerivedData("expenses", [...expenses, refund], income, unfiltered),
    );
    expect(result.current.totalExpenses).toBe(45);
    expect(result.current.totalIncome).toBe(300);
    expect(result.current.categoryTotalsForMode.Refund).toBe(-15);
    expect(Object.values(result.current.dailyTotalsForMode)).toContain(-15);
    expect(result.current.totalForMode).toBe(45);
  });

  it("excludes Card Transfer from the rows it returns", () => {
    const { filteredExpensesForMode } = derive(baseFilters);

    expect(filteredExpensesForMode.map((e) => e._id)).toEqual(["e1", "e2", "e3"]);
  });

  it("applies the category filter to the returned rows", () => {
    const { filteredExpensesForMode } = derive({
      ...baseFilters,
      categories: ["Food"],
    });

    expect(filteredExpensesForMode.map((e) => e._id)).toEqual(["e1", "e2"]);
  });

  it("applies the `for` filter to the returned rows", () => {
    const { filteredExpensesForMode } = derive({
      ...baseFilters,
      forValues: ["Personal"],
    });

    expect(filteredExpensesForMode.map((e) => e._id)).toEqual(["e1", "e3"]);
  });

  it("applies the category filter to income rows", () => {
    const { filteredIncomeForMode } = derive(
      { ...baseFilters, categories: ["Salary"] },
      "income",
    );

    expect(filteredIncomeForMode.map((i) => i._id)).toEqual(["i1"]);
  });

  // The bug this guards: the category totals were filtered while the rows the
  // UI drilled into were not, so opening a category listed items that were not
  // part of the total displayed for it.
  it("returns rows that reconcile with the totals for every filter", () => {
    for (const filters of [
      baseFilters,
      { ...baseFilters, categories: ["Food"] },
      { ...baseFilters, forValues: ["Personal"] },
      { ...baseFilters, categories: ["Food"], forValues: ["Work"] },
    ]) {
      const { filteredExpensesForMode, categoryTotalsForMode, totalForMode } =
        derive(filters);

      const totalsFromRows: Record<string, number> = {};
      for (const expense of filteredExpensesForMode) {
        for (const category of expense.category) {
          totalsFromRows[category] = (totalsFromRows[category] || 0) + expense.amount;
        }
      }

      expect(totalsFromRows).toEqual(categoryTotalsForMode);
      expect(filteredExpensesForMode.reduce((s, e) => s + e.amount, 0)).toBe(
        totalForMode,
      );
    }
  });
});

describe("rejected rows", () => {
  it("are excluded from every total but nothing else changes", () => {
    const withFailed = [
      ...expenses,
      { _id: "e5", amount: 1000, category: ["Food"], date: 5, for: "Personal", syncStatus: "failed" },
    ];
    const r = renderHook(() =>
      useDashboardDerivedData("expenses", withFailed, income, unfiltered),
    ).result.current;
    expect(r.totalForMode).toBe(60);
    expect(r.categoryTotalsForMode).toEqual({ Food: 30, Transport: 30 });
    expect(r.filteredExpensesForMode.map((e) => e._id)).toEqual(["e1", "e2", "e3"]);
    const failedIncome = { _id: "i4", amount: 999, category: "Salary", date: 4, syncStatus: "failed" };
    const inc = renderHook(() =>
      useDashboardDerivedData("income", expenses, [...income, failedIncome], unfiltered),
    ).result.current;
    expect(inc.totalForMode).toBe(300);
  });
});

it("counts multi-tag rows once, applies multiple people and only totals selected categories", () => {
  const rows = [
    { title: "كيك", amount: 10, date: 1, category: ["Food", "Cafe"], for: ["Me", "Ali"] },
    { title: "کیک", amount: 20, date: 1, category: ["Gifts"], for: "Mary" },
    { title: "کیک", amount: 15, date: 1, category: ["Food"], for: "Other" },
    { title: "Tea", amount: 10, date: 1, category: ["Food"], for: "Ali" },
  ];
  const { result } = renderHook(() => useDashboardDerivedData("expenses", rows, [], {
    expenses: {
      ...baseFilters, categories: ["Food", "Gifts"], forValues: ["Ali", "Mary"],
      minAmount: 10, maxAmount: 20, query: "کیک",
    },
    income: baseFilters,
  }));
  expect(result.current.totalForMode).toBe(30);
  expect(result.current.categoryTotalsForMode).toEqual({ Food: 10, Gifts: 20 });
  expect(Object.values(result.current.dailyTotalsForMode)).toEqual([30]);
  expect(result.current.filteredExpensesForMode).toHaveLength(2);
});
