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
 .brand{width:100%;height:22mm;margin:auto}
 tr,.totals,.footer,header,.summary{break-inside:avoid}
 .footer{text-align:center}
 ${
   sheet
     ? `
 body{font-size:13px;line-height:1.4}
 header,.summary{display:flex;align-items:center;justify-content:space-between;gap:10px}
 header{padding-bottom:12px;margin-bottom:14px;text-align:right}
 .brand{flex:0 0 50%;height:30mm;margin:0}
 header>div:last-child,.summary>div,.totals p>*{min-width:0}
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
 .footer{border-color:#981432;font-size:12px}
 `
     : ""
 }
 `;
}
function storeContacts(phone: string) {
  const icon = `<svg role="img" aria-label="WhatsApp" viewBox="0 0 24 24" width="16" height="16">
    <path fill="#08794c" d="M12 1a11 11 0 1 1-5.4 20.58L.7 23.2l1.65-5.82A11 11 0 0 1 12 1Z"/>
    <path fill="white" d="M8.3 6.2c-.55 0-2 1.35-2 3.15 0 2.8 4.55 8.4 9.1 8.4 1.45 0 2.8-1.2 2.8-2.65 0-.4-.15-.55-.55-.75l-2.65-1.3c-.4-.18-.65-.12-.9.2l-1.05 1.28c-.22.25-.4.26-.72.1a9 9 0 0 1-3.12-2.8c-.2-.32-.2-.52.04-.8l.88-1.1c.2-.27.22-.49.1-.8L9.2 6.65c-.15-.38-.4-.45-.9-.45Z"/>
  </svg>`;
  const numbers = (phone || "").split("/").map(n => n.trim()).filter(Boolean);
  return numbers.length ? '<p class="store-contacts">' + numbers.map(n =>
    `<span>${icon}${escape(n)}</span>`).join("") + "</p>" : "";
}

export function documentHtml(
  title: string,
  settings: Row,
  body: string,
  width = "A4",
  invoice = false,
) {
  const sheet = width === "A4" || width === "A5";
  // Encode the document label as CSS escapes inside the page margin box.
  const pageLabel = Array.from(title, c => "\\" + c.codePointAt(0)!.toString(16) + " ").join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><title>${escape(title)}</title><style>${printFonts}.totals b,td.numeric{font-family:"JetBrains Mono",monospace}*{box-sizing:border-box}body{font-family:Inter,sans-serif;color:#102847;font-size:${sheet ? "12" : "10"}px;margin:0;padding:${sheet ? "30" : "8"}px}header{border-bottom:2px solid #981432;padding-bottom:15px;margin-bottom:16px}h1{font-size:23px;color:#102847;margin:0 0 6px}h2{font-size:16px;margin:12px 0}p{margin:5px 0}table{width:100%;border-collapse:collapse;margin:15px 0;table-layout:auto}th,td{text-align:left;padding:8px 4px;border-bottom:1px solid #d9e1ee;overflow-wrap:anywhere}th{color:#344763;font-size:10px}td:last-child,th:last-child{text-align:right}.totals{margin-left:auto;max-width:300px}.totals p{display:flex;justify-content:space-between;gap:15px}.logo{max-width:100px;max-height:60px;float:right}.footer{margin-top:28px;border-top:1px solid #d9e1ee;padding-top:12px;font-size:10px;color:#536681}.muted{color:#536681}
  .receipt-line{border-bottom:1px dashed #8793a4;padding:6px 0;break-inside:avoid}
  .receipt-line div{display:flex;justify-content:space-between;gap:6px;margin-top:4px;font-family:"JetBrains Mono",monospace}
  .receipt-line b{white-space:nowrap}
  ${sheet ? "" : "body{color:#000;overflow-wrap:anywhere;padding:8px 10px}header{text-align:center;border-color:black;margin-bottom:9px;padding-bottom:7px}h1{font-size:16px}h2{font-size:12px}.logo{float:none;max-width:80%}.totals{margin:10px 0 0;max-width:none}.totals p{gap:5px}.totals b{white-space:nowrap}.footer{text-align:center;margin-top:12px;color:#000}"}
  main{display:flow-root;overflow-wrap:anywhere}
  .store-contacts{display:flex;flex-wrap:wrap;justify-content:${invoice && sheet ? "flex-end" : sheet ? "flex-start" : "center"};gap:2px 9px}
  .store-contacts span{display:inline-flex;align-items:center;gap:3px;max-width:100%;font-weight:600}
  .store-contacts svg{flex:none}
  body{font-size:${sheet ? "13px" : width === "80" ? "12px" : "11px"};color:#0a192c}
  th,.footer{font-size:${sheet ? "11.5px" : "11px"}}
  .logo{max-width:45%;max-height:25mm}
  header{display:flow-root}
  ${sheet ? "" : ".brand{height:" + (width === "58" ? "18" : "25") + "mm}.logo{max-width:95%}.totals p{flex-wrap:wrap}.totals b{margin-left:auto}"}
  header,tr,.totals,.footer,.totals+p{break-inside:avoid}
  .totals,.totals+p{break-after:avoid}
  thead{display:table-header-group}
  @page{
    size:${sheet ? width + " portrait" : "auto"};
    margin:${sheet ? "10mm 10mm 14mm" : "0"};
    ${sheet ? `
    @bottom-left {content:"${pageLabel}";font:11px Arial,sans-serif;color:#243954}
    @bottom-right {content:"Page " counter(page) " of " counter(pages);font:bold 11px Arial,sans-serif;color:#102847}
    ` : ""}
  }
  @media print{body{width:auto!important;${sheet ? "padding:0!important" : ""}}}
  main.compact{line-height:1.25}
  main.compact header{padding-bottom:5px;margin-bottom:6px}
  main.compact .brand{height:28mm}
  main.compact table{margin:6px 0}
  main.compact th,main.compact td{padding:4px}
  main.compact .totals{margin-top:6px}
  main.compact .totals p{padding-block:2px}
  main.compact .footer{margin-top:7px;padding-top:5px}
  ${invoice ? invoiceStyle(settings.logo || storeMark, sheet) : ""}
  ${invoice && width === "A5" ? `
  .brand,main.compact .brand{height:23mm}
  h1{font-size:16px}
  header p{font-size:12px}
  table{table-layout:fixed}
  td:first-child,th:first-child{width:39%}
  th:nth-child(2){width:11%}
  th:nth-child(3),th:nth-child(4){width:25%}
  th,td{padding-inline:3px}
  td.numeric,.totals b{font-family:Inter,sans-serif;font-variant-numeric:tabular-nums;font-weight:600}
  main.compact{line-height:1.18}
  main.compact td,main.compact th{padding:1.4px 3px}
  main.compact .totals{max-width:76%}
  main.compact .totals p{padding-block:1.5px}
  ` : ""}
  </style></head><body>
  ${invoice ? '<div class="watermark" aria-hidden="true"></div>' : ""}
  <main><header>${invoice ? '<div class="brand" role="img" aria-label="Store logo"></div>' : settings.logo ? `<img class="logo" src="${escape(settings.logo)}">` : ""}<div><h1>${escape(settings.shopName || "Adnan Paint Store")}</h1><p>${escape(settings.address)}</p>${storeContacts(settings.phone)}</div></header>${invoice ? "" : `<h2>${escape(title)}</h2>`}${body}<div class="footer">${escape(settings.receiptFooter)}</div></main></body></html>`;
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
