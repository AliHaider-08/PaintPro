// Run with a recent Node.js version supporting node:sqlite. Do not print personal data.
import { DatabaseSync } from "node:sqlite";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
const file = process.argv[2];
if (!file) throw new Error("Provide the path to a PaintPro database.");
const db = new DatabaseSync(resolve(file), { readOnly: true });
const rows = (sql) => db.prepare(sql).all();
let checks = 0,
  failures = 0;
function check(label, sql) {
  const problems = rows(sql);
  checks++;
  if (problems.length) {
    failures++;
    console.error(label, problems.length, "issue(s)", problems.slice(0, 10));
  }
}
try {
  db.exec("PRAGMA query_only=ON; BEGIN");
  check(
    "integrity",
    "SELECT * FROM pragma_integrity_check WHERE integrity_check!='ok'",
  );
  check("references", "PRAGMA foreign_key_check");
  const expected = readdirSync(
    new URL("../prisma/migrations/", import.meta.url),
    { withFileTypes: true },
  )
    .filter((f) => f.isDirectory())
    .map((f) => f.name)
    .sort();
  const applied = rows("SELECT name FROM _app_migrations ORDER BY name").map(
    (r) => r.name,
  );
  if (JSON.stringify(expected) !== JSON.stringify(applied))
    throw new Error("Migration history differs from this build");
  check(
    "active administrator",
    "SELECT 1 AS missing WHERE NOT EXISTS (SELECT 1 FROM users u JOIN roles r ON u.roleId=r.id WHERE u.active=1 AND r.name='Admin')",
  );
  for (const table of ["brands", "categories", "users"]) {
    const col = table === "users" ? "username" : "name";
    check(
      table,
      "SELECT min(id) id FROM " +
        table +
        " GROUP BY lower(trim(" +
        col +
        ")) HAVING count(*)>1",
    );
  }
  check(
    "duplicate packages",
    "SELECT min(id) id FROM product_variants GROUP BY productId,lower(trim(packageSize)) HAVING count(*)>1",
  );
  check(
    "pack settings",
    "SELECT id FROM product_variants WHERE capacity<=0 OR cost<0 OR retail<0 OR wholesale<0 OR minimum<0",
  );
  check(
    "stock movement totals",
    "WITH ledger AS (SELECT variantId,sum(quantity) qty FROM stock_movements GROUP BY variantId) SELECT v.id FROM product_variants v LEFT JOIN ledger l ON v.id=l.variantId LEFT JOIN stock_balances b ON v.id=b.variantId WHERE coalesce(b.quantity,0)<>coalesce(l.qty,0) OR (b.quantity=0 AND b.remainder<>0)",
  );
  check(
    "negative stock",
    "SELECT variantId FROM stock_balances WHERE quantity<0 AND NOT EXISTS (SELECT 1 FROM settings WHERE key='allowNegativeStock' AND value='true')",
  );
  for (const sale of [true, false]) {
    const k = sale ? "sale" : "purchase",
      party = sale ? "customerId" : "supplierId";
    const fk = k + "Id",
      item = k + "ItemId";
    // When the buyer specifies money, the bill keeps that exact amount and
    // stock uses its nearest gram. Check the inverse only for marked kg lines.
    const roundedKg = sale ? `AND NOT (
      i.description GLOB '* · ≈ * kg' AND v.packageSize='1 kg' AND u.symbol='kg'
      AND i.price>0 AND i.total>0 AND i.quantity=(i.total*1000+i.price/2)/i.price
    )` : "";
    check(
      k + " lines",
      `SELECT i.id FROM ${k}_items i JOIN product_variants v ON v.id=i.variantId
       JOIN units u ON u.id=v.unitId
       WHERE i.quantity<=0 OR i.price<0 OR (u.symbol='pc' AND i.quantity%1000<>0)
       OR (i.total<>((i.price*i.quantity+500)/1000) ${roundedKg})`,
    );
    check(
      k + " totals",
      `WITH lines AS (SELECT ${fk} id,sum(total) gross FROM ${k}_items GROUP BY ${fk})
      SELECT i.id FROM ${k}s i LEFT JOIN lines l USING(id) WHERE gross IS NULL OR gross<>i.subtotal OR i.total<0 OR i.total<>i.subtotal-i.discount${sale ? "" : "+i.charges"}`,
    );
    check(
      k + " payment ownership",
      `SELECT p.id FROM ${k}_payments p JOIN ${k}s i ON i.id=p.${fk}
      WHERE p.${party} IS NOT i.${party} ${sale ? "" : "OR i.status<>'RECEIVED'"}`,
    );
    check(
      k + " settlement",
      `WITH paid AS (SELECT ${fk} id,sum(amount) amt FROM ${k}_payments GROUP BY ${fk}),
      credits AS (SELECT ${fk} id,sum(total) credit,sum(refund) refund FROM returns GROUP BY ${fk})
      SELECT i.id FROM ${k}s i LEFT JOIN paid p USING(id) LEFT JOIN credits c USING(id)
      WHERE coalesce(credit,0)>i.total OR coalesce(refund,0)>coalesce(amt,0)
      OR i.total-coalesce(credit,0)+coalesce(refund,0)-coalesce(amt,0)<0
      ${sale ? "OR (customerId IS NULL AND i.total<>coalesce(amt,0))" : ""}`,
    );
    check(
      k + " returns",
      `SELECT x.id FROM return_items x JOIN returns r ON r.id=x.returnId
      JOIN ${k}_items i ON i.id=x.${item} WHERE i.${fk} IS NOT r.${fk} OR x.quantity<=0 OR x.total<0`,
    );
    check(
      k + " over-return",
      `SELECT i.id FROM ${k}_items i JOIN return_items x ON i.id=x.${item} GROUP BY i.id HAVING sum(x.quantity)>i.quantity`,
    );
    check(
      k + " loans",
      `SELECT ${party} id FROM loan_entries WHERE ${party} IS NOT NULL GROUP BY ${party} HAVING sum(amount)<0`,
    );
    check(
      k + " opening balance",
      `SELECT i.id FROM ${sale ? "customers" : "suppliers"} i JOIN ${k}_payments p ON p.${party}=i.id WHERE p.${fk} IS NULL GROUP BY i.id HAVING sum(p.amount)>i.openingBalance`,
    );
  }
  check(
    "sale costs",
    "SELECT s.id FROM sales s JOIN sale_items i ON i.saleId=s.id GROUP BY s.id HAVING s.cogs<>sum(coalesce(i.totalCost,(i.cost*i.quantity+500)/1000))",
  );
  check(
    "return links",
    "SELECT id FROM return_items WHERE (saleItemId IS NULL)=(purchaseItemId IS NULL)",
  );
  check(
    "return totals",
    "SELECT r.id FROM returns r LEFT JOIN return_items i ON i.returnId=r.id GROUP BY r.id HAVING count(i.id)=0 OR sum(i.total)<>r.total OR sum(i.cost)<>r.cogs OR r.refund<0 OR r.refund>r.total OR (r.saleId IS NULL)=(r.purchaseId IS NULL) OR (r.type='SALE')<>(r.saleId IS NOT NULL)",
  );
  check(
    "cash ledger",
    `WITH expected AS (
    SELECT reference, accountId, amount FROM sale_payments
    UNION ALL SELECT reference, accountId, -amount FROM purchase_payments
    UNION ALL SELECT reference, accountId, CASE WHEN customerId IS NULL THEN amount ELSE -amount END FROM loan_entries
    UNION ALL SELECT CASE WHEN e.amount<0 THEN r.reference ELSE 'EXP-'||e.id END,e.accountId,-e.amount FROM expenses e LEFT JOIN financial_reversals r ON r.reversalId=e.id AND r.kind='expense'
    UNION ALL SELECT reference, accountId,-amount FROM cash_transactions WHERE type NOT IN ('TRANSFER','CUSTOMER_REFUND','SUPPLIER_REFUND'))
    SELECT accountId, count(*) entries FROM expected GROUP BY reference, accountId HAVING sum(amount)<>0`,
  );
  check(
    "refunds",
    `WITH refunds AS (SELECT number ref, CASE WHEN type='SALE' THEN -refund ELSE refund END amt FROM returns
    UNION ALL SELECT reference,-amount FROM cash_transactions WHERE type IN ('CUSTOMER_REFUND','SUPPLIER_REFUND'))
    SELECT count(*) entries FROM refunds GROUP BY ref HAVING sum(amt)<>0`,
  );
  check(
    "transfers",
    "SELECT min(id) id FROM cash_transactions WHERE type='TRANSFER' GROUP BY reference HAVING sum(amount)<>0 OR count(*)<>2 OR count(distinct accountId)<>2",
  );
  check(
    "daily closings",
    "SELECT id FROM daily_closings WHERE variance<>counted-expected",
  );
  console.log({ migrations: applied.length, checks, failures });
  if (failures) process.exitCode = 1;
} finally {
  db.close();
}
