import { readFileSync } from "node:fs";
import { join } from "node:path";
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

function invoiceStyle(logo: string, sheet: boolean) {
  return `
 *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
 body{overflow-wrap:anywhere;background:white}
 .brand,.watermark{background:center/contain no-repeat url("${logo}")}
 .watermark{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:82%;height:40%;opacity:.085;pointer-events:none}
 main{position:relative}
 .brand{width:90%;height:15mm;margin:auto}
 tr,.totals,.footer,header,.summary{break-inside:avoid}
 .footer{text-align:center}
 ${
   sheet
     ? `
 @page{margin:9mm}
 body{padding:0;font-size:12px;line-height:1.45}
 @media screen{body{padding:9mm}}
 header,.summary{display:flex;align-items:center;justify-content:space-between;gap:10px}
 header{padding-bottom:12px;margin-bottom:14px;text-align:right}
 .brand{width:49%;height:23mm;margin:0}
 h1{font-size:18px;margin:0}
 header p{margin:1px 0}
 h2{color:#981432;font-size:16px;margin:0}
 .summary{align-items:flex-start}
 .summary>div:last-child{text-align:right;max-width:46%}
 .summary p{margin:2px 0}
 .status{font-weight:600;color:#981432}
 th{background:#102847;color:white;text-transform:uppercase;letter-spacing:.6px}
 td,th{padding:9px 6px}
 td:not(:first-child),th:not(:first-child){text-align:right}
 td:first-child{width:40%}
 .totals{max-width:64%;margin-top:18px}
 .totals p{padding:3px 6px;margin:0}
 .totals p:nth-child(4){border-top:1px solid #102847;font-weight:600;font-size:13px;padding-block:7px}
 .totals p:last-child{background:#981432;color:white;font-weight:600;padding:7px 6px}
 .footer{border-color:#981432;font-size:11px}
 `
     : ""
 }
 `;
}
export function documentHtml(
  title: string,
  settings: Row,
  body: string,
  width = "A4",
  invoice = false,
) {
  const sheet = width === "A4" || width === "A5";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><title>${escape(title)}</title><style>${printFonts}.totals b,td.numeric{font-family:"JetBrains Mono",monospace}*{box-sizing:border-box}body{font-family:Inter,sans-serif;color:#102847;font-size:${sheet ? "12" : "10"}px;margin:0;padding:${sheet ? "30" : "8"}px}header{border-bottom:2px solid #981432;padding-bottom:15px;margin-bottom:16px}h1{font-size:23px;color:#102847;margin:0 0 6px}h2{font-size:16px;margin:12px 0}p{margin:5px 0}table{width:100%;border-collapse:collapse;margin:15px 0;table-layout:auto}th,td{text-align:left;padding:8px 4px;border-bottom:1px solid #d9e1ee;overflow-wrap:anywhere}th{color:#344763;font-size:10px}td:last-child,th:last-child{text-align:right}.totals{margin-left:auto;max-width:300px}.totals p{display:flex;justify-content:space-between;gap:15px}.logo{max-width:100px;max-height:60px;float:right}.footer{margin-top:28px;border-top:1px solid #d9e1ee;padding-top:12px;font-size:10px;color:#536681}.muted{color:#536681}
  .receipt-line{border-bottom:1px dashed #8793a4;padding:6px 0;break-inside:avoid}
  .receipt-line div{display:flex;justify-content:space-between;gap:6px;margin-top:4px;font-family:"JetBrains Mono",monospace}
  .receipt-line b{white-space:nowrap}
  ${sheet ? "" : "body{color:#000;overflow-wrap:anywhere;padding:8px 10px}header{text-align:center;border-color:black;margin-bottom:9px;padding-bottom:7px}h1{font-size:16px}h2{font-size:12px}.logo{float:none;max-width:80%}.totals{margin:10px 0 0;max-width:none}.totals p{gap:5px}.totals b{white-space:nowrap}.footer{text-align:center;margin-top:12px;color:#000}"}
  @page{size:${sheet ? width + " portrait" : width + "mm auto"};margin:0}
  ${invoice ? invoiceStyle(settings.logo || storeMark, sheet) : ""}</style></head><body>
  ${invoice ? '<div class="watermark" aria-hidden="true"></div>' : ""}
  <main><header>${invoice ? '<div class="brand" role="img" aria-label="Store logo"></div>' : settings.logo ? `<img class="logo" src="${escape(settings.logo)}">` : ""}<div><h1>${escape(settings.shopName || "Adnan Paint Store")}</h1><p>${escape(settings.address)}</p>${settings.phone ? `<p>${escape(settings.phone)}</p>` : ""}</div></header>${invoice ? "" : `<h2>${escape(title)}</h2>`}${body}<div class="footer">${escape(settings.receiptFooter)}</div></main></body></html>`;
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
      items: { include: { returnItems: true } },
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
export function reportHtml(data: Row, settings: Row) {
  const keys = Object.keys(data.rows[0] || {});
  return documentHtml(
    data.name,
    settings,
    `<p>${escape(data.from)} — ${escape(data.to)}</p><table><thead><tr>${keys.map((k) => `<th>${escape(k)}</th>`).join("")}</tr></thead><tbody>${data.rows.map((r: Row) => `<tr>${keys.map((k) => `<td class="${typeof r[k] === "number" ? "numeric" : ""}">${escape(r[k])}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
  );
}
