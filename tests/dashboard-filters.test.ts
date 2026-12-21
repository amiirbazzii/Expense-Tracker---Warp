import { renderHook, act } from "@testing-library/react";
import { useDashboardFilters } from "@/hooks/useDashboardFilters";

describe("useDashboardFilters", () => {
  it("starts unfiltered", () => {
    const { result } = renderHook(() => useDashboardFilters());

    expect(result.current.mode).toBe("expenses");
    expect(result.current.hasActiveFilters).toBe(false);
  });

  it("keeps categories and people on their own tab when switching modes", () => {
    const { result } = renderHook(() => useDashboardFilters());

    act(() => {
      result.current.setFilters({
        datePreset: "thisMonth",
        categories: ["Groceries"],
        forValues: ["Personal"],
      });
    });
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => result.current.setMode("income"));

    expect(result.current.mode).toBe("income");
    expect(result.current.filters.categories).toEqual([]);
    expect(result.current.filters.forValues).toBeUndefined();
    expect(result.current.activeCount).toBe(0);

    act(() => result.current.setFilters({ datePreset: "thisMonth", categories: ["Salary"] }));
    act(() => result.current.setMode("expenses"));
    expect(result.current.filters.categories).toEqual(["Groceries"]);
    expect(result.current.filters.forValues).toEqual(["Personal"]);
    expect(result.current.activeCount).toBe(2);

    act(() => result.current.setMode("income"));
    expect(result.current.filters.categories).toEqual(["Salary"]);
    expect(result.current.activeCount).toBe(1);
  });

  it("shares dates, search and inclusive amount bounds when applying or navigating months", () => {
    const { result } = renderHook(() => useDashboardFilters());
    const common = { query: "bonus", minAmount: 0, maxAmount: 100 };
    act(() => result.current.setFilters({
      ...common, datePreset: "lastMonth", categories: ["Food"], forValues: ["Work"],
    }));
    act(() => result.current.setMode("income"));
    expect(result.current.filters).toEqual({ ...common, datePreset: "lastMonth", categories: [] });
    act(() => result.current.setFilters({ ...result.current.filters, categories: ["Salary"] }));
    act(() => result.current.changeMonth(-1));
    const { expenses, income } = result.current.filtersByMode;
    expect(income).toMatchObject({ ...common, datePreset: "month", categories: ["Salary"] });
    expect(expenses).toMatchObject({
      ...common, datePreset: "month", start: income.start, categories: ["Food"], forValues: ["Work"],
    });
  });

  it("keeps the date range across a mode change", () => {
    const { result } = renderHook(() => useDashboardFilters());

    act(() => {
      result.current.setFilters({
        datePreset: "lastMonth",
        categories: ["Groceries"],
      });
    });
    act(() => result.current.setMode("income"));

    expect(result.current.filters.datePreset).toBe("lastMonth");
    expect(result.current.range.end).toBeLessThan(result.current.today);
  });

  it("leaves filters alone when the mode is re-selected", () => {
    const { result } = renderHook(() => useDashboardFilters());

    act(() => {
      result.current.setFilters({
        datePreset: "thisMonth",
        categories: ["Groceries"],
      });
    });
    act(() => result.current.setMode("expenses"));

    expect(result.current.filters.categories).toEqual(["Groceries"]);
  });

  it("clearFilters resets the active tab and shared fields", () => {
    const { result } = renderHook(() => useDashboardFilters());

    act(() => {
      result.current.setFilters({
        datePreset: "last7Days",
        categories: ["Groceries"],
        forValues: ["Work"],
      });
    });
    expect(result.current.hasActiveFilters).toBe(true);

    act(() => result.current.clearFilters());

    expect(result.current.hasActiveFilters).toBe(false);
    expect(result.current.filters.categories).toEqual([]);
    expect(result.current.filters.forValues).toBeUndefined();
    expect(result.current.filters.datePreset).toBe("thisMonth");
    expect(result.current.range.start).toBeLessThanOrEqual(result.current.today);
    expect(result.current.range.end).toBeGreaterThan(result.current.today);
  });

  it("treats a non-default date preset as an active filter", () => {
    const { result } = renderHook(() => useDashboardFilters());

    act(() => {
      result.current.setFilters({ datePreset: "last7Days", categories: [] });
    });

    expect(result.current.hasActiveFilters).toBe(true);
  });
});

describe("local calendar periods", () => {
  afterEach(() => { jest.useRealTimers(); });

  it("navigates from the actual last Jalali month across Nowruz and back", () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 2, 25, 9));
    const { result } = renderHook(() => useDashboardFilters("jalali"));
    expect(result.current.range.start).toBe(new Date(2026, 2, 21).getTime());
    act(() => result.current.setFilters({ datePreset: "lastMonth", categories: [] }));
    expect(result.current.range.start).toBe(new Date(2026, 1, 20).getTime());
    expect(result.current.range.end).toBe(new Date(2026, 2, 21).getTime() - 1);
    act(() => result.current.changeMonth(-1));
    expect(result.current.range.end).toBe(new Date(2026, 1, 20).getTime() - 1);
    act(() => result.current.changeMonth(1));
    act(() => result.current.changeMonth(1));
    expect(result.current.filters.datePreset).toBe("thisMonth");
    expect(result.current.range.start).toBe(new Date(2026, 2, 21).getTime());
  });

  it("rolls relative filters forward at midnight, including the last millisecond of today", () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 2, 9, 23, 59, 59));
    const { result } = renderHook(() => useDashboardFilters());
    act(() => result.current.setFilters({ datePreset: "last7Days", categories: [] }));
    expect(result.current.range.start).toBe(new Date(2026, 2, 3).getTime());
    expect(result.current.range.end).toBe(new Date(2026, 2, 10).getTime() - 1);
    act(() => jest.advanceTimersByTime(1100));
    expect(result.current.range.start).toBe(new Date(2026, 2, 4).getTime());
    act(() => result.current.setFilters({ datePreset: "last30Days", categories: [] }));
    expect(result.current.range.start).toBe(new Date(2026, 1, 9).getTime());
  });
});
