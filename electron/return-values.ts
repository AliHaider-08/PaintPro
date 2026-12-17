// All amounts are minor currency units. Quantities are thousandths of a pack.
type Line = { id: number; total: number; quantity: number };
function prorate(amount: number, part: number, whole: number) {
  if (!whole) return 0;
  return Number(
    (BigInt(amount) * BigInt(part) + BigInt(Math.floor(whole / 2))) /
      BigInt(whole),
  );
}
// Round cumulative totals so splitting a return never creates extra credit.
export function saleLineValues(items: Line[], total: number, subtotal: number) {
  let gross = 0,
    allocated = 0;
  const values = new Map<number, number>();
  for (const i of [...items].sort((a, b) => a.id - b.id)) {
    gross += i.total;
    const next = prorate(total, gross, subtotal);
    values.set(i.id, next - allocated);
    allocated = next;
  }
  return values;
}
export function returnValues(
  invoice: Record<string, any>,
  requested: Map<number, number>,
) {
  const values = saleLineValues(invoice.items, invoice.total, invoice.subtotal);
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
