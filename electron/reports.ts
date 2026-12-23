import { productName } from "./shades";
import { soldByKg } from "./category-sizes";
import { loanLabel } from "./loan-label";
import { invoiceLineValues, stockValue } from "./return-values";
import { StoreService, Row } from "./service";
import { sum, lineTotal } from "./validation";
import { z } from "zod";
import { reportData } from "./report-data";
export const reportNames = [
  "Daily sales",
  "Monthly sales",
  "Retail sales",
  "Wholesale sales",
  "Brand-wise sales",
  "Product-wise sales",
  "Purchase history",
  "Gross profit",
  "Net profit",
  "Colour-wise inventory",
  "Inventory valuation",
  "Low stock",
  "Stock movements",
  "Customer ledgers",
  "Supplier ledgers",
  "Expenses",
  "Cashbook",
  "Outstanding credit",
  "Mixing batch costs",
];
export async function report(service: StoreService, input: unknown) {
  service.need("reports");
  const p = z
    .object({
      name: z.enum(reportNames as [string, ...string[]]),
      privacyToken: z.string().optional(),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    })
    .parse(input);
  if (p.from > p.to) throw new Error("Start date must precede end date");
  if (
    [
      "Gross profit",
      "Net profit",
      "Inventory valuation",
      "Mixing batch costs",
    ].includes(p.name)
  )
    service.need("profit");
  if (p.name === "Gross profit" || p.name === "Net profit")
    service.requirePrivacy(p.privacyToken);
  let totals;
  const s: Row = await reportData(service,p.name,p.from,p.to),
    currency = s.settings.currency || "PKR";
  const date = (v: unknown) =>
    new Date(v as string).toLocaleDateString("en-CA");
  const within = (v: unknown) => date(v) >= p.from && date(v) <= p.to;
  const money = (v: number) => `${currency} ${(v / 100).toFixed(2)}`;
  const count = (v: number) => v / 1000;
  let rows: Row[] = [];
  const sales = s.sales.filter((i) => within(i.createdAt));
  const salesReturns = s.returns.filter(
    (i) => i.type === "SALE" && within(i.createdAt),
  );
  const expenses = s.expenses.filter((i) => within(i.createdAt));
  const purchaseReturnVariance = s.returns
    .filter((i) => i.type === "PURCHASE" && within(i.createdAt))
    .reduce((v, i) => v + i.total - i.cogs, 0);
  const revenue = sum(sales, "total") - sum(salesReturns, "total"),
    cogs =
      sum(sales, "cogs") - sum(salesReturns, "cogs") - purchaseReturnVariance;
  if (
    [
      "Daily sales",
      "Monthly sales",
      "Retail sales",
      "Wholesale sales",
      "Brand-wise sales",
      "Product-wise sales",
    ].includes(p.name)
  ) {
    const groups = new Map<
      string,
      { gross: number; returns: number; quantity: number }
    >();
    const brands = new Map<number,string>(s.variants.map(v=>[v.id,v.product.brand?.name]));
    const saleById = new Map<number,Row>(s.sales.map(i=>[i.id,i]));
    function productGroup(item?: Row) {
      const pack = item?.variant;
      const label = item?.description || "Unknown";
      // Loose goods show the weighed amount on each receipt. Group sales and
      // returns by the original product label, regardless of weight.
      return pack && soldByKg(pack.product.category?.name, pack.packageSize, pack.unit.symbol)
        ? label.replace(/ · (?:≈ )?\d+(?:\.\d+)? kg$/, " · kg")
        : label;
    }
    const group = (sale: Row, item?: Row) =>
      p.name === "Monthly sales"
        ? date(sale.createdAt).slice(0, 7)
        : p.name === "Brand-wise sales"
          ? brands.get(item?.variantId) || "Unbranded"
          : p.name === "Product-wise sales"
            ? productGroup(item)
            : date(sale.createdAt);
    const add = (
      key: string,
      gross: number,
      returned: number,
      quantity: number,
    ) => {
      const row = groups.get(key) || { gross: 0, returns: 0, quantity: 0 };
      row.gross += gross;
      row.returns += returned;
      row.quantity += quantity;
      groups.set(key, row);
    };
    const mode =
      p.name === "Retail sales"
        ? "Retail"
        : p.name === "Wholesale sales"
          ? "Wholesale"
          : null;
    for (const sale of sales.filter((i) => !mode || i.mode === mode))
      if (p.name.includes("-wise")) {
        const values = invoiceLineValues(sale.items, sale.total, sale.subtotal);
        sale.items.forEach((i) => {
          const net = values.get(i.id)!;
          add(group(sale, i), net, 0, i.quantity);
        });
      } else add(group(sale), sale.total, 0, sum(sale.items, "quantity"));
    for (const r of salesReturns) {
      const sale = saleById.get(r.saleId);
      if (!sale || (mode && sale.mode !== mode)) continue;
      for (const ri of r.items) {
        const item = sale.items.find((i) => i.id === ri.saleItemId);
        const key = p.name.includes("-wise")
          ? group(sale, item)
          : p.name === "Monthly sales"
            ? date(r.createdAt).slice(0, 7)
            : date(r.createdAt);
        add(key, 0, ri.total, -ri.quantity);
      }
    }
    rows = [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([Group, r]) => ({
        Group,
        Quantity: count(r.quantity),
        Sales: money(r.gross),
        Returns: money(r.returns),
        "Net sales": money(r.gross - r.returns),
      }));
  }
  switch (p.name) {
    case "Purchase history":
      rows = s.purchases
        .filter((i) => i.status === "RECEIVED" && within(i.receivedAt))
        .map((i) => ({
          Invoice: i.number,
          Date: date(i.receivedAt),
          Supplier: i.supplier.name,
          Total: money(i.total),
          Outstanding: money(i.outstanding),
        }));
      break;
    case "Gross profit":
    case "Net profit": {
      const damage = s.movements
        .filter((i) => i.type === "DAMAGE" && within(i.createdAt))
        .reduce(
          (v, i) => v + (i.totalCost ?? lineTotal(i.cost, -i.quantity)),
          0,
        );
      const grossProfit = revenue - cogs;
      const netProfit = grossProfit - sum(expenses, "amount") - damage;
      if (p.name === "Net profit") {
        totals = {
          sales: sum(sales, "total"),
          returns: sum(salesReturns, "total"),
          revenue,
          grossProfit,
          netProfit,
          cogs,
          expenses: sum(expenses, "amount"),
          damage,
        };
      }
      rows = [
        { Metric: "Net sales", Amount: money(revenue) },
        { Metric: "Cost of goods sold", Amount: money(cogs) },
        { Metric: "Gross profit", Amount: money(grossProfit) },
      ];
      if (p.name === "Net profit")
        rows.push(
          {
            Metric: "Operating expenses",
            Amount: money(sum(expenses, "amount")),
          },
          { Metric: "Damaged stock loss", Amount: money(damage) },
          {
            Metric: "Net profit",
            Amount: money(netProfit),
          },
        );
      break;
    }
    case "Colour-wise inventory":
      rows = s.variants
        .filter((v) => v.product.colour || v.product.shadeCode)
        .map((v) => ({
          Colour: v.product.colour || "—",
          Shade: v.product.shadeCode || "—",
          Brand: v.product.brand?.name || "—",
          Product: v.product.name,
          Package: v.packageSize,
          Stock: count(v.stock?.quantity || 0),
        }))
        .sort(
          (a, b) =>
            a.Colour.localeCompare(b.Colour) || a.Shade.localeCompare(b.Shade),
        );
      break;
    case "Inventory valuation":
    case "Low stock":
      rows = s.variants
        .filter(
          (v) =>
            p.name === "Inventory valuation" ||
            (v.stock?.quantity || 0) <= v.minimum,
        )
        .map((v) => ({
          Product: productName(v.product),
          Package: v.packageSize,
          Unit: v.unit.symbol,
          Stock: count(v.stock?.quantity || 0),
          Minimum: count(v.minimum),
          ...(p.name === "Inventory valuation"
            ? {
                "Unit cost": money(v.cost),
                Value: money(stockValue(v as any)),
              }
            : {}),
        }));
      break;
    case "Stock movements":
      rows = s.movements
        .filter((i) => within(i.createdAt))
        .map((i) => ({
          Date: date(i.createdAt),
          Product: productName(i.variant.product),
          Quantity: count(i.quantity),
          Type: i.type,
          Reference: i.reference,
          Reason: i.reason,
        }));
      break;
    case "Customer ledgers":
    case "Supplier ledgers": {
      const customer = p.name === "Customer ledgers",
        parties = customer ? s.customers : s.suppliers,
        invoices = customer
          ? s.sales
          : s.purchases.filter((i) => i.status === "RECEIVED");
      const owners = new Map<number,number>();
      const charges = new Map<number,Row[]>();
      const credits = new Map<number,Row[]>();
      for (const bill of invoices) {
        const owner = customer ? bill.customerId : bill.supplierId;
        if (owner == null) continue;
        owners.set(bill.id,owner);
        if (!charges.has(owner)) charges.set(owner,[]);
        charges.get(owner)!.push(bill);
      }
      for (const entry of s.returns) {
        const owner = owners.get(customer ? entry.saleId : entry.purchaseId);
        if (owner == null) continue;
        if (!credits.has(owner)) credits.set(owner,[]);
        credits.get(owner)!.push(entry);
      }
      for (const party of parties) {
        const events: Row[] = (charges.get(party.id) ?? [])
          .map((i) => ({
            at: customer ? i.createdAt : i.receivedAt,
            reference: i.number,
            debit: i.total,
            credit: 0,
          }));
        events.push(
          ...party.loans.map((i) => ({
            at: i.createdAt,
            reference: loanLabel(customer, i.amount) + " · " + i.reference,
            debit: Math.max(i.amount, 0),
            credit: Math.max(-i.amount, 0),
          })),
          ...party.payments.map((i) => ({
            at: i.createdAt,
            reference: i.reference,
            debit: 0,
            credit: i.amount,
          })),
        );
        events.push(
          ...(credits.get(party.id) ?? [])
            .map((i) => ({
              at: i.createdAt,
              reference: i.number,
              debit: i.refund,
              credit: i.total,
            })),
        );
        events.sort(
          (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime(),
        );
        let balance =
          party.openingBalance +
          events
            .filter((e) => date(e.at) < p.from)
            .reduce((s, e) => s + e.debit - e.credit, 0);
        rows.push({
          Date: p.from,
          Party: party.name,
          Reference: "Brought forward",
          Debit: money(0),
          Credit: money(0),
          Balance: money(balance),
        });
        for (const event of events.filter((e) => within(e.at))) {
          balance += event.debit - event.credit;
          rows.push({
            Date: date(event.at),
            Party: party.name,
            Reference: event.reference,
            Debit: money(event.debit),
            Credit: money(event.credit),
            Balance: money(balance),
          });
        }
      }
      break;
    }
    case "Expenses":
      rows = expenses.map((i) => ({
        Date: date(i.createdAt),
        Category: i.category,
        Description: i.description,
        Amount: money(i.amount),
      }));
      break;
    case "Cashbook":
      rows = s.accounts.flatMap((a: Row) => {
        let balance =
          a.openingBalance +
          sum(
            (a.transactions || []).filter((t) => date(t.createdAt) < p.from),
            "amount",
          );
        return [
          {
            Date: p.from,
            Account: a.name,
            Reference: "Brought forward",
            Type: "OPENING",
            Amount: money(0),
            Balance: money(balance),
          },
          ...(a.transactions || [])
            .filter((t) => within(t.createdAt))
            .sort((a, b) => a.id - b.id)
            .map((t) => {
              balance += t.amount;
              return {
                Date: date(t.createdAt),
                Account: a.name,
                Reference: t.reference,
                Type: t.type,
                Amount: money(t.amount),
                Balance: money(balance),
              };
            }),
        ];
      });
      break;
    case "Outstanding credit":
      rows = [
        ...s.customers.map((i) => ({
          Type: "Customer",
          Name: i.name,
          Balance: money(i.balance),
        })),
        ...s.suppliers.map((i) => ({
          Type: "Supplier",
          Name: i.name,
          Balance: money(i.balance),
        })),
      ];
      break;
    case "Mixing batch costs":
      rows = s.batches
        .filter((i) => within(i.createdAt))
        .map((i) => ({
          Reference: i.reference,
          Date: date(i.createdAt),
          Formula: i.recipe.name,
          Operator: i.operator,
          Output: count(i.quantity),
          Remaining: count(i.outputVariant.stock?.quantity || 0),
          Cost: money(i.cost),
        }));
      break;
  }
  return { name: p.name, from: p.from, to: p.to, rows, totals };
}
