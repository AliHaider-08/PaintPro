import { storeCategories } from "../electron/store-categories";
import { describe, it, expect, afterEach } from "vitest";
import { initialize } from "../electron/database";
import { StoreService } from "../electron/service";
import { backup, restore, verifyBackup } from "../electron/backups";
import { report, reportNames } from "../electron/reports";
import { invoiceHtml } from "../electron/printing";
import { excelWorkbook } from "../electron/excel";
import { unzipSync, strFromU8 } from "fflate";
import path from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
const services: StoreService[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map((s) => s.db.$disconnect()));
});
async function fixture(stock = 20) {
  const directory = path.resolve("test-results", crypto.randomUUID());
  await mkdir(directory, { recursive: true });
  const file = path.join(directory, "test.db");
  const migrations = path.resolve("prisma/migrations");
  const s = new StoreService(await initialize(file, migrations));
  services.push(s);
  await s.setup({
    name: "Test Admin",
    username: "admin",
    password: "testing-secret-123",
    shopName: "Test Store",
    currency: "PKR",
  });
  await s.login({ username: "admin", password: "testing-secret-123" });
  const brand = await s.saveMaster({
      entity: "brand",
      values: { name: "Test Brand" },
    }),
    category = await s.saveMaster({
      entity: "category",
      values: { name: "Test Category" },
    });
  const product = await s.saveMaster({
    entity: "product",
    values: {
      name: "Test Paint",
      sku: "PAINT-1",
      brandId: brand.id,
      categoryId: category.id,
    },
  });
  const unit = await s.db.unit.findFirstOrThrow({ where: { symbol: "L" } });
  const variant = await s.saveMaster({
    entity: "variant",
    values: {
      productId: product.id,
      packageSize: "1 liter",
      unitId: unit.id,
      capacity: 1,
      cost: 100,
      retail: 150,
      wholesale: 130,
      minimum: 3,
      openingStock: stock,
    },
  });
  const supplier = await s.saveMaster({
      entity: "supplier",
      values: { name: "Test Supplier" },
    }),
    customer = await s.saveMaster({
      entity: "customer",
      values: { name: "Test Customer", creditLimit: 5000 },
    });
  const account = await s.db.cashAccount.findFirstOrThrow();
  const sale = (quantity = 1, paid = 150, discount = 0) =>
    s.sale({
      mode: "Retail",
      customerId: customer.id,
      discount,
      items: [{ variantId: variant.id, quantity }],
      payment: { amount: paid, accountId: account.id, method: "Cash" },
    });
  return {
    s,
    file,
    directory,
    migrations,
    brand,
    category,
    product,
    unit,
    variant,
    supplier,
    customer,
    account,
    sale,
  };
}
describe("PaintPro transactional operations", () => {
  it("initializes an empty configurable store and restarts without duplicate seed records", async () => {
    const f = await fixture();
    const snap = await f.s.snapshot();
    expect(snap.sales).toHaveLength(0);
    expect(snap.settings.shopName).toBe("Test Store");
    await f.s.db.$disconnect();
    f.s.db = await initialize(f.file, f.migrations);
    expect(await f.s.db.role.count()).toBe(3);
    expect(
      await f.s.db.stockBalance.findUniqueOrThrow({
        where: { variantId: f.variant.id },
      }),
    ).toMatchObject({ quantity: 20000 });
  });
  it("supports multiple brands and independent package stock and prices", async () => {
    const f = await fixture();
    await f.s.saveMaster({ entity: "brand", values: { name: "Second Brand" } });
    await f.s.saveMaster({
      entity: "variant",
      values: {
        productId: f.product.id,
        packageSize: "20 liter bucket",
        unitId: f.unit.id,
        capacity: 20,
        cost: 1500,
        retail: 2400,
        wholesale: 2200,
        openingStock: 5,
      },
    });
    expect(await f.s.db.brand.count()).toBe(2);
    expect(
      (await f.s.snapshot()).variants.map((v) => v.stock?.quantity),
    ).toEqual([20000, 5000]);
    await expect(
      f.s.saveMaster({
        entity: "variant",
        values: {
          productId: f.product.id,
          packageSize: "",
          unitId: f.unit.id,
          cost: 0,
          retail: 0,
          wholesale: 0,
          openingStock: 2,
        },
      }),
    ).rejects.toThrow();
    expect(await f.s.db.productVariant.count()).toBe(2);
  });
  it.each(["customer", "supplier"] as const)(
    "keeps %s cash loans separate from unpaid invoices through settlement",
    async (kind) => {
      const f = await fixture();
      const customer = kind === "customer";
      if (customer) await f.sale(1, 50);
      else
        await f.s.purchase({
          supplierId: f.supplier.id,
          items: [{ variantId: f.variant.id, quantity: 1, price: 100 }],
          discount: 0,
          charges: 0,
          payment: { amount: 0, accountId: f.account.id },
        });
      const before = await f.s.snapshot();
      const cash = before.accounts.find((a) => a.id === f.account.id)!.balance;
      const record = (amount: number, repayment = true) =>
        f.s.loan({
          kind,
          partyId: f[kind].id,
          accountId: f.account.id,
          amount,
          repayment,
        });
      async function verify(loan: number, entries: number) {
        const snapshot = await f.s.snapshot();
        const party = customer ? snapshot.customers[0] : snapshot.suppliers[0];
        expect(party.loanBalance).toBe(loan);
        expect(party.balance).toBe(10000 + loan);
        expect(party.loans).toHaveLength(entries);
        expect(
          (customer ? snapshot.sales : snapshot.purchases)[0].outstanding,
        ).toBe(10000);
        expect(
          snapshot.accounts.find((a) => a.id === f.account.id)!.balance,
        ).toBe(cash + (customer ? -loan : loan));
        expect(snapshot.variants[0].stock?.quantity).toBe(
          before.variants[0].stock?.quantity,
        );
      }
      await expect(record(0.0000001, false)).rejects.toThrow();
      await record(85.25, false);
      await verify(8525, 1);
      await record(35.2);
      await verify(5005, 2);
      await expect(record(50.06)).rejects.toThrow("exceeds");
      await verify(5005, 2);
      await record(50.05);
      await verify(0, 3);
      await expect(record(0.01)).rejects.toThrow("exceeds");
      const ledger = await report(f.s, {
        name: customer ? "Customer ledgers" : "Supplier ledgers",
        from: "2020-01-01",
        to: "2099-12-31",
      });
      expect(ledger.rows.at(-1)?.Balance).toBe("PKR 100.00");
      expect(
        ledger.rows.filter((r) =>
          r.Reference.includes(
            customer ? "Repayment from customer" : "Repayment to supplier",
          ),
        ),
      ).toHaveLength(2);
    },
  );
  it("tracks cash loans independently of trade credit and rejects overpayment", async () => {
    const f = await fixture();
    await f.sale(1, 50);
    const record = {
      kind: "customer",
      partyId: f.customer.id,
      accountId: f.account.id,
    };
    await f.s.loan({ ...record, amount: 75, repayment: false });
    await f.s.loan({ ...record, amount: 25, repayment: true });
    await expect(
      f.s.loan({ ...record, amount: 51, repayment: true }),
    ).rejects.toThrow("exceeds");
    const snapshot = await f.s.snapshot();
    expect(snapshot.sales[0].outstanding).toBe(10000);
    expect(snapshot.customers[0].loanBalance).toBe(5000);
    expect(snapshot.customers[0].balance).toBe(15000);
    expect(snapshot.accounts[0].balance).toBe(0);
    expect(snapshot.variants[0].stock?.quantity).toBe(19000);
    expect(snapshot.customers[0].loans).toHaveLength(2);
  });
  it("deducts retail sales atomically with cash and cost snapshots", async () => {
    const f = await fixture();
    await f.sale(2, 300);
    const s = await f.s.snapshot();
    expect(s.sales[0]).toMatchObject({
      total: 30000,
      cogs: 20000,
      outstanding: 0,
    });
    expect(s.variants[0].stock?.quantity).toBe(18000);
    expect(s.accounts[0].balance).toBe(30000);
    expect(s.movements[0].type).toBe("SALE");
  });
  it("uses wholesale and customer-specific pricing from the database", async () => {
    const f = await fixture();
    await f.s.sale({
      mode: "Wholesale",
      items: [{ variantId: f.variant.id, quantity: 1 }],
      payment: { amount: 130, accountId: f.account.id },
    });
    await f.s.saveMaster({
      entity: "customerPrice",
      values: {
        customerId: f.customer.id,
        variantId: f.variant.id,
        price: 120,
      },
    });
    await f.sale(1, 120);
    expect((await f.s.snapshot()).sales[0].total).toBe(12000);
  });
  it("rejects negative stock and rolls back every financial change", async () => {
    const f = await fixture(1);
    await expect(f.sale(2, 300)).rejects.toThrow("Insufficient stock");
    expect(await f.s.db.sale.count()).toBe(0);
    expect(await f.s.db.cashTransaction.count()).toBe(0);
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(1000);
  });
  it("enforces credit limits and disallows anonymous credit", async () => {
    const f = await fixture(100);
    await expect(f.sale(40, 0)).rejects.toThrow("credit limit");
    await expect(
      f.s.sale({
        mode: "Retail",
        items: [{ variantId: f.variant.id, quantity: 1 }],
        payment: { amount: 0 },
      }),
    ).rejects.toThrow("Select a customer");
  });
  it("settles partial credit through multiple payments without adding revenue", async () => {
    const f = await fixture();
    const sale = await f.sale(2, 100);
    await f.s.payment({
      kind: "customer",
      partyId: f.customer.id,
      invoiceId: sale.id,
      amount: 50,
      accountId: f.account.id,
    });
    await f.s.payment({
      kind: "customer",
      partyId: f.customer.id,
      invoiceId: sale.id,
      amount: 150,
      accountId: f.account.id,
    });
    const s = await f.s.snapshot();
    expect(s.sales).toHaveLength(1);
    expect(s.sales[0].outstanding).toBe(0);
    expect(s.customers[0].balance).toBe(0);
    expect(s.accounts[0].balance).toBe(30000);
    await expect(
      f.s.payment({
        kind: "customer",
        partyId: f.customer.id,
        invoiceId: sale.id,
        amount: 1,
        accountId: f.account.id,
      }),
    ).rejects.toThrow("exceeds");
  });
  it("supports opening balance collections separately from invoices", async () => {
    const f = await fixture();
    const c = await f.s.saveMaster({
      entity: "customer",
      values: {
        name: "Opening Customer",
        openingBalance: 500,
        creditLimit: 1000,
      },
    });
    await f.s.payment({
      kind: "customer",
      partyId: c.id,
      amount: 200,
      accountId: f.account.id,
    });
    expect(
      (await f.s.snapshot()).customers.find((x) => x.id === c.id)?.balance,
    ).toBe(30000);
  });
  it("receives purchases with landed cost and supplier balances", async () => {
    const f = await fixture(0);
    await f.s.purchase({
      supplierId: f.supplier.id,
      items: [{ variantId: f.variant.id, quantity: 10, price: 100 }],
      discount: 100,
      charges: 50,
      payment: { amount: 200, accountId: f.account.id },
    });
    const s = await f.s.snapshot();
    expect(s.variants[0].stock?.quantity).toBe(10000);
    expect(s.variants[0].cost).toBe(9500);
    expect(s.suppliers[0].balance).toBe(75000);
    expect(s.accounts[0].balance).toBe(-20000);
  });
  it("keeps purchase orders out of stock and accounts until received once", async () => {
    const f = await fixture(0);
    const p = await f.s.purchase({
      supplierId: f.supplier.id,
      status: "ORDERED",
      items: [{ variantId: f.variant.id, quantity: 5, price: 80 }],
      payment: { amount: 0 },
    });
    expect((await f.s.snapshot()).variants[0].stock?.quantity || 0).toBe(0);
    expect(await f.s.partyBalance(f.s.db, "supplier", f.supplier.id)).toBe(0);
    await f.s.receive({ id: p.id });
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(5000);
    await expect(f.s.receive({ id: p.id })).rejects.toThrow("already");
  });
  it("calculates weighted average costs for later purchases", async () => {
    const f = await fixture(10);
    await f.s.purchase({
      supplierId: f.supplier.id,
      items: [{ variantId: f.variant.id, quantity: 10, price: 200 }],
      payment: { amount: 0 },
    });
    expect((await f.s.snapshot()).variants[0].cost).toBe(15000);
  });
  it("does not count supplier settlements as operating expenses", async () => {
    const f = await fixture();
    const p = await f.s.purchase({
      supplierId: f.supplier.id,
      items: [{ variantId: f.variant.id, quantity: 1, price: 100 }],
      payment: { amount: 0 },
    });
    await f.s.payment({
      kind: "supplier",
      partyId: f.supplier.id,
      invoiceId: p.id,
      amount: 100,
      accountId: f.account.id,
    });
    expect(await f.s.db.expense.count()).toBe(0);
    expect(await f.s.partyBalance(f.s.db, "supplier", f.supplier.id)).toBe(0);
  });
  it("records adjustments, damage, and package conversions using actual capacity", async () => {
    const f = await fixture(0);
    const v = await f.s.saveMaster({
      entity: "variant",
      values: {
        productId: f.product.id,
        packageSize: "20 liter",
        unitId: f.unit.id,
        capacity: 20,
        cost: 2000,
        retail: 3000,
        wholesale: 2500,
        openingStock: 2,
      },
    });
    await f.s.adjustment({
      variantId: v.id,
      quantity: -1,
      kind: "CONVERSION",
      targetVariantId: f.variant.id,
      targetQuantity: 20,
      reason: "Repack",
    });
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(20000);
    expect((await f.s.snapshot()).variants[0].cost).toBe(10000);
    await f.s.adjustment({
      variantId: f.variant.id,
      quantity: -1,
      kind: "DAMAGE",
      reason: "Spill",
    });
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(19000);
    await expect(
      f.s.adjustment({
        variantId: v.id,
        quantity: -1,
        kind: "CONVERSION",
        targetVariantId: f.variant.id,
        targetQuantity: 19,
        reason: "Wrong",
      }),
    ).rejects.toThrow("capacities");
  });
  it("saves recipes without consuming materials, then creates a saleable batch with immutable costs", async () => {
    const f = await fixture();
    const color = await f.s.saveMaster({
      entity: "color",
      values: { name: "Test shade", code: "S1", hex: "#335E6B" },
    });
    const recipe = await f.s.recipe({
      name: "Test formula",
      colorId: color.id,
      outputName: "Mixed paint",
      outputQuantity: 1,
      unitId: f.unit.id,
      sellingPrice: 250,
      materials: [{ variantId: f.variant.id, kind: "BASE", quantity: 2 }],
    });
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(20000);
    const batch = await f.s.batch({
      recipeId: recipe.id,
      multiplier: 1,
      actualOutput: 1,
      notes: "Test batch",
    });
    expect(batch.cost).toBe(20000);
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(18000);
    await f.s.sale({
      mode: "Retail",
      items: [{ variantId: batch.outputVariantId, quantity: 0.4 }],
      payment: { amount: 100, accountId: f.account.id },
    });
    const updated = await f.s.db.productVariant.findUniqueOrThrow({
      where: { id: batch.outputVariantId },
      include: { stock: true },
    });
    expect(updated.stock?.quantity).toBe(600);
    expect(JSON.parse(batch.formula).materials[0].variant.cost).toBe(10000);
  });
  it("rolls back a mixing batch when ingredient stock is insufficient", async () => {
    const f = await fixture(1);
    const color = await f.s.saveMaster({
      entity: "color",
      values: { name: "Shade", code: "S2", hex: "#335E6B" },
    });
    const recipe = await f.s.recipe({
      name: "Formula",
      colorId: color.id,
      outputName: "Mixed",
      outputQuantity: 1,
      unitId: f.unit.id,
      sellingPrice: 200,
      materials: [{ variantId: f.variant.id, kind: "BASE", quantity: 2 }],
    });
    await expect(
      f.s.batch({ recipeId: recipe.id, actualOutput: 1 }),
    ).rejects.toThrow("Insufficient");
    expect(await f.s.db.mixingBatch.count()).toBe(0);
    expect(await f.s.db.product.count()).toBe(1);
  });
  it("refunds cash exactly across split returns and refuses stale submissions", async () => {
    const f = await fixture();
    const sale = await f.sale(4, 0.02, 599.98);
    const item = await f.s.db.saleItem.findFirstOrThrow();
    const request = {
      type: "SALE",
      invoiceId: sale.id,
      reason: "Unused",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 1 }],
    };
    await expect(
      f.s.returnInvoice({ ...request, expectedRefund: 0 }),
    ).rejects.toThrow("Payment changed");
    const credits: number[] = [];
    for (let n = 0; n < 4; n++) {
      const row = await f.s.returnInvoice({ ...request, expectedReturns: n });
      expect(row.refund).toBe(row.total);
      credits.push(row.total);
      if (!n)
        await expect(
          f.s.returnInvoice({ ...request, expectedReturns: 0 }),
        ).rejects.toThrow("Invoice updated");
    }
    expect(credits).toEqual([1, 0, 1, 0]);
    const state = await f.s.snapshot();
    expect(state.accounts[0].balance).toBe(0);
    expect(state.variants[0].stock?.quantity).toBe(20000);
    expect(state.sales[0].outstanding).toBe(0);
    for (const size of ["58", "80", "A5", "A4"]) {
      const bill = await invoiceHtml(f.s, sale.id, size);
      expect(bill).toContain("Returned 4");
      expect(bill).toContain("Kept 0");
      expect(bill).toContain("Refunded");
    }
  });
  it("reduces Udhaar before paying back cash on the same return", async () => {
    const f = await fixture();
    const sale = await f.sale(3, 300);
    const item = await f.s.db.saleItem.findFirstOrThrow();
    const row = await f.s.returnInvoice({
      type: "SALE",
      invoiceId: sale.id,
      reason: "Unused",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 2 }],
    });
    expect(row.refund).toBe(15000);
    const state = await f.s.snapshot();
    expect(state.customers[0].balance).toBe(0);
    expect(state.accounts[0].balance).toBe(15000);
    expect(state.variants[0].stock?.quantity).toBe(19000);
  });
  it("lists the store categories first and preserves custom categories", async () => {
    const f = await fixture();
    const names = (await f.s.snapshot()).categories.map((c) => c.name);
    expect(storeCategories).toHaveLength(23);
    expect(names.slice(0, 23)).toEqual(storeCategories);
    expect(names).toContain("Test Category");
    expect(names).toContain("Sheet");
    expect(names).not.toContain("Oil");
    expect(names).not.toContain("Spray Paint");
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(
      names.length,
    );
  });
  it("creates a purchase product and pack together without posting stock", async () => {
    const f = await fixture();
    const category = await f.s.db.category.findUniqueOrThrow({
      where: { name: "Paint" },
    });
    const values = {
      name: "Fresh enamel",
      brandName: "New brand",
      categoryId: category.id,
      unitId: f.unit.id,
      capacity: 4,
      quantity: 5,
      cost: 80,
      retail: 120,
    };
    const add = (packageSize: string) =>
      f.s.saveMaster({
        entity: "purchaseProduct",
        values: { ...values, packageSize },
      });
    await expect(add("Bucket")).rejects.toThrow("Choose a package size");
    expect(await f.s.db.product.count({ where: { name: values.name } })).toBe(
      0,
    );
    expect(
      await f.s.db.brand.count({ where: { name: values.brandName } }),
    ).toBe(0);
    const pack = await add("Gallon");
    const fresh = (await f.s.snapshot()).variants.find(
      (v) => v.id === pack.id,
    )!;
    expect(fresh.wholesale).toBe(fresh.retail);
    expect(fresh.stock?.quantity ?? 0).toBe(0);
    expect(fresh.product.brand?.name).toBe(values.brandName);
  });
  it("keeps pack choices, stock and sale prices separate by category", async () => {
    const f = await fixture();
    const categories = await f.s.db.category.findMany();
    const units = await f.s.db.unit.findMany();
    for (const name of ["Paint", "Paint Oil", "Distemper", "Sheet"]) {
      const matches = categories.filter((c) => c.name === name);
      expect(matches).toHaveLength(1);
      const product = await f.s.saveMaster({
        entity: "product",
        values: { name: "Sample " + name, categoryId: matches[0].id },
      });
      const paint = ["Paint", "Paint Oil"].includes(name);
      const make = (packageSize: string, retail: number) =>
        f.s.saveMaster({
          entity: "variant",
          values: {
            productId: product.id,
            packageSize,
            unitId: units.find(
              (u) => u.symbol === (packageSize === "Pound" ? "kg" : "L"),
            )!.id,
            capacity: packageSize === "Gallon" ? 4 : 1,
            cost: 20,
            retail,
            wholesale: 25,
          },
        });
      await expect(make(paint ? "Bucket" : "Pound", 40)).rejects.toThrow(
        "Choose a package size",
      );
      const gallon = await make("Gallon", 100);
      const quarter = await make("Quarter", 30);
      await make(paint ? "Pound" : "Bucket", 50);
      await f.s.purchase({
        supplierId: f.supplier.id,
        status: "RECEIVED",
        items: [
          { variantId: gallon.id, quantity: 4, price: 20 },
          { variantId: quarter.id, quantity: 3, price: 20 },
        ],
        payment: { amount: 140, accountId: f.account.id },
      });
      const bill = await f.s.sale({
        mode: "Retail",
        items: [{ variantId: quarter.id, quantity: 1 }],
        payment: { amount: 30, accountId: f.account.id },
      });
      const view = await f.s.snapshot();
      expect(
        view.variants.find((v) => v.id === gallon.id)?.stock?.quantity,
      ).toBe(4000);
      expect(
        view.variants.find((v) => v.id === quarter.id)?.stock?.quantity,
      ).toBe(2000);
      expect(
        view.sales.find((v) => v.id === bill.id)?.items[0].description,
      ).toContain("Quarter");
    }
  });
  it("returns discounted credit sales, restores stock, and refunds only overpaid amounts", async () => {
    const f = await fixture();
    const sale = await f.sale(2, 100, 20);
    const item = await f.s.db.saleItem.findFirstOrThrow();
    await f.s.returnInvoice({
      type: "SALE",
      invoiceId: sale.id,
      reason: "Customer return",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 1 }],
    });
    let snap = await f.s.snapshot();
    expect(snap.sales[0].outstanding).toBe(4000);
    expect(snap.returns[0].refund).toBe(0);
    await f.s.returnInvoice({
      type: "SALE",
      invoiceId: sale.id,
      reason: "Remaining return",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 1 }],
    });
    snap = await f.s.snapshot();
    expect(snap.sales[0].outstanding).toBe(0);
    expect(snap.customers[0].balance).toBe(0);
    expect(snap.accounts[0].balance).toBe(0);
    expect(snap.variants[0].stock?.quantity).toBe(20000);
    await expect(
      f.s.returnInvoice({
        type: "SALE",
        invoiceId: sale.id,
        reason: "Over return",
        accountId: f.account.id,
        items: [{ itemId: item.id, quantity: 1 }],
      }),
    ).rejects.toThrow("exceeds");
  });
  it("keeps damaged customer returns out of saleable stock", async () => {
    const f = await fixture();
    const sale = await f.sale();
    const item = await f.s.db.saleItem.findFirstOrThrow();
    await f.s.returnInvoice({
      type: "SALE",
      invoiceId: sale.id,
      reason: "Damaged",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 1, damaged: true }],
    });
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(19000);
    expect((await f.s.snapshot()).movements[0].type).toBe("DAMAGE");
  });
  it("returns purchases with stock deduction and supplier refund", async () => {
    const f = await fixture(0);
    const p = await f.s.purchase({
      supplierId: f.supplier.id,
      items: [{ variantId: f.variant.id, quantity: 2, price: 100 }],
      payment: { amount: 200, accountId: f.account.id },
    });
    const i = await f.s.db.purchaseItem.findFirstOrThrow();
    await f.s.returnInvoice({
      type: "PURCHASE",
      invoiceId: p.id,
      reason: "Supplier return",
      accountId: f.account.id,
      items: [{ itemId: i.id, quantity: 1 }],
    });
    const s = await f.s.snapshot();
    expect(s.variants[0].stock?.quantity).toBe(1000);
    expect(s.accounts[0].balance).toBe(-10000);
    expect(s.suppliers[0].balance).toBe(0);
  });
  it("commits exchanges atomically and rolls back failed replacements", async () => {
    const f = await fixture(1);
    const sale = await f.sale();
    const item = await f.s.db.saleItem.findFirstOrThrow();
    await expect(
      f.s.exchange({
        return: {
          type: "SALE",
          invoiceId: sale.id,
          reason: "Exchange",
          accountId: f.account.id,
          items: [{ itemId: item.id, quantity: 1 }],
        },
        sale: {
          mode: "Retail",
          items: [{ variantId: f.variant.id, quantity: 2 }],
          payment: { amount: 300, accountId: f.account.id },
        },
      }),
    ).rejects.toThrow("Insufficient");
    expect(await f.s.db.return.count()).toBe(0);
    expect(await f.s.db.sale.count()).toBe(1);
    expect((await f.s.snapshot()).accounts[0].balance).toBe(15000);
  });
  it("calculates profit from revenue and COGS, excluding credit collections", async () => {
    const f = await fixture();
    const sale = await f.sale(2, 0);
    await f.s.payment({
      kind: "customer",
      partyId: f.customer.id,
      invoiceId: sale.id,
      amount: 100,
      accountId: f.account.id,
    });
    await f.s.expense({
      category: "Rent",
      description: "Test rent",
      amount: 20,
      accountId: f.account.id,
    });
    const r = await report(f.s, {
      name: "Net profit",
      from: "2020-01-01",
      to: "2099-12-31",
    });
    expect(r.rows.find((r) => r.Metric === "Gross profit")?.Amount).toBe(
      "PKR 100.00",
    );
    expect(r.rows.find((r) => r.Metric === "Net profit")?.Amount).toBe(
      "PKR 80.00",
    );
  });
  it("supports cash transfers and records daily variance once", async () => {
    const f = await fixture();
    await f.sale();
    const bank = await f.s.db.cashAccount.findFirstOrThrow({
      where: { type: "Bank" },
    });
    await f.s.transfer({
      fromId: f.account.id,
      toId: bank.id,
      amount: 50,
      description: "Deposit",
    });
    const close = await f.s.closing({ accountId: f.account.id, counted: 99 });
    expect(close.expected).toBe(10000);
    expect(close.variance).toBe(-100);
    await expect(
      f.s.closing({ accountId: f.account.id, counted: 99 }),
    ).rejects.toThrow();
  });
  it("allows only Admin to delete and restore history without repeating a partial return", async () => {
    const f = await fixture();
    const sale = await f.sale(3, 350);
    const item = await f.s.db.saleItem.findFirstOrThrow();
    await f.s.returnInvoice({
      type: "SALE",
      invoiceId: sale.id,
      reason: "Unused",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 1 }],
    });
    const key = { id: sale.id, number: sale.number };
    const admin = f.s.user!;
    for (const role of ["Cashier", "Manager"]) {
      f.s.user = { ...admin, role };
      for (const action of ["deleteSale", "restoreSale"])
        await expect(f.s.execute(action, key)).rejects.toThrow("administrator");
    }
    f.s.user = admin;
    const before = await f.s.snapshot();
    await f.s.execute("deleteSale", key);
    await expect(f.s.execute("deleteSale", key)).rejects.toThrow("changed");
    await f.s.db.$disconnect();
    f.s.db = await initialize(f.file, f.migrations);
    const after = await f.s.snapshot();
    expect(after.sales[0].deletedAt).toBeTruthy();
    expect(after.accounts[0].balance).toEqual(before.accounts[0].balance);
    expect(after.customers[0].balance).toEqual(before.customers[0].balance);
    expect(after.variants[0].stock).toEqual(before.variants[0].stock);
    expect(after.returns).toEqual(before.returns);
    await f.s.execute("restoreSale", key);
    expect((await f.s.snapshot()).sales[0].deletedAt).toBeNull();
    expect(
      await f.s.db.auditLog.count({
        where: { action: { in: ["DELETE_SALE", "RESTORE_SALE"] } },
      }),
    ).toBe(2);
  });
  it("enforces cashier permissions and redacts profit data", async () => {
    const f = await fixture();
    const role = await f.s.db.role.findUniqueOrThrow({
      where: { name: "Cashier" },
    });
    await f.s.saveMaster({
      entity: "user",
      values: {
        name: "Cashier",
        username: "cashier",
        password: "cashier-password",
        roleId: role.id,
      },
    });
    // Existing stores may still have the original cashier grants.
    for (const action of ["parties", "payment"])
      await f.s.db.permission.create({ data: { roleId: role.id, action } });
    await f.s.login({ username: "cashier", password: "cashier-password" });
    const view = await f.s.snapshot();
    expect(view.user?.permissions).toEqual(["sale"]);
    expect(view.users).toEqual([]);
    expect(view.sales).toEqual([]);
    await expect(f.s.payment({})).rejects.toThrow("permission");
    await expect(f.s.loan({})).rejects.toThrow("permission");
    await expect(
      f.s.saveMaster({ entity: "customer", values: { name: "Blocked" } }),
    ).rejects.toThrow("permission");
    await expect(f.s.adjustment({})).rejects.toThrow("permission");
    await expect(
      f.s.sale({
        mode: "Retail",
        discount: 1,
        items: [{ variantId: f.variant.id, quantity: 1 }],
        payment: { amount: 149, accountId: f.account.id },
      }),
    ).rejects.toThrow("permission");
    await expect(
      f.s.payment({
        kind: "supplier",
        partyId: f.supplier.id,
        amount: 1,
        accountId: f.account.id,
      }),
    ).rejects.toThrow("permission");
    await expect(
      report(f.s, {
        name: "Gross profit",
        from: "2020-01-01",
        to: "2099-12-31",
      }),
    ).rejects.toThrow("permission");
    expect((await f.s.snapshot()).variants[0].cost).toBe(0);
  });
  it("allows configured overrides only to authorized staff", async () => {
    const f = await fixture(0);
    await f.s.db.setting.update({
      where: { key: "allowNegativeStock" },
      data: { value: "true" },
    });
    await f.sale();
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(-1000);
  });
  it("generates every report, escaped invoices for all paper sizes, and valid Excel archives", async () => {
    const f = await fixture();
    await f.sale();
    for (const name of reportNames) {
      const r = await report(f.s, {
        name,
        from: "2020-01-01",
        to: "2099-12-31",
      });
      expect(Array.isArray(r.rows)).toBe(true);
    }
    for (const format of ["A4", "58", "80"]) {
      const html = await invoiceHtml(f.s, 1, format);
      expect(html).toContain("Test Store");
      expect(html).toContain("INV-");
      expect(html).toContain("150.00");
    }
    const archive = unzipSync(
      excelWorkbook([{ Name: "=DANGEROUS()", Value: "<test>&" }], "Test"),
    );
    expect(strFromU8(archive["xl/worksheets/sheet1.xml"])).toContain(
      "&lt;test&gt;&amp;",
    );
    expect(strFromU8(archive["xl/worksheets/sheet1.xml"])).not.toContain("<f>");
  });
  it("verifies backups, restores records, and requires sign-in after restoration", async () => {
    const f = await fixture();
    await f.sale();
    const back = await backup(f.s, path.join(f.directory, "backups"));
    expect(back.hash).toHaveLength(64);
    expect(await verifyBackup(back.path)).toContain("202612110001_initial");
    await f.sale();
    expect(await f.s.db.sale.count()).toBe(2);
    await restore(
      f.s,
      back.path,
      f.file,
      path.join(f.directory, "backups"),
      f.migrations,
    );
    expect(f.s.user).toBeNull();
    expect(await f.s.db.sale.count()).toBe(1);
    await writeFile(path.join(f.directory, "bad.db"), "invalid");
    await expect(
      verifyBackup(path.join(f.directory, "bad.db")),
    ).rejects.toThrow("not a SQLite");
  });
  it("revalues remaining weighted stock after a supplier return", async () => {
    const f = await fixture(10);
    const purchase = await f.s.purchase({
      supplierId: f.supplier.id,
      items: [{ variantId: f.variant.id, quantity: 10, price: 200 }],
      payment: { amount: 0 },
    });
    const item = await f.s.db.purchaseItem.findFirstOrThrow();
    await f.s.returnInvoice({
      type: "PURCHASE",
      invoiceId: purchase.id,
      reason: "Return new lot",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 10 }],
    });
    expect((await f.s.snapshot()).variants[0].cost).toBe(10000);
  });
  it("recognizes supplier return cost variances after blended stock has been sold", async () => {
    const f = await fixture(10);
    const purchase = await f.s.purchase({
      supplierId: f.supplier.id,
      items: [{ variantId: f.variant.id, quantity: 10, price: 200 }],
      payment: { amount: 0 },
    });
    await f.sale(15, 2250);
    const item = await f.s.db.purchaseItem.findFirstOrThrow();
    const returned = await f.s.returnInvoice({
      type: "PURCHASE",
      invoiceId: purchase.id,
      reason: "Return remaining",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 5 }],
    });
    expect(returned.total).toBe(100000);
    expect(returned.cogs).toBe(75000);
    const r = await report(f.s, {
      name: "Gross profit",
      from: "2020-01-01",
      to: "2099-12-31",
    });
    expect(r.rows.find((r) => r.Metric === "Gross profit")?.Amount).toBe(
      "PKR 250.00",
    );
  });
  it("brings earlier ledger and cash activity forward for a later reporting period", async () => {
    const f = await fixture();
    await f.sale(2, 100);
    await f.s.db.sale.updateMany({
      data: { createdAt: new Date("2020-01-01T12:00:00Z") },
    });
    await f.s.db.salePayment.updateMany({
      data: { createdAt: new Date("2020-01-01T12:00:00Z") },
    });
    await f.s.db.cashTransaction.updateMany({
      data: { createdAt: new Date("2020-01-01T12:00:00Z") },
    });
    const ledger = await report(f.s, {
      name: "Customer ledgers",
      from: "2021-01-01",
      to: "2021-12-31",
    });
    expect(ledger.rows[0].Balance).toBe("PKR 200.00");
    const cash = await report(f.s, {
      name: "Cashbook",
      from: "2021-01-01",
      to: "2021-12-31",
    });
    expect(cash.rows[0].Balance).toBe("PKR 100.00");
  });
  it("recovers the previous database after an interrupted restore swap", async () => {
    const f = await fixture();
    await f.sale();
    await f.s.db.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)");
    await f.s.db.$disconnect();
    const { rename } = await import("node:fs/promises");
    await rename(f.file, f.file + ".previous");
    f.s.db = await initialize(f.file, f.migrations);
    expect(await f.s.db.sale.count()).toBe(1);
  });
  it("reverses customer payments without changing sales revenue or stock", async () => {
    const f = await fixture();
    const sale = await f.sale(2, 100);
    const payment = await f.s.db.salePayment.findFirstOrThrow();
    const correction = await f.s.reverse({
      kind: "customer",
      id: payment.id,
      reason: "Collection entered twice",
    });
    const snap = await f.s.snapshot();
    expect(snap.sales).toHaveLength(1);
    expect(snap.sales[0]).toMatchObject({ total: 30000, outstanding: 30000 });
    expect(snap.accounts[0].balance).toBe(0);
    expect(snap.variants[0].stock?.quantity).toBe(18000);
    expect(
      await f.s.db.salePayment.findUnique({ where: { id: payment.id } }),
    ).toMatchObject({ amount: 10000 });
    expect(snap.reversals[0]).toMatchObject({
      reference: correction.reference,
      originalId: payment.id,
      reason: "Collection entered twice",
    });
    const r = await report(f.s, {
      name: "Gross profit",
      from: "2020-01-01",
      to: "2099-12-31",
    });
    expect(r.rows.find((r) => r.Metric === "Gross profit")?.Amount).toBe(
      "PKR 100.00",
    );
  });
  it("restores supplier invoice debt and the paying account after a payment reversal", async () => {
    const f = await fixture();
    const purchase = await f.s.purchase({
      supplierId: f.supplier.id,
      items: [{ variantId: f.variant.id, quantity: 1, price: 100 }],
      payment: { amount: 100, accountId: f.account.id },
    });
    const payment = await f.s.db.purchasePayment.findFirstOrThrow();
    await f.s.execute("reverse", {
      kind: "supplier",
      id: payment.id,
      reason: "Payment not actually sent",
    });
    const snap = await f.s.snapshot();
    expect(snap.purchases[0].outstanding).toBe(10000);
    expect(snap.suppliers[0].balance).toBe(10000);
    expect(snap.accounts[0].balance).toBe(0);
    expect(snap.variants[0].stock?.quantity).toBe(21000);
    expect(snap.expenses).toHaveLength(0);
  });
  it("reverses opening-balance collections and permits a corrected settlement", async () => {
    const f = await fixture();
    const c = await f.s.saveMaster({
      entity: "customer",
      values: { name: "Opening debt", openingBalance: 100, creditLimit: 500 },
    });
    await f.s.payment({
      kind: "customer",
      partyId: c.id,
      amount: 100,
      accountId: f.account.id,
    });
    const payment = await f.s.db.salePayment.findFirstOrThrow();
    await f.s.execute("reverse", {
      kind: "customer",
      id: payment.id,
      reason: "Incorrect collection",
    });
    expect(await f.s.partyBalance(f.s.db, "customer", c.id)).toBe(10000);
    await f.s.payment({
      kind: "customer",
      partyId: c.id,
      amount: 50,
      accountId: f.account.id,
    });
    expect(await f.s.partyBalance(f.s.db, "customer", c.id)).toBe(5000);
  });
  it("preserves original expenses and offsets profit and cash once", async () => {
    const f = await fixture();
    await f.sale();
    const expense = await f.s.expense({
      category: "Rent",
      description: "Entered in error",
      amount: 20,
      accountId: f.account.id,
    });
    const correction = await f.s.reverse({
      kind: "expense",
      id: expense.id,
      reason: "Wrong expense",
    });
    const snap = await f.s.snapshot();
    expect(snap.expenses.map((e) => e.amount)).toEqual([-2000, 2000]);
    expect(snap.accounts[0].balance).toBe(15000);
    await expect(
      f.s.execute("reverse", {
        kind: "expense",
        id: expense.id,
        reason: "Again",
      }),
    ).rejects.toThrow("already been reversed");
    await expect(
      f.s.execute("reverse", {
        kind: "expense",
        id: correction.reversalId,
        reason: "Reverse a reversal",
      }),
    ).rejects.toThrow("cannot themselves");
    expect(await f.s.db.expense.count()).toBe(2);
    expect(await f.s.db.financialReversal.count()).toBe(1);
    const r = await report(f.s, {
      name: "Net profit",
      from: "2020-01-01",
      to: "2099-12-31",
    });
    expect(r.rows.find((r) => r.Metric === "Net profit")?.Amount).toBe(
      "PKR 50.00",
    );
    expect(
      await f.s.db.auditLog.count({ where: { action: "FINANCIAL_REVERSAL" } }),
    ).toBe(1);
  });
  it("denies cashier reversals and requires a recorded reason", async () => {
    const f = await fixture();
    const expense = await f.s.expense({
      category: "Rent",
      description: "Test",
      amount: 20,
      accountId: f.account.id,
    });
    await expect(
      f.s.execute("reverse", { kind: "expense", id: expense.id, reason: " " }),
    ).rejects.toThrow();
    const role = await f.s.db.role.findUniqueOrThrow({
      where: { name: "Cashier" },
    });
    await f.s.saveMaster({
      entity: "user",
      values: {
        name: "Cashier",
        username: "cashier",
        password: "cashier-password",
        roleId: role.id,
      },
    });
    await f.s.login({ username: "cashier", password: "cashier-password" });
    await expect(
      f.s.execute("reverse", {
        kind: "expense",
        id: expense.id,
        reason: "Not authorized",
      }),
    ).rejects.toThrow("permission");
    expect(await f.s.db.financialReversal.count()).toBe(0);
  });
  it("rejects reversing refunded payments and anonymous walk-in payments", async () => {
    const f = await fixture();
    const sale = await f.sale();
    const item = await f.s.db.saleItem.findFirstOrThrow();
    const payment = await f.s.db.salePayment.findFirstOrThrow();
    await f.s.returnInvoice({
      type: "SALE",
      invoiceId: sale.id,
      accountId: f.account.id,
      reason: "Returned",
      items: [{ itemId: item.id, quantity: 1 }],
    });
    await expect(
      f.s.execute("reverse", {
        kind: "customer",
        id: payment.id,
        reason: "Already refunded",
      }),
    ).rejects.toThrow("funded a refund");
    await f.s.sale({
      mode: "Retail",
      items: [{ variantId: f.variant.id, quantity: 1 }],
      payment: { amount: 150, accountId: f.account.id },
    });
    const walkin = await f.s.db.salePayment.findFirstOrThrow({
      where: { customerId: null },
    });
    await expect(
      f.s.execute("reverse", {
        kind: "customer",
        id: walkin.id,
        reason: "Anonymous debt",
      }),
    ).rejects.toThrow("Walk-in");
  });
  it("rolls back the contra entry and reversal link if the cashbook write fails", async () => {
    const f = await fixture();
    const expense = await f.s.expense({
      category: "Rent",
      description: "Test",
      amount: 20,
      accountId: f.account.id,
    });
    f.s.cash = async () => {
      throw new Error("Cash write failed");
    };
    await expect(
      f.s.execute("reverse", {
        kind: "expense",
        id: expense.id,
        reason: "Correction",
      }),
    ).rejects.toThrow("Cash write failed");
    expect(await f.s.db.expense.count()).toBe(1);
    expect(await f.s.db.financialReversal.count()).toBe(0);
    expect(await f.s.db.cashTransaction.count()).toBe(1);
  });
  async function legacyBackup(f: Awaited<ReturnType<typeof fixture>>) {
    const { copyFile } = await import("node:fs/promises");
    const { openDatabase } = await import("../electron/database");
    const back = await backup(f.s, path.join(f.directory, "backups"));
    const file = path.join(f.directory, "legacy.db");
    await copyFile(back.path, file);
    const legacy = openDatabase(file);
    try {
      await legacy.$executeRawUnsafe("ALTER TABLE sales DROP COLUMN deletedAt");
      await legacy.$executeRawUnsafe(
        "ALTER TABLE suppliers DROP COLUMN brandId",
      );
      await legacy.$executeRawUnsafe(
        "ALTER TABLE categories DROP COLUMN image",
      );
      await legacy.$executeRawUnsafe("DROP TABLE loan_entries");
      await legacy.$executeRawUnsafe("DROP TABLE customer_order_items");
      await legacy.$executeRawUnsafe("DROP TABLE customer_orders");
      await legacy.$executeRawUnsafe("DROP TABLE financial_reversals");
      await legacy.$executeRawUnsafe(
        "DELETE FROM _app_migrations WHERE name > '202612110001_initial'",
      );
    } finally {
      await legacy.$disconnect();
    }
    return file;
  }
  it("upgrades a version 1.0 backup before signing the restored store in", async () => {
    const f = await fixture();
    await f.sale();
    const legacy = await legacyBackup(f);
    await f.sale();
    await restore(
      f.s,
      legacy,
      f.file,
      path.join(f.directory, "backups"),
      f.migrations,
    );
    expect(f.s.user).toBeNull();
    expect(await f.s.db.sale.count()).toBe(1);
    expect(await f.s.db.financialReversal.count()).toBe(0);
    await f.s.login({ username: "admin", password: "testing-secret-123" });
    const payment = await f.s.db.salePayment.findFirstOrThrow();
    await f.s.execute("reverse", {
      kind: "customer",
      id: payment.id,
      reason: "After upgrade",
    });
    expect((await f.s.snapshot()).sales[0].outstanding).toBe(15000);
  });
  it("rolls back a restore and keeps the current store when backup migration fails", async () => {
    const f = await fixture();
    await f.sale();
    const legacy = await legacyBackup(f);
    await f.sale();
    const bad = path.join(f.directory, "broken-migrations");
    const { cp } = await import("node:fs/promises");
    await cp(f.migrations, bad, { recursive: true });
    await writeFile(
      path.join(bad, "202612120001_financial_reversals/migration.sql"),
      "INVALID SQL",
    );
    await expect(
      restore(f.s, legacy, f.file, path.join(f.directory, "backups"), bad),
    ).rejects.toThrow();
    expect(await f.s.db.sale.count()).toBe(2);
    expect(f.s.user?.role).toBe("Admin");
    expect(await f.s.db.financialReversal.count()).toBe(0);
  });
  it("rejects a backup from a newer schema without changing active records", async () => {
    const f = await fixture();
    await f.sale();
    const back = await backup(f.s, path.join(f.directory, "backups"));
    const { openDatabase } = await import("../electron/database");
    const candidate = openDatabase(back.path);
    await candidate.$executeRawUnsafe(
      "INSERT INTO _app_migrations (name,applied_at) VALUES ('209901010001_future','2099-01-01')",
    );
    await candidate.$disconnect();
    await expect(
      restore(
        f.s,
        back.path,
        f.file,
        path.join(f.directory, "backups"),
        f.migrations,
      ),
    ).rejects.toThrow("newer than or incompatible");
    expect(await f.s.db.sale.count()).toBe(1);
  });
});
