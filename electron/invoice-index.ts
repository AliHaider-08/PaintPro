import type { Prisma } from "../generated/prisma";
import type { Row } from "./service";

// The searchable list needs descriptions and remaining quantities, not
// payment histories, cost data or full customer records.
export const pageSize = 12;
export async function salesPage(
  db: Prisma.TransactionClient,
  requested: number,
) {
  // Keep totals independent of paging. Archived sales remain in financial
  // reports but are excluded from the active sales list.
  const [summary] = await db.$queryRaw<Row[]>`
    SELECT COUNT(*) AS count, COALESCE(SUM(total),0) AS gross,
      (SELECT COALESCE(SUM(r.total),0) FROM returns r JOIN sales i ON r.saleId=i.id WHERE i.deletedAt IS NULL) AS credits,
      (SELECT COALESCE(SUM(r.refund),0) FROM returns r JOIN sales i ON r.saleId=i.id WHERE i.deletedAt IS NULL) AS refunds,
      (SELECT COALESCE(SUM(p.amount),0) FROM sale_payments p JOIN sales i ON p.saleId=i.id WHERE i.deletedAt IS NULL) AS paid
    FROM sales WHERE deletedAt IS NULL`;
  const count = Number(summary.count);
  const total = Number(summary.gross) - Number(summary.credits);
  const due = total - Number(summary.paid) + Number(summary.refunds);
  const page = Math.min(
    requested,
    Math.max(0, Math.ceil(count / pageSize) - 1),
  );
  const sales = await invoiceIndex(db, true, page);
  return { sales, salesPage: { count, total, due, page, pageSize } };
}

export async function invoiceIndex(
  db: Prisma.TransactionClient,
  sale: boolean,
  page?: number,
) {
  const rows = sale
    ? await db.$queryRaw<Row[]>`
    SELECT s.id,s.number,s.createdAt,s.deletedAt,s.mode,s.userId,s.total,c.name,
      (SELECT SUM(amount) FROM sale_payments WHERE saleId=s.id) paid,
      (SELECT json_group_array(json_object('total',total,'refund',refund))
       FROM returns WHERE saleId=s.id) credits,
      (SELECT json_group_array(json_object('description',i.description,'quantity',i.quantity,
        'returned', (SELECT SUM(quantity) FROM return_items WHERE saleItemId=i.id)))
       FROM sale_items i WHERE i.saleId=s.id) lines
    FROM sales s LEFT JOIN customers c ON c.id=s.customerId
    WHERE (${page == null ? 1 : 0}=1 OR s.deletedAt IS NULL)
    ORDER BY s.id DESC LIMIT ${page == null ? -1 : pageSize} OFFSET ${(page ?? 0) * pageSize}`
    : await db.$queryRaw<Row[]>`
    SELECT p.id,p.number,p.createdAt,p.receivedAt,p.status,p.total,s.name,
      (SELECT SUM(amount) FROM purchase_payments WHERE purchaseId=p.id) paid,
      (SELECT json_group_array(json_object('total',total,'refund',refund))
       FROM returns WHERE purchaseId=p.id) credits,
      (SELECT json_group_array(json_object('description',description))
       FROM purchase_items WHERE purchaseId=p.id) lines
    FROM purchases p JOIN suppliers s ON s.id=p.supplierId ORDER BY p.id DESC`;
  return rows.map(
    ({ id, userId, name, total, paid, credits, lines, ...fields }) => {
      const returns: Row[] = JSON.parse(credits);
      const items: Row[] = JSON.parse(lines);
      const outstanding = returns.reduce(
        (due, r) => due - r.total + r.refund,
        Number(total) - Number(paid),
      );
      return {
        ...fields,
        id: Number(id),
        total: Number(total),
        outstanding,
        returns,
        items,
        ...(sale
          ? { userId: Number(userId), customer: name ? { name } : null }
          : { supplier: { name } }),
      };
    },
  );
}
