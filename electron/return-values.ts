// All amounts are minor currency units. Quantities are thousandths of a pack.
type Line = { id: number; total: number; quantity: number };
export function prorate(amount: number, part: number, whole: number) {
  if (!whole) return 0;
  return Number(
    (BigInt(amount) * BigInt(part) + BigInt(Math.floor(whole / 2))) /
      BigInt(whole),
  );
}
// Round cumulative totals so splitting a return never creates extra credit.
export function invoiceLineValues(
  items: Line[],
  total: number,
  subtotal: number,
) {
  let gross = 0,
    allocated = 0;
  const values = new Map<number, number>();
  for (const i of [...items].sort((a, b) => a.id - b.id)) {
    gross += i.total;
    const next = subtotal
      ? prorate(total, gross, subtotal)
      : prorate(total, values.size + 1, items.length);
    values.set(i.id, next - allocated);
    allocated = next;
  }
  return values;
}
export function returnValues(
  invoice: Record<string, any>,
  requested: Map<number, number>,
) {
  const values = invoiceLineValues(
    invoice.items,
    invoice.total,
    invoice.subtotal,
  );
  let left = invoice.total - invoice.returns.reduce((n, r) => n + r.total, 0);
  const credits = new Map<number, number>();
  let full = true,
    last = 0;
  for (const i of invoice.items) {
    const prior = i.returnItems.reduce((n, r) => n + r.quantity, 0);
    const count = requested.get(i.id) || 0;
    if (prior + count !== i.quantity) full = false;
    if (!count) continue;
    last = i.id;
    const credited = i.returnItems.reduce((n, r) => n + r.total, 0);
    const target = prorate(values.get(i.id)!, prior + count, i.quantity);
    const credit = Math.max(0, Math.min(left, target - credited));
    credits.set(i.id, credit);
    left -= credit;
  }
  // Older invoices can have a different discount allocation.
  if (full && last && left > 0) credits.set(last, credits.get(last)! + left);
  return credits;
}

export function isWholesalePrice(price: number | null | undefined, retail: number): price is number {
  return price != null && price > 0 && price < retail;
}

// Older packs may have a copy of the retail price in the wholesale field.
export function catalogPrice(
  variant: { retail: number; wholesale: number },
  mode: "Retail" | "Wholesale" | "Estimate",
  customerPrice?: number,
) {
  if (mode === "Retail") return variant.retail;
  if (mode === "Estimate") return customerPrice ?? variant.retail;
  if (isWholesalePrice(customerPrice, variant.retail)) return customerPrice;
  return isWholesalePrice(variant.wholesale, variant.retail) ? variant.wholesale : null;
}

// A money-first sale keeps the agreed amount and issues whole grams from stock.
// Both operands are integer minor currency units within the database range.
export function gramsForAmount(amount: number, pricePerKg: number) {
  if (![amount, pricePerKg].every(n => Number.isInteger(n) && n > 0 && n <= 2147483647))
    return 0;
  const grams = Math.floor((amount * 1000 + Math.floor(pricePerKg / 2)) / pricePerKg);
  return grams <= 2147483647 ? grams : 0;
}

export function kgLabel(grams: number, price: number, enteredAmount?: number) {
  const rounded = enteredAmount !== undefined && grams * price !== enteredAmount * 1000;
  return (rounded ? "≈ " : "") + grams / 1000 + " kg";
}

// Keep quantities in thousandths and amounts in paisa through rounding.
export function lineAmount(price: number, quantity: number) {
  const numerator = BigInt(price) * BigInt(quantity) + 500n;
  return Number((numerator - (numerator < 0 ? 999n : 0n)) / 1000n);
}
export function previewAmount(price: number, units: number) {
  return Number.isFinite(price) && Number.isFinite(units)
    ? lineAmount(Math.round(price), Math.round(units * 1000))
    : 0;
}
export type StockCost = {
  cost: number;
  stock?: { quantity: number; remainder?: number } | null;
};
export function stockValue(v: StockCost) {
  return lineAmount(v.cost, v.stock?.quantity || 0) + (v.stock?.remainder || 0);
}
// Include each pack's rounding balance from partial sales and weighted costs.
export function totalStockValue(variants: readonly StockCost[]) {
  return variants.reduce((total, variant) => total + stockValue(variant), 0);
}
export function issueCost(v: StockCost, units: number) {
  const onHand = v.stock?.quantity || 0;
  return onHand > 0 && units <= onHand
    ? prorate(stockValue(v), units, onHand)
    : lineAmount(v.cost, units) + (v.stock?.remainder || 0);
}
