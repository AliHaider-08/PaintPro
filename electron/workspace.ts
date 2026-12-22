import type { Prisma } from "../generated/prisma";
import type { Row } from "./service";

// Group each source independently. Joining invoice lines to payments would
// multiply amounts on invoices with multiple collections or returns.
export async function partyTotals(
  db: Prisma.TransactionClient,
  customer: boolean,
) {
  type Total = { party: number; amount: bigint };
  const rows = customer
    ? await db.$queryRaw<Total[]>`
    SELECT party, SUM(amount) amount FROM (
      SELECT customerId party, total amount FROM sales
      UNION ALL SELECT s.customerId, -p.amount FROM sale_payments p JOIN sales s ON s.id=p.saleId
      UNION ALL SELECT customerId, -amount FROM sale_payments WHERE saleId IS NULL
      UNION ALL SELECT s.customerId, r.refund-r.total FROM returns r JOIN sales s ON s.id=r.saleId
    ) WHERE party IS NOT NULL GROUP BY party`
    : await db.$queryRaw<Total[]>`
    SELECT party, SUM(amount) amount FROM (
      SELECT supplierId party, total amount FROM purchases WHERE status='RECEIVED'
      UNION ALL SELECT s.supplierId, -p.amount FROM purchase_payments p JOIN purchases s ON s.id=p.purchaseId WHERE s.status='RECEIVED'
      UNION ALL SELECT supplierId, -amount FROM purchase_payments WHERE purchaseId IS NULL
      UNION ALL SELECT s.supplierId, r.refund-r.total FROM returns r JOIN purchases s ON s.id=r.purchaseId WHERE s.status='RECEIVED'
    ) GROUP BY party`;
  return new Map(rows.map((r) => [Number(r.party), Number(r.amount)]));
}

export function invoiceDue(invoice: Row): number {
  return (
    invoice.total -
    invoice.payments.reduce((n: number, p: Row) => n + p.amount, 0) +
    invoice.returns.reduce((n: number, r: Row) => n + r.refund - r.total, 0)
  );
}

export function groupDue(invoices: Row[], customer: boolean) {
  const result = new Map<number, number>();
  for (const bill of invoices) {
    const id = customer ? bill.customerId : bill.supplierId;
    if (id == null || (!customer && bill.status !== "RECEIVED")) continue;
    result.set(id, (result.get(id) ?? 0) + bill.outstanding);
  }
  return result;
}

export async function dashboardActivity(
  db: Prisma.TransactionClient,
  midnight: Date,
  can: (p: string) => boolean,
) {
  const start = new Date(midnight);
  start.setDate(start.getDate() - 30);
  const [sales, returns, purchases, stock] = await Promise.all([
    db.sale.findMany({
      where: { createdAt: { gte: start } },
      select: { createdAt: true, total: true },
    }),
    can("returns")
      ? db.return.findMany({
          where: { type: "SALE", createdAt: { gte: start } },
          select: { createdAt: true, total: true, type: true },
        })
      : [],
    can("purchase")
      ? db.purchase.findMany({
          where: { status: "RECEIVED", receivedAt: { gte: start } },
          select: { receivedAt: true, total: true, status: true },
        })
      : [],
    can("inventory")
      ? db.stockMovement.aggregate({
          where: { createdAt: { gte: midnight } },
          _sum: { quantity: true },
        })
      : null,
  ]);
  return { sales, returns, purchases, stockDelta: stock?._sum.quantity ?? 0 };
}
