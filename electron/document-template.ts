import type { StoreService, Row } from './service';
export const escape = (v: unknown) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function createDocumentTemplates(printFonts: string, storeMark: string, sunriseMark: string) {
function invoiceStyle(logo: string, sheet: boolean) {
  return `
 *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
 body{overflow-wrap:anywhere;background:white}
 .store-mark,.watermark{background:center/contain no-repeat url("${logo}")}
 .watermark{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);width:82%;height:40%;opacity:.085;pointer-events:none}
 main{position:relative}
 .brand{width:100%;height:22mm;margin:auto;display:grid;grid-template-rows:60% 40%;grid-template-columns:100%}
 .store-mark{background-position:left center;transform:translateX(${logo === storeMark ? "-1mm" : "0"})}
 .sunrise-mark{width:100%;height:100%;min-height:0;object-fit:contain;object-position:left center}
 tr,.totals,.footer,header,.summary{break-inside:avoid}
 .footer{text-align:center}
 ${
   sheet
     ? `
 body{font-size:13px;line-height:1.4}
 header,.summary{display:flex;align-items:center;justify-content:space-between;gap:10px}
 header{padding-bottom:12px;margin-bottom:14px;text-align:right}
 .brand{flex:0 0 40%;height:30mm;margin:0}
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

function documentHtml(
  title: string,
  settings: Row,
  body: string,
  width = "A4",
  invoice = false,
  estimate = false,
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
  ${estimate ? `
    *{print-color-adjust:exact;-webkit-print-color-adjust:exact}
    h2{color:#8b1030;letter-spacing:.035em}
    .estimate-meta{display:flex;justify-content:space-between;align-items:baseline;gap:6px;flex-wrap:wrap;break-inside:avoid}
    .estimate-meta span{color:#405370}
    .totals p{padding:5px 0;margin:0}
    .footer{text-align:center}
    ${sheet ? `
      header{display:flex;align-items:center;gap:18px}
      .logo{width:22%;height:21mm;object-fit:contain}
      h2{font-size:18px;margin:18px 0 7px}
      th{background:#102847;color:white;letter-spacing:.03em}
      th,td{padding:10px 6px}
      th:nth-child(n+3),td.numeric{text-align:right}
      td.numeric,.totals b{font-family:Inter,sans-serif;font-variant-numeric:tabular-nums;white-space:nowrap}
      td:nth-child(2){width:40%}
      tbody tr:nth-child(even){background:#f3f5fa}
      .totals{max-width:320px}
      .totals p{padding:7px 10px}
      .totals p:last-child{font-size:15px;background:#fbeaf0}
      ${width==="A5" ? "body{font-size:12px}th,td{padding:7px 3px}h1{font-size:18px}.totals{max-width:260px}" : ""}
    ` : "h2{text-align:center;color:black}.estimate-meta{margin-bottom:6px}.logo{display:block;float:none;margin:auto;max-height:16mm}.totals p:last-child{color:black!important}"}
  ` : ""}
  ${invoice && width === "A5" ? `
  .brand,main.compact .brand{height:26mm}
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
  <main><header>${invoice ? `<div class="brand"><div class="store-mark" role="img" aria-label="Store logo"></div><img class="sunrise-mark" alt="SUNRISE Paints" src="${sunriseMark}"></div>` : settings.logo ? `<img class="logo" src="${escape(settings.logo)}">` : ""}<div><h1>${escape(settings.shopName || "Adnan Paint Store")}</h1><p>${escape(settings.address)}</p>${storeContacts(settings.phone)}</div></header>${invoice ? "" : `<h2>${escape(title)}</h2>`}${body}<div class="footer">${escape(settings.receiptFooter)}</div></main></body></html>`;
}
function estimateHtml(
  quote: Awaited<ReturnType<StoreService["estimate"]>>, settings: Row,
  reference: string, createdAt: Date, width: string,
) {
  const sheet = width === "A4" || width === "A5";
  const money = (cents:number) => escape(settings.currency) + " " + (cents/100).toFixed(2);
  const rows = quote.items.map((item, index) => {
    const product = escape(item.description);
    const qty = item.quantity/1000;
    return sheet
      ? `<tr><td>${index+1}</td><td>${product}</td><td class="numeric">${qty}</td><td class="numeric">${money(item.price)}</td><td class="numeric">${money(item.total)}</td></tr>`
      : `<section class="receipt-line"><strong>${product}</strong><div><span>${qty} × ${(item.price/100).toFixed(2)}</span><b>${(item.total/100).toFixed(2)}</b></div></section>`;
  }).join("");
  const title = "ESTIMATE · " + reference;
  return documentHtml(title, {...settings,logo:settings.logo || storeMark,receiptFooter:"For pricing only. No payment received or stock reserved."}, `
    <div class="estimate-meta"><strong>Customer · ${escape(quote.customer)}</strong>
    <span>${escape(createdAt.toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"}))}</span></div>
    ${sheet ? `<table><thead><tr><th>#</th><th>Product / pack</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table>` : rows}
    <div class="totals">
      <p><span>Subtotal</span><b>${money(quote.subtotal)}</b></p>
      ${quote.discount ? `<p><span>Discount</span><b>−${money(quote.discount)}</b></p>` : ""}
      <p style="border-top:2px solid #981432;padding-top:8px;font-weight:bold;color:#800a30"><span>Estimated total</span><b>${money(quote.total)}</b></p>
    </div>`, width, false, true);
}

return {documentHtml,estimateHtml};
}
