import {
  holdingsTotal,
  revisedTotal,
  assetKey,
  parseAmount,
  portfolio,
  quantityText,
  treemap,
  valuationError,
  type Valuation,
} from "@/features/investments/model";

function entry(category: string, value: number, recordedAt: number): Valuation {
  return { category, value, currency: "USD", recordedAt, holdings: [] };
}

test("replays manual valuations, preserving history without double counting", () => {
  const items: Valuation[] = [
    entry(" gold ", 12.25, 3),
    entry("Gold", 15.2, 1),
    { ...entry("Crypto", 35.8, 2), holdings: [{ name: "BTC", quantity: 0.2, value: 30 }] },
    { ...entry("Gold", 90000, 2), currency: "IRR" },
  ];
  const view = portfolio(items, "USD");
  expect(view.history.map((h) => h.total)).toEqual([15.2, 51, 48.05]);
  expect(view.categories.map((c) => c.value)).toEqual([35.8, 12.25]);
  expect(portfolio(items, "IRR").total).toBe(90000);
  items.push(entry("GOLD", 0, 4), entry("Crypto", 0, 5));
  expect(portfolio(items, "USD")).toMatchObject({ categories: [], total: 0 });
  items.push(entry("Crypto", 99, 6));
  expect(portfolio(items, "USD").history.map((h) => h.total)).toEqual([15.2, 51, 48.05, 35.8, 0, 99]);
});

test("accepts partial and quantity-only breakdowns and rejects inconsistent amounts", () => {
  const holdings = [
    { name: "BTC", quantity: 1e-8 },
    { name: "ETH", value: 0.1 },
    { name: "Other", value: 0.2 },
  ];
  expect(holdingsTotal(holdings)).toBe(0.3);
  const valuation = { ...entry("Crypto", 0.5, 1), holdings };
  expect(valuationError(valuation)).toBeNull();
  expect(valuationError({ ...valuation, value: 0.2 })).toMatch(/exceed/);
  expect(valuationError({ ...valuation, holdings: [{ name: "BTC", quantity: -1 }] })).toMatch(
    /quantity/,
  );
  for (const bad of [NaN, Infinity, -3, 0.001]) {
    expect(valuationError(entry("Gold", bad, 1))).toBeTruthy();
  }
});

test("reads Persian and Arabic digits, rejects malformed groups and preserves tiny units", () => {
  expect(parseAmount("۱۲٬۳۴۵٫۶۷")).toBe(12345.67);
  expect(parseAmount("٠.٠٢")).toBe(0.02);
  expect(parseAmount("1,23")).toBeNaN();
  expect(parseAmount("")).toBeNaN();
  expect(quantityText(1.23e-8)).toBe("0.0000000123");
  expect(parseAmount(quantityText(1e-8))).toBe(1e-8);
});

test("map areas follow value when labels fit", () => {
  const items = [50, 30, 20].map((v, i) => entry(String(i), v, 1));
  const { cells } = treemap(items, 400, 600);
  for (const cell of cells)
    expect((cell.width * cell.height) / 240000).toBeCloseTo(cell.item.value / 100);
});
test("tiny positions retain readable cells across screen sizes", () => {
  for (const width of [280, 358, 416])
    for (let n = 1; n <= 30; n++) {
      const items = Array.from({ length: n }, (_, i) => entry(String(i), i ? 1 : 99999, 1));
      const { cells, height } = treemap(items, width, 480);
      expect(cells.map((c) => c.item)).toEqual(items);
      expect(cells.every((c) => c.width >= 108 && c.height >= 94)).toBe(true);
      expect(cells.reduce((sum, c) => sum + c.width * c.height, 0)).toBeCloseTo(width * height);
    }
});

test("renaming a legacy position retains its history and frees its old name", () => {
  const gold = entry("Gold", 100, 1);
  const metals = { ...entry("Metals", 125, 2), assetKey: assetKey(gold) };
  const next = { ...entry("Gold", 20, 3), assetKey: "new-gold" };
  const view = portfolio([gold, metals, next], "USD");
  expect(view.history.map((h) => h.total)).toEqual([100, 125, 145]);
  expect(view.categories).toEqual([metals, next]);
});

test("repricing preserves the unspecified balance and pricing a quantity consumes it first", () => {
  const current = {
    ...entry("Crypto", 100, 1),
    holdings: [
      { name: "BTC", value: 70 },
      { name: "ETH", quantity: 1 },
    ],
  };
  expect(revisedTotal(current, 0, 85)).toBe(115);
  expect(revisedTotal(current, 0, 50)).toBe(80);
  expect(revisedTotal(current, 1, 25)).toBe(100);
  expect(revisedTotal(current, 1, 40)).toBe(110);
});
