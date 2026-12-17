// Each update replaces one category's valuation. Its holdings are a breakdown
// of that value, never additional assets to add to the portfolio.
export type Currency = "USD" | "EUR" | "GBP" | "IRR";
export type Holding = {
  name: string;
  quantity?: number;
  unit?: string;
  value?: number;
};
export type Valuation = {
  category: string;
  icon?: string;
  assetKey?: string;
  currency: Currency;
  value: number;
  recordedAt: number;
  holdings: Holding[];
};

export const categoryKey = (name: string) =>
  name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

// Older valuations used the normalized name as their identity.
export const assetKey = (entry: Valuation) => entry.assetKey ?? categoryKey(entry.category);

export function revisedTotal(current: Valuation, index: number, next?: number) {
  const old = current.holdings[index]?.value;
  const updated = toCents(current.value) - toCents(old ?? 0) + toCents(next ?? 0);
  // Pricing a previously unvalued item first consumes the unspecified balance.
  if (old === undefined)
    return Math.max(
      current.value,
      (toCents(holdingsTotal(current.holdings)) + toCents(next ?? 0)) / 100,
    );
  return updated / 100;
}

export function parseAmount(input: string) {
  const clean = input
    .trim()
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/٬/g, ",")
    .replace(/٫/g, ".");
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)?(?:\.\d+)?$/.test(clean) || !clean) return NaN;
  return Number(clean.replace(/,/g, ""));
}

// Small crypto quantities can stringify as 1e-8. Keep the editable value decimal.
export function quantityText(value?: number) {
  if (value === undefined) return "";
  const [digits, exponent] = String(value).split("e-");
  if (!exponent) return digits;
  return "0." + "0".repeat(Number(exponent) - 1) + digits.replace(".", "");
}

export const toCents = (amount: number) => Math.round(amount * 100);
export const holdingsTotal = (items: Holding[]) =>
  items.reduce((sum, h) => sum + toCents(h.value ?? 0), 0) / 100;

function validMoney(value: number) {
  return value > 0 && Number.isSafeInteger(toCents(value)) && toCents(value) / 100 === value;
}

export function valuationError(entry: Omit<Valuation, "recordedAt">) {
  if (entry.assetKey !== undefined && (!entry.assetKey.trim() || entry.assetKey.length > 1024))
    return "Invalid asset identifier.";
  if (entry.icon !== undefined && !/^[a-z-]{1,32}$/.test(entry.icon)) return "Invalid icon.";
  if (!entry.category.trim() || entry.category.length > 48)
    return "Enter a category up to 48 characters.";
  if (entry.value === 0 && !entry.holdings.length) return null; // Explicit removal
  if (!validMoney(entry.value)) return "Enter a positive total with up to two decimal places.";
  if (entry.holdings.length > 100) return "Use at most 100 holdings per category.";
  for (const item of entry.holdings) {
    if (!item.name.trim() || item.name.length > 48) return "Name each holding.";
    if (item.value === undefined && item.quantity === undefined)
      return "Enter a quantity or value for each holding.";
    if (item.value !== undefined && !validMoney(item.value))
      return "Holding values must be positive with up to two decimal places.";
    if (
      item.quantity !== undefined &&
      (!Number.isFinite(item.quantity) || item.quantity <= 0 || item.quantity > Number.MAX_SAFE_INTEGER)
    )
      return "Enter a valid positive quantity.";
    if (item.unit && (item.unit.length > 16 || item.quantity === undefined))
      return "Enter a quantity for the unit.";
  }
  if (holdingsTotal(entry.holdings) > entry.value)
    return "Holdings exceed the category total. Update the total or use their sum.";
  return null;
}

export function portfolio(entries: Valuation[], currency: Currency) {
  const sorted = entries
    .filter((e) => e.currency === currency)
    .sort((a, b) => a.recordedAt - b.recordedAt);
  const current = new Map<string, Valuation>();
  let cents = 0;
  const history = sorted.map((entry) => {
    const key = assetKey(entry);
    cents += toCents(entry.value) - toCents(current.get(key)?.value ?? 0);
    if (entry.value === 0) current.delete(key);
    else current.set(key, entry);
    return { entry, total: cents / 100 };
  });
  const total = cents / 100;
  const categories = [...current.values()].sort((a, b) => b.value - a.value);
  return { total, categories, history };
}

export type Portfolio = ReturnType<typeof portfolio>;

// Each split follows the combined value of its children. Clamp only when
// a child would lose the space needed for its remaining labels.
export function treemap(items: Valuation[], width: number, availableHeight: number) {
  const minWidth = Math.min(108, width);
  const minHeight = 94;
  const height = Math.max(
    availableHeight,
    Math.ceil(items.length / Math.floor(width / minWidth)) * minHeight,
  );
  const cells: { item: Valuation; x: number; y: number; width: number; height: number }[] = [];
  function split(group: Valuation[], x: number, y: number, w: number, h: number) {
    if (group.length === 1) {
      cells.push({ item: group[0], x, y, width: w, height: h });
      return;
    }
    const total = group.reduce((sum, item) => sum + item.value, 0);
    let best: { score: number; index: number; horizontal: boolean; size: number } | undefined;
    for (const horizontal of [w >= h, w < h]) {
      const length = horizontal ? w : h;
      const unit = horizontal ? minWidth : minHeight;
      const across = Math.floor(horizontal ? h / minHeight : w / minWidth);
      let value = 0;
      for (let i = 1; i < group.length; i++) {
        value += group[i - 1].value;
        const low = Math.ceil(i / across) * unit;
        const high = length - Math.ceil((group.length - i) / across) * unit;
        if (low > high) continue;
        const ideal = (length * value) / total;
        const size = Math.max(low, Math.min(high, ideal));
        // When the smaller positions hit their minimum, prefer a single
        // strip that can still distribute spare space by individual value.
        const strip = i === 1 && ideal > high && group.length - i > 1 && across >= group.length - i;
        const score =
          (i > 1 && group[0].value > total * 0.5 ? 0.25 : 0) +
          Math.abs(size - ideal) / length +
          0.12 * Math.abs(0.5 - value / total) +
          (horizontal === w >= h ? 0 : 0.04) -
          (strip ? 0.06 : 0);
        if (!best || score < best.score) best = { score, index: i, horizontal, size };
      }
    }
    if (!best) throw new Error("Insufficient map space");
    const { index, horizontal, size } = best;
    split(group.slice(0, index), x, y, horizontal ? size : w, horizontal ? h : size);
    split(
      group.slice(index),
      horizontal ? x + size : x,
      horizontal ? y : y + size,
      horizontal ? w - size : w,
      horizontal ? h : h - size,
    );
  }
  if (items.length) split(items, 0, 0, width, height);
  return { height, cells };
}
