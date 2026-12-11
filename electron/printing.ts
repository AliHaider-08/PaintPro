import { StoreService, Row } from "./service";
import { sum } from "./validation";
export const escape = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function documentHtml(
  title: string,
  settings: Row,
  body: string,
  width = "A4",
) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${escape(title)}</title><style>*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#243438;font-size:${width === "A4" ? "12" : "10"}px;margin:0;padding:${width === "A4" ? "30" : "8"}px}header{border-bottom:2px solid #214247;padding-bottom:15px;margin-bottom:16px}h1{font-size:23px;color:#214247;margin:0 0 6px}h2{font-size:16px;margin:12px 0}p{margin:5px 0}table{width:100%;border-collapse:collapse;margin:15px 0;table-layout:auto}th,td{text-align:left;padding:8px 4px;border-bottom:1px solid #e2eaea;overflow-wrap:anywhere}th{color:#335e6b;font-size:10px}td:last-child,th:last-child{text-align:right}.totals{margin-left:auto;max-width:300px}.totals p{display:flex;justify-content:space-between;gap:15px}.logo{max-width:100px;max-height:60px;float:right}.footer{margin-top:28px;border-top:1px solid #e2eaea;padding-top:12px;font-size:10px;color:#718187}.muted{color:#718187}@page{size:${width === "A4" ? "A4" : width + "mm auto"};margin:0}</style></head><body><header>${settings.logo ? `<img class="logo" src="${escape(settings.logo)}">` : ""}<h1>${escape(settings.shopName)}</h1><p>${escape(settings.address)}</p><p>${escape(settings.phone)}</p></header><h2>${escape(title)}</h2>${body}<div class="footer">${escape(settings.receiptFooter)}<p>PaintPro · Product developed by Devzone System</p></div></body></html>`;
}
export async function invoiceHtml(
  service: StoreService,
  id: number,
  width: string,
) {
  service.need("sale");
  const settings = await service.settings();
  const sale = await service.db.sale.findUniqueOrThrow({
    where: { id },
    include: { customer: true, items: true, payments: true, returns: true },
  });
  const money = (v: number) =>
    `${escape(settings.currency)} ${(v / 100).toFixed(2)}`;
  const returned = sum(sale.returns, "total"),
    paid = sum(sale.payments, "amount") - sum(sale.returns, "refund");
  return documentHtml(
    `Invoice ${sale.number}`,
    settings,
    `<p>${escape(new Date(sale.createdAt).toLocaleString())} · ${escape(sale.mode)}</p><p>Customer: ${escape(sale.customer?.name || "Walk-in customer")}</p><p>${escape(sale.customer?.phone || "")} ${escape(sale.customer?.address || "")}</p><table><thead><tr><th>Product</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>${sale.items.map((i) => `<tr><td>${escape(i.description)}</td><td>${i.quantity / 1000}</td><td>${money(i.price)}</td><td>${money(i.total)}</td></tr>`).join("")}</tbody></table><div class="totals"><p><span>Subtotal</span><b>${money(sale.subtotal)}</b></p><p><span>Discount</span><b>${money(sale.discount)}</b></p><p><span>Returns</span><b>${money(returned)}</b></p><p><span>Grand total</span><b>${money(sale.total - returned)}</b></p><p><span>Net paid</span><b>${money(paid)}</b></p><p><span>Outstanding</span><b>${money(sale.total - returned - paid)}</b></p></div><p>Payment: ${escape([...new Set(sale.payments.map((p) => p.method))].join(", ") || "Credit")}</p>`,
    width,
  );
}
export function reportHtml(data: Row, settings: Row) {
  const keys = Object.keys(data.rows[0] || {});
  return documentHtml(
    data.name,
    settings,
    `<p>${escape(data.from)} — ${escape(data.to)}</p><table><thead><tr>${keys.map((k) => `<th>${escape(k)}</th>`).join("")}</tr></thead><tbody>${data.rows.map((r: Row) => `<tr>${keys.map((k) => `<td>${escape(r[k])}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
  );
}
