import type { Row, StoreService } from "./service";
import { invoiceDue, partyTotals } from "./workspace";

// Read one report from one database revision. Calendar dates are local, and
// the exclusive upper bound includes the whole final day across DST changes.
export function reportData(
  service: StoreService,
  name: string,
  from: string,
  to: string,
) {
  const start = new Date(from + "T00:00:00");
  const end = new Date(to + "T00:00:00");
  end.setDate(end.getDate() + 1);
  const range = { gte: start, lt: end };
  return service.transaction(async (db) => {
    const currency = await db.setting.findUnique({
      where: { key: "currency" },
    });
    const data: Row = {
      settings: { currency: currency?.value },
      sales: [],
      purchases: [],
      expenses: [],
      returns: [],
      movements: [],
      variants: [],
      batches: [],
    };
    const orderBy = { id: "desc" as const };
    switch (name) {
      case "Daily sales":
      case "Monthly sales":
      case "Retail sales":
      case "Wholesale sales":
      case "Brand-wise sales":
      case "Product-wise sales": {
        const detailed = name.includes("-wise");
        if (service.can("returns"))
          data.returns = await db.return.findMany({
            where: { type: "SALE", createdAt: range },
            include: { items: true },
            orderBy,
          });
        // Returns need the original mode and item even outside the requested dates.
        const originalIds = [
          ...new Set<number>(data.returns.map((r: Row) => r.saleId)),
        ];
        const select = {
          id: true,
          createdAt: true,
          total: true,
          mode: true,
          subtotal: true,
          items: {
            select: {
              quantity: true,
              id: detailed,
              total: detailed,
              description: detailed,
              variantId: detailed,
              variant: name === "Product-wise sales" && {
                select: {
                  packageSize: true, unit: { select: { symbol: true } },
                  product: { select: { category: { select: { name: true } } } },
                },
              },
            },
          },
        };
        data.sales = await db.sale.findMany({
          where: { createdAt: range },
          select,
          orderBy,
        });
        if (originalIds.length) {
          const originals = await db.sale.findMany({
            where: { id: { in: originalIds }, NOT: { createdAt: range } },
            select,
          });
          data.sales.push(...originals);
        }
        if (name === "Brand-wise sales")
          data.variants = await db.productVariant.findMany({
            select: {
              id: true,
              product: { select: { brand: { select: { name: true } } } },
            },
          });
        break;
      }
      case "Gross profit":
      case "Net profit":
        data.sales = await db.sale.findMany({
          where: { createdAt: range },
          select: { createdAt: true, total: true, cogs: true },
        });
        if (service.can("returns"))
          data.returns = await db.return.findMany({
            where: { createdAt: range },
            select: { type: true, createdAt: true, total: true, cogs: true },
          });
        if (service.can("inventory"))
          data.movements = await db.stockMovement.findMany({
            where: { createdAt: range, type: "DAMAGE" },
          });
        if (service.can("expense"))
          data.expenses = await db.expense.findMany({
            where: { createdAt: range },
          });
        break;
      case "Expenses":
        if (service.can("expense"))
          data.expenses = await db.expense.findMany({
            where: { createdAt: range },
            orderBy,
          });
        break;
      case "Purchase history":
        if (service.can("purchase"))
          data.purchases = (
            await db.purchase.findMany({
              where: { status: "RECEIVED", receivedAt: range },
              orderBy,
              include: { supplier: true, payments: true, returns: true },
            })
          ).map((p) => ({ ...p, outstanding: invoiceDue(p) }));
        break;
      case "Stock movements":
        if (service.can("inventory"))
          data.movements = await db.stockMovement.findMany({
            where: { createdAt: range },
            orderBy,
            include: {
              variant: {
                select: {
                  product: {
                    select: { name: true, colour: true, shadeCode: true },
                  },
                },
              },
            },
          });
        break;
      case "Inventory valuation":
      case "Low stock":
      case "Colour-wise inventory":
        data.variants = await db.productVariant.findMany({
          include: {
            stock: true,
            unit: true,
            product: {
              select: {
                name: true,
                colour: true,
                shadeCode: true,
                brand: true,
              },
            },
          },
        });
        break;
      case "Mixing batch costs":
        if (service.can("mixing"))
          data.batches = await db.mixingBatch.findMany({
            where: { createdAt: range },
            include: {
              recipe: true,
              outputVariant: { include: { stock: true } },
            },
          });
        break;
      case "Cashbook":
        data.accounts = await db.cashAccount.findMany({
          include: {
            transactions: service.can("accounts")
              ? { where: { createdAt: { lt: end } } }
              : false,
          },
        });
        break;
      case "Outstanding credit": {
        for (const customer of [true, false]) {
          const key = customer ? "customers" : "suppliers";
          data[key] = [];
          if (!customer && !service.can("purchase")) continue;
          const due = await partyTotals(db, customer);
          const select = {
            id: true,
            name: true,
            openingBalance: true,
            loans: { select: { amount: true } },
          };
          const parties = customer
            ? await db.customer.findMany({ select })
            : await db.supplier.findMany({ select });
          data[key] = parties.map((p) => ({
            name: p.name,
            balance:
              p.openingBalance +
              (due.get(p.id) ?? 0) +
              p.loans.reduce((sum, l) => sum + l.amount, 0),
          }));
        }
        break;
      }
      case "Customer ledgers":
      case "Supplier ledgers": {
        // Include earlier transactions to calculate each brought-forward balance.
        const customer = name === "Customer ledgers";
        const beforeEnd = { where: { createdAt: { lt: end } } };
        const include = { payments: beforeEnd, loans: beforeEnd };
        if (customer) {
          data.customers = await db.customer.findMany({ include });
          data.sales = await db.sale.findMany({ ...beforeEnd, orderBy });
        } else {
          data.suppliers = [];
          if (!service.can("purchase")) break;
          data.suppliers = await db.supplier.findMany({ include });
          data.purchases = await db.purchase.findMany({
            where: { status: "RECEIVED", receivedAt: { lt: end } },
            orderBy,
          });
        }
        if (service.can("returns"))
          data.returns = await db.return.findMany({
            where: {
              type: customer ? "SALE" : "PURCHASE",
              createdAt: { lt: end },
            },
            orderBy,
          });
        break;
      }
      default:
        throw new Error("Unknown report");
    }
    return data;
  });
}
