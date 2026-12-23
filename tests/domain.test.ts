import { describe, expect, it } from "vitest";
import { dashboardTotals } from "../src/dashboard-totals";

it("groups refunds by their local day and excludes purchases from net sales",()=>{
  const today = new Date(2026,6,1,0,5);
  const previous = new Date(2026,5,30,23,55);
  const result = dashboardTotals(
    [{createdAt:previous,total:500},{createdAt:today,total:600}],
    [{createdAt:today,total:200,type:"SALE"},{createdAt:today,total:300,type:"PURCHASE"}],
    "2026-07-01",
  );
  expect(result).toMatchObject({monthNet:400, monthCount:1, todayCount:1});
  expect(result.daily.get("2026-06-30")).toBe(500);
  expect(result.daily.get("2026-07-01")).toBe(400);
});
import { unzipSync, strFromU8 } from "fflate";
import {
  invoiceLineValues,
  issueCost,
  returnValues,
  stockValue,
  totalStockValue,
} from "../electron/return-values";
import {
  amount,
  quantity,
  lineTotal,
  m,
  q,
  paymentSchema,
} from "../electron/validation";
import { loanLabel } from "../electron/loan-label";
import { normal, sameShade, productName } from "../electron/shades";
import { packDefaults } from "../electron/category-sizes";
import { privacyRange } from "../src/privacy-range";
import { excelWorkbook } from "../electron/excel";
import { escape } from "../electron/printing";
import { newPassword } from "../electron/auth";

describe("Invoice and stock arithmetic", () => {
  it("accepts the last supported paisa and thousandth but rejects overflow", () => {
    expect(m(amount.parse("21474836.47"))).toBe(2147483647);
    expect(q(quantity.parse("2147483.647"))).toBe(2147483647);
    expect(amount.safeParse("21474836.48").success).toBe(false);
    expect(quantity.safeParse("2147483.648").success).toBe(false);
    expect(() => lineTotal(2147483647, 1001)).toThrow(/range/);
  });
  it("rejects fractional paisa, negative prices and invalid stock precision", () => {
    for (const price of [-1, 0.001, Infinity, NaN])
      expect(amount.safeParse(price).success).toBe(false);
    for (const qty of [0, -1, 0.0001, NaN])
      expect(quantity.safeParse(qty).success).toBe(false);
    expect(lineTotal(101, 500)).toBe(51);
  });
  it("allocates discounts and charges once regardless of line order", () => {
    const items = [1, 2, 3].map((id) => ({ id, quantity: 1000, total: 100 }));
    for (const total of [0, 1, 2, 299, 300, 301, 350]) {
      const shares = invoiceLineValues(items, total, 300);
      expect([...shares.values()].reduce((a, b) => a + b, 0)).toBe(total);
      expect([...invoiceLineValues([...items].reverse(), total, 300)]).toEqual([
        ...shares,
      ]);
    }
  });
  it("allocates a charge even if every item was free", () => {
    const items = [1, 2, 3].map((id) => ({ id, quantity: 1000, total: 0 }));
    expect([...invoiceLineValues(items, 100, 0).values()]).toEqual([
      33, 34, 33,
    ]);
  });
  it("credits the final paisa only once across three partial returns", () => {
    const prior: { quantity: number; total: number }[] = [];
    const invoice = {
      total: 100,
      subtotal: 150,
      items: [{ id: 7, quantity: 3000, total: 150, returnItems: prior }],
      returns: prior,
    };
    for (let n = 0; n < 3; n++) {
      const total = returnValues(invoice, new Map([[7, 1000]])).get(7)!;
      prior.push({ quantity: 1000, total });
    }
    expect(prior.map((r) => r.total)).toEqual([33, 34, 33]);
  });
  it("limits the last return to the remaining credit of an older invoice", () => {
    const invoice = {
      total: 100,
      subtotal: 120,
      items: [
        {
          id: 1,
          total: 120,
          quantity: 2000,
          returnItems: [{ quantity: 1000, total: 51 }],
        },
      ],
      returns: [{ total: 51 }],
    };
    expect(returnValues(invoice, new Map([[1, 1000]])).get(1)).toBe(49);
  });
  it("preserves positive and negative cost remainders on sellout", () => {
    for (const remainder of [-1, 1]) {
      const item = { cost: 100, stock: { quantity: 3000, remainder } };
      expect(issueCost(item, 3000)).toBe(300 + remainder);
      expect(issueCost(item, 3000)).toBe(stockValue(item));
    }
  });
  it("sums stock at cost across packs, fractional weights and empty balances", () => {
    expect(totalStockValue([])).toBe(0);
    expect(totalStockValue([
      {cost: 10000, stock: {quantity: 1200}},
      {cost: 2500, stock: {quantity: 3000, remainder: 1}},
      {cost: 3500, stock: null},
      {cost: 9500, stock: {quantity: 0}},
    ])).toBe(19501);
  });
  it("refuses unsupported payment methods and invalid accounts", () => {
    expect(paymentSchema.safeParse({ method: "unknown" }).success).toBe(false);
    expect(paymentSchema.safeParse({ accountId: 0 }).success).toBe(false);
  });
});
describe("Catalog and ledger labels", () => {
  it("keeps leading zeroes and distinguishes shades with the same colour", () => {
    const shade = { name: "Enamel", colour: "White", shadeCode: "007" };
    expect(productName(shade)).toBe("Enamel · White · 007");
    expect(sameShade(shade, { colour: "White", shadeCode: "7" })).toBe(false);
    expect(normal("  Snow   WHITE ")).toBe("snow white");
  });
  it.each([
    ["750 ml bottle", "L", 0.75],
    ["125 g pouch", "kg", 0.125],
    ["2.5 inch", "pc", 1],
    ["3 ft", "pc", 1],
  ] as const)(
    "converts %s to the correct base unit",
    (label, symbol, capacity) => {
      expect(packDefaults(label)).toMatchObject({ symbol, capacity });
    },
  );
  it("distinguishes lending and borrowing in both directions", () => {
    expect(loanLabel(true, 100)).toBe("Lent to customer");
    expect(loanLabel(true, -100)).toBe("Repayment from customer");
    expect(loanLabel(false, 100)).toBe("Borrowed from supplier");
    expect(loanLabel(false, -100)).toBe("Repayment to supplier");
  });
});
describe("Report periods, exports and password rules", () => {
  it("includes the previous year for a week spanning January 1", () => {
    expect(privacyRange("Weekly", "2027-01-01")).toEqual({
      from: "2026-12-28",
      to: "2027-01-03",
    });
  });
  it("returns an empty period when the date is cleared", () => {
    expect(privacyRange("Monthly", "")).toEqual({ from: "", to: "" });
  });
  it("escapes invoice values and omits missing fields", () => {
    expect(escape('A & B <"Paint">')).toBe(
      "A &amp; B &lt;&quot;Paint&quot;&gt;",
    );
    expect(escape(null)).toBe("");
  });
  it("keeps negative currency numeric and treats formula-like names as text", () => {
    const bytes = excelWorkbook(
      [{ Amount: "PKR -120.50", Name: "=1+2 & Paint" }],
      "Store / Sales",
    );
    const xml = strFromU8(unzipSync(bytes)["xl/worksheets/sheet1.xml"]);
    expect(xml).toContain("<v>-120.50</v>");
    expect(xml).toContain("=1+2 &amp; Paint");
    expect(xml).not.toContain("<f>");
  });
  it("does not count padding or repeated words as a strong password", () => {
    for (const value of [
      "        abcde          ",
      "abcdeabcdeabcde",
      "PaintPro1234567890",
    ])
      expect(newPassword.safeParse(value).success).toBe(false);
    expect(newPassword.safeParse("four quiet rivers meet").success).toBe(true);
  });
});
