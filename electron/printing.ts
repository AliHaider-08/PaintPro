import { readFileSync } from "node:fs";
import { join } from "node:path";
import { StoreService, Row } from "./service";
import { sum } from "./validation";
import { createDocumentTemplates, escape } from './document-template';
export {escape};
function printFont(family: string, file: string, weight: number) {
  const path = join(__dirname, "../assets/fonts", file + ".woff2");
  const data = readFileSync(path).toString("base64");
  return `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
}

const printFonts = [
  printFont("Inter", "inter-latin-400", 400),
  printFont("Inter", "inter-latin-600", 600),
  printFont("JetBrains Mono", "jetbrains-mono-latin-400", 400),
].join("");

const storeMark =
  "data:image/png;base64," +
  readFileSync(join(__dirname, "../assets/adnan-paint-store.png")).toString(
    "base64",
  );

const sunriseMark = "data:image/png;base64," +
  readFileSync(join(__dirname, "../assets/sunrise-paints.png")).toString("base64");

export const {documentHtml,estimateHtml}=createDocumentTemplates(printFonts,storeMark,sunriseMark);
export async function purchaseBillHtml(service: StoreService, id: number, width: string) {
  service.need("purchase");
  const bill = await service.db.purchase.findUniqueOrThrow({
    where: { id },
    include: { supplier: true, items: {orderBy: {id:"asc"}, include:{returnItems:true}}, payments: true, returns: true },
  });
  const settings = await service.settings();
  const money = (n:number) => escape(settings.currency) + " " + (n/100).toFixed(2);
  const ordered = bill.status === "ORDERED";
  const title = (ordered ? "Purchase order" : "Purchase bill") + " · " + bill.number;
  const returned = sum(bill.returns, "total");
  const paid = sum(bill.payments, "amount") - sum(bill.returns, "refund");
  const net = bill.total - returned;
  const sheet = width === "A4" || width === "A5";
  const rows = bill.items.map(item => {
    const count = sum(item.returnItems, "quantity");
    const label = escape(item.description) + (count ? `<br><small>Returned ${count/1000}</small>` : "");
    return sheet
      ? `<tr><td>${label}</td><td class="numeric">${item.quantity/1000}</td><td class="numeric">${money(item.price)}</td><td class="numeric">${money(item.total)}</td></tr>`
      : `<section class="receipt-line"><strong>${label}</strong><div><span>${item.quantity/1000} × ${(item.price/100).toFixed(2)}</span><b>${(item.total/100).toFixed(2)}</b></div></section>`;
  }).join("");
  const line = (label:string, value:number) => `<p><span>${label}</span><b>${money(value)}</b></p>`;
  return documentHtml(title, settings, `
    <p><strong>Supplier · ${escape(bill.supplier.name)}</strong></p>
    <p>${escape(bill.createdAt.toLocaleString("en-GB"))} · ${ordered ? "Pending delivery" : "Received"}</p>
    ${sheet ? `<table><thead><tr><th>Product / size</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>` : rows}
    <div class="totals">
      ${line("Subtotal",bill.subtotal)}
      ${bill.discount ? line("Discount",-bill.discount) : ""}
      ${bill.charges ? line("Charges",bill.charges) : ""}
      ${returned ? line("Returns",-returned) : ""}
      ${line(ordered ? "Order total" : "Net total",net)}
      ${ordered ? "" : line("Net paid",paid) + line(net < paid ? "Credit" : "Outstanding",Math.abs(net-paid))}
    </div>`, width);
}

export async function invoiceHtml(
  service: StoreService,
  id: number,
  width: string,
) {
  service.need("sale");
  const settings = await service.settings();
  const sale = await service.db.sale.findUniqueOrThrow({
    where: {
      id,
      ...(service.user?.role === "Cashier" ? { userId: service.user.id } : {}),
    },
    include: {
      customer: true,
      items: { orderBy: { id: "asc" }, include: { returnItems: true } },
      payments: true,
      returns: true,
    },
  });
  const money = (v: number) =>
    `${escape(settings.currency)} ${(v / 100).toFixed(2)}`;
  const returned = sum(sale.returns, "total"),
    paid = sum(sale.payments, "amount") - sum(sale.returns, "refund");
  const balance = sale.total - returned - paid;
  const refund = sum(sale.returns, "refund");
  const productLabel = (i: (typeof sale.items)[number]) => {
    const count = sum(i.returnItems, "quantity");
    return (
      escape(i.description) +
      (count
        ? `<br><small>Returned ${count / 1000} · Kept ${(i.quantity - count) / 1000}</small>`
        : "")
    );
  };
  // Later collections have their own references. Keep the original bill type on reprints.
  const initial = sale.payments.find(p => p.reference === sale.number);
  const title = balance > 0 || (initial?.amount ?? 0) < sale.total
    ? "Udhaar Receipt"
    : initial?.method === "Card" ? "Card Bill"
    : initial?.method === "Bank transfer" ? "Bank Transfer Bill"
    : "Cash Bill";
  const paymentLabel =
    sale.returns.length &&
    sale.items.every((i) => sum(i.returnItems, "quantity") === i.quantity)
      ? "Returned"
      : balance > 0
        ? paid > 0
          ? "Partial payment · Udhaar"
          : "Udhaar"
        : "Paid";
  const receipt = sale.items
    .map(
      (i) =>
        `<section class="receipt-line"><strong>${productLabel(i)}</strong><div><span>${i.quantity / 1000} × ${(i.price / 100).toFixed(2)}</span><b>${(i.total / 100).toFixed(2)}</b></div></section>`,
    )
    .join("");
  return documentHtml(
    `${title} · Invoice ${sale.number}`,
    settings,
    `<section class="summary"><div><h2>${title}</h2><strong>Invoice No. ${escape(sale.number)}</strong><p>${escape(new Date(sale.createdAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }))} · ${escape(sale.mode)}</p><p class="status">${paymentLabel}</p></div><div><strong>Customer</strong><p>${escape(sale.customer?.name || "Walk-in customer")}</p><p>${escape(sale.customer?.phone || "")} ${escape(sale.customer?.address || "")}</p></div></section>${width === "58" || width === "80" ? receipt : `<table><thead><tr><th>Product</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>${sale.items.map((i) => `<tr><td>${productLabel(i)}</td><td class="numeric">${i.quantity / 1000}</td><td class="numeric">${money(i.price)}</td><td class="numeric">${money(i.total)}</td></tr>`).join("")}</tbody></table>`}<div class="totals"><p><span>Subtotal</span><b>${money(sale.subtotal)}</b></p><p><span>Discount</span><b>${money(sale.discount)}</b></p><p><span>Returns</span><b>${money(returned)}</b></p><p><span>Grand total</span><b>${money(sale.total - returned)}</b></p>${refund ? `<p><span>Refunded</span><b>${money(refund)}</b></p>` : ""}<p><span>Net paid</span><b>${money(paid)}</b></p><p><span>Outstanding</span><b>${money(balance)}</b></p></div><p>Payment: ${escape([...new Set(sale.payments.map((p) => p.method))].join(", ") || (balance > 0 ? "Udhaar" : "—"))}</p>`,
    width,
    true,
  );
}
export function reportHtml(data: Row, settings: Row, daily?: Row[]) {
  const monthly = data.name === "Monthly sales";
  function table(rows: Row[], group: string) {
    if (!rows.length) return '<p class="muted">No activity in this period.</p>';
    const keys = Object.keys(rows[0]);
    const header = keys.map(k => "<th>" + escape(k === "Group" && group ? group : k) + "</th>").join("");
    const body = rows.map(r => "<tr>" + keys.map(k =>
      '<td class="' + (typeof r[k] === "number" ? "numeric" : "") + '">' + escape(r[k]) + "</td>"
    ).join("") + "</tr>").join("");
    return "<table><thead><tr>" + header + "</tr></thead><tbody>" + body + "</tbody></table>";
  }
  return documentHtml(data.name, settings, `
    <style>
      body {padding:0} thead {display:table-header-group}
      tr {break-inside:avoid} h3 {break-after:avoid}
      th {background:#edf2fa;font-size:11px} th,td {padding:7px 6px}
      ${monthly ? "th:not(:first-child),td:not(:first-child){text-align:right} .monthly td{font-weight:600;background:#f7f9fc}.monthly td:last-child{color:#8d1537}" : ""}
    </style>
    <p>${escape(data.from)} — ${escape(data.to)}</p>
    <div class="${monthly ? "monthly" : ""}">${table(data.rows, monthly ? "Month" : "")}</div>
    ${daily?.length ? "<h3>Daily breakdown</h3>" + table(daily, "Date") : ""}
  `);
}
