import { createDocumentTemplates } from "../electron/document-template";
import { productName } from "../electron/shades";
import { kgLabel, previewAmount } from "../electron/return-values";
import { soldByKg } from "../electron/category-sizes";
import logo from "../assets/adnan-paint-store.png?inline";
import sunriseMark from "../assets/sunrise-paints.png?inline";

// An already-running desktop process may predate the estimate IPC action.
// Use the frozen cart rates, without sending anything through sale checkout.
const { estimateHtml } = createDocumentTemplates("", logo, sunriseMark);
type Row = Record<string, any>;

export function cartPreview(estimate: Row, data: Row, format: string) {
  const { cart, reference, createdAt } = estimate;
  const customer = data.customers.find((c: Row) => c.id === cart.customerId);
  const items = cart.items.map((line: Row, index: number) => {
    const v = data.variants.find((variant: Row) => variant.id === line.variantId);
    if (!v?.active || !v.product.active) throw new Error("Review unavailable products in this estimate.");
    const price = cart.prices[index];
    const quantity = Math.round(+line.quantity * 1000);
    const total = line.kgAmountCents ?? previewAmount(price, +line.quantity);
    const perKg = soldByKg(v.product.category?.name, v.packageSize, v.unit.symbol);
    return {
      description: [productName(v.product), v.product.brand?.name,
        perKg ? kgLabel(quantity, price, line.kgAmountCents) : v.packageSize].filter(Boolean).join(" · "),
      quantity, price, total,
    };
  });
  const subtotal = items.reduce((sum: number, item: Row) => sum + item.total, 0);
  const discount = Math.round(cart.discount * 100);
  return estimateHtml({
    customer: customer?.name || cart.name.trim() || "Walk-in customer",
    items, subtotal, discount, total: subtotal - discount,
  }, data.settings, "EST-" + reference.slice(0,8).toUpperCase(), new Date(createdAt), format);
}
