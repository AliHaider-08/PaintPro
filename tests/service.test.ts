import {compatiblePackUnits,categorySizes,convertedQuantity,packDefaults,fixedSizes} from "../electron/category-sizes";
import { gramsForAmount, previewAmount, stockValue, totalStockValue } from "../electron/return-values";
import { privacyRange } from "../src/privacy-range";
import { storeCategories } from "../electron/store-categories";
import { describe, it, expect, afterEach } from "vitest";
import { initialize } from "../electron/database";
import { StoreService } from "../electron/service";
import { backup, restore, verifyBackup, publishRecovery, matchesSnapshot, pruneBackups } from "../electron/backups";
import { report, reportNames } from "../electron/reports";
import { invoiceHtml, purchaseBillHtml, estimateHtml } from "../electron/printing";
import { excelWorkbook } from "../electron/excel";
import { unzipSync, strFromU8 } from "fflate";
import path from "node:path";
import { mkdir, mkdtemp, realpath, rm, writeFile, readFile, readdir } from "node:fs/promises";
const services: StoreService[] = [];
const testRoot = path.resolve("test-results");
const testDirectories: string[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map((s) => s.db.$disconnect()));
  for (const directory of testDirectories.splice(0)) {
    const target = await realpath(directory);
    if (path.dirname(target) !== testRoot || target !== directory)
      throw new Error("Unexpected test directory");
    await rm(target, { recursive: true, maxRetries: 5 });
  }
});
async function emptyStore() {
  await mkdir(testRoot, { recursive: true });
  if (await realpath(testRoot) !== testRoot)
    throw new Error("Unexpected test root");
  const directory = await mkdtemp(path.join(testRoot, "unit-"));
  testDirectories.push(directory);
  const file = path.join(directory, "test.db");
  const migrations = path.resolve("prisma/migrations");
  const s = new StoreService(await initialize(file, migrations));
  services.push(s);
  return { s, directory, file, migrations };
}
async function fixture(stock = 20) {
  const { s, directory, file, migrations } = await emptyStore();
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
      values: { name: "Test Customer" },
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
  it("starts in first-time setup with no demo accounts, stock or transactions", async () => {
    const { s } = await emptyStore();
    expect(await s.status()).toMatchObject({ setup: true, user: null });
    expect(await s.db.user.count()).toBe(0);
    expect(await s.db.customer.count()).toBe(0);
    expect(await s.db.supplier.count()).toBe(0);
    expect(await s.db.product.count()).toBe(0);
    expect(await s.db.stockMovement.count()).toBe(0);
    expect(await s.db.purchase.count()).toBe(0);
    expect(await s.db.sale.count()).toBe(0);
    expect(await s.db.loanEntry.count()).toBe(0);
    expect(await s.db.cashTransaction.count()).toBe(0);
  });
  it("keeps compact balances and targeted histories equivalent to the full snapshot", async () => {
    const f = await fixture();
    const first = await f.sale(2, 100);
    for (let i=0;i<12;i++) await f.sale();
    const product = await f.s.db.saleItem.findFirstOrThrow({where:{saleId:first.id}});
    await f.s.db.sale.update({where:{id:first.id},data:{createdAt:new Date("2020-01-01T12:00:00Z")}});
    const credit = await f.s.returnInvoice({
      type:"SALE", invoiceId:first.id, reason:"Partial return", accountId:f.account.id,
      items:[{itemId:product.id,quantity:1}],
    });
    await f.s.purchase({supplierId:f.supplier.id,items:[{variantId:f.variant.id,quantity:2,price:90}],
      payment:{amount:100,accountId:f.account.id}});
    const full = await f.s.snapshot();
    const compact = await f.s.snapshot(true);
    expect(compact.sales).toHaveLength(5);
    expect(compact.movements).toHaveLength(0);
    expect(compact.customers[0].balance).toBe(full.customers[0].balance);
    expect(compact.suppliers[0].balance).toBe(full.suppliers[0].balance);
    for(const kind of ["sale","purchase"]){
      const bills = kind==="sale" ? full.sales : full.purchases;
      const history:any = await f.s.history({kind});
      const index = history[kind+"s"];
      expect(index.map(b=>b.outstanding)).toEqual(bills.map(b=>b.outstanding));
      expect(index[0].payments).toBeUndefined();
      const detail:any = await f.s.history({kind,id:bills[0].id});
      expect(detail.selectedInvoice).toEqual(bills[0]);
      if (kind==="sale") expect(index.at(-1).items[0].returned).toBe(1000);
    }
    const statement:any = await f.s.history({kind:"customer",id:f.customer.id});
    expect(statement.sales).toEqual(full.sales);
    expect(statement.party.payments).toHaveLength(13);
    const start:any = await f.s.history({kind:"salesPage"});
    const end:any = await f.s.history({kind:"salesPage",page:1});
    expect(start.sales).toHaveLength(12);
    expect(end.sales.map(s=>s.id)).toEqual([first.id]);
    expect(start.salesPage).toMatchObject({
      count:13, page:0, total:195000,
      due:full.sales.reduce((sum,sale)=>sum+sale.outstanding,0),
    });
    expect(end.salesPage).toEqual({...start.salesPage,page:1});
    expect(statement.returns[0].id).toBe(credit.id);
    const today = new Date().toLocaleDateString("en-CA");
    for (const name of ["Daily sales","Retail sales","Product-wise sales"]) {
      const daily = await report(f.s,{name,from:today,to:today});
      expect(daily.rows[0]).toMatchObject({Returns:"PKR 150.00","Net sales":"PKR 1650.00"});
    }
    f.s.user = {...f.s.user,role:"Cashier",permissions:["sale"]};
    await expect(f.s.history({kind:"sale"})).rejects.toThrow(/permission/);
    expect((await f.s.snapshot(true)).sales).toHaveLength(0);
  });
  it("catalog deletion removes unused packs and empty categories only for admins", async () => {
    const { s, variant } = await fixture(0);
    const { products: [product], categories } = await s.snapshot();
    const category = categories.find(c => c.id === product.categoryId)!;
    const remove = (entity: string, row: typeof product | typeof category) =>
      s.execute("deleteCatalogItem", { entity, id: row.id, name: row.name });
    await expect(remove("category", category)).rejects.toThrow(/Move all products/);
    const admin = s.user;
    s.user = { ...admin, role: "Cashier", permissions: ["catalog"] };
    await expect(remove("product", product)).rejects.toThrow(/administrator/);
    s.user = admin;
    await expect(remove("product", { ...product, name: "Stale" })).rejects.toThrow(/changed/);
    await remove("product", product);
    await remove("category", category);
    expect(await s.db.productVariant.findUnique({ where: { id: variant.id } })).toBeNull();
    expect(await s.db.auditLog.count({ where: { action: { in: ["DELETE_CATEGORY", "DELETE_PRODUCT"] } } })).toBe(2);
  });
  it("catalog deletion protects stock and historical sales after sellout", async () => {
    const { s, sale } = await fixture(1);
    const [product] = (await s.snapshot()).products;
    const remove = () => s.execute("deleteCatalogItem", {entity:"product", id:product.id, name:product.name});
    await expect(remove()).rejects.toThrow(/stock/);
    await sale();
    await expect(remove()).rejects.toThrow(/linked records/);
    expect((await s.snapshot()).sales).toHaveLength(1);
  });
  it("posts purchase Udhaar only to the selected supplier and adds stock once", async () => {
    const {s, supplier, variant, account} = await fixture(0);
    const selected = await s.saveMaster({entity:"supplier", values:{name:"Second Supplier"}});
    const bill = await s.purchase({
      supplierId:selected.id, terms:"Udhaar", payment:{amount:0},
      items:[{variantId:variant.id,quantity:4,price:250}],
    });
    const verify = async (due:number) => {
      const snapshot = await s.snapshot();
      expect(snapshot.suppliers.find(p => p.id === supplier.id)?.balance).toBe(0);
      expect(snapshot.suppliers.find(p => p.id === selected.id)).toMatchObject({balance:due,loanBalance:0});
      expect(snapshot.purchases[0]).toMatchObject({supplierId:selected.id,outstanding:due});
      expect(snapshot.variants[0].stock?.quantity).toBe(4000);
      const ledger = await report(s,{name:"Supplier ledgers",from:"2020-01-01",to:"2099-12-31"});
      expect(ledger.rows.filter(row=>row.Reference===bill.number).map(row=>row.Party)).toEqual(["Second Supplier"]);
      expect(ledger.rows.filter(row=>row.Party==="Second Supplier").at(-1)?.Balance).toBe("PKR "+(due/100).toFixed(2));
    };
    await verify(100000);
    expect(await s.db.cashTransaction.count()).toBe(0);
    await s.payment({kind:"supplier",partyId:selected.id,invoiceId:bill.id,amount:300,accountId:account.id});
    await verify(70000);
  });
  it("purchase terms reconcile cash, full Udhaar and partial supplier debt", async () => {
    const { s, supplier, variant, account } = await fixture(0);
    const buy = (terms: string, amount: number) => s.purchase({
      terms, supplierId: supplier.id, items: [{variantId: variant.id, quantity: 2, price: 500}],
      discount: 125, charges: 25, payment: { amount, accountId: account.id },
    });
    await expect(buy("Cash", 0)).rejects.toThrow(/full payment/);
    await expect(buy("Udhaar", 900)).rejects.toThrow(/remaining supplier/);
    await buy("Cash", 900);
    const balance = async () => (await s.snapshot()).suppliers[0].balance;
    expect(await balance()).toBe(0);
    await buy("Udhaar", 0);
    expect(await balance()).toBe(90000);
    await buy("Udhaar", 500);
    expect(await balance()).toBe(130000);
    expect(await s.db.purchasePayment.count()).toBe(2);
    expect((await s.snapshot()).variants[0].stock?.quantity).toBe(6000);
  });
  it("protects variant ownership, valuation and opening stock during edits", async () => {
    const { s, product, variant, unit } = await fixture();
    const other = await s.saveMaster({entity:"product", values:{name:"Other paint"}});
    const edit = (patch: object) => s.saveMaster({entity:"variant", values:{
      id:variant.id, productId:product.id, packageSize:"1 liter", unitId:unit.id,
      capacity:1, cost:100, retail:160, wholesale:130, ...patch
    }});
    await expect(edit({productId:other.id})).rejects.toThrow(/another product/);
    await expect(edit({cost:30})).rejects.toThrow(/calculated/);
    await expect(edit({capacity:3})).rejects.toThrow(/capacity/);
    await expect(edit({openingStock:30})).rejects.toThrow(/Adjustments/);
    await edit({});
    expect((await s.snapshot()).variants[0]).toMatchObject({productId:product.id, cost:10000, retail:16000, stock:{quantity:20000}});
    for (const entity of ["category","brand"])
      await expect(s.saveMaster({entity,values:{name:" TEST   "+entity}})).rejects.toThrow(/already exists/);
  });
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
        packageSize: "20 liter Balti",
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
  it("uses the pack selling price for Normal and lower saved prices for Shop", async () => {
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
    await f.sale(1, 150);
    expect((await f.s.snapshot()).sales[0].total).toBe(15000);
    await f.s.sale({
      mode: "Wholesale", customerId: f.customer.id, expectedSubtotal: 12000,
      items: [{ variantId: f.variant.id, quantity: 1 }],
      payment: { amount: 120, accountId: f.account.id },
    });
    expect((await f.s.snapshot()).sales[0].total).toBe(12000);
  });
  it("lets the admin charge 115 instead of 120 on one shop bill even for a legacy pack", async () => {
    const { s, variant, account, sale } = await fixture();
    const variantId = variant.id;
    await s.db.productVariant.update({
      where: { id: variantId }, data: { retail: 12000, wholesale: 12000 },
    });
    const shop = (unitPriceCents?: number) => s.sale({
      mode: "Wholesale", items: [{ variantId, quantity: 1, unitPriceCents }],
      payment: { amount: 115, accountId: account.id },
    });
    for (const invalid of [undefined, 12000, 12001]) {
      await expect(shop(invalid)).rejects.toThrow("below the normal price");
    }
    const discounted = await shop(11500);
    const regular = await sale(1, 120);
    expect(await s.db.sale.findUnique({ where: { id: discounted.id } })).toMatchObject({
      mode: "Wholesale", total: 11500, cogs: 10000,
    });
    expect(await s.db.sale.findUnique({ where: { id: regular.id } })).toMatchObject({
      mode: "Retail", total: 12000, cogs: 10000,
    });
    expect((await s.snapshot()).variants[0]).toMatchObject({
      retail: 12000, wholesale: 12000, stock: { quantity: 18000 },
    });
  });
  it("bills a shop's negotiated price once and uses it for Udhaar, returns and reporting", async () => {
    const { s, customer, variant, account, sale } = await fixture();
    const customerId = customer.id, variantId = variant.id;
    await s.saveMaster({
      entity: "customerPrice", values: { customerId, variantId, price: 120 },
    });
    const bill = await s.sale({
      mode: "Wholesale", customerId, expectedSubtotal: 25110, discount: 1.10,
      items: [{ variantId, quantity: 2, unitPriceCents: 12555 }],
      payment: { amount: 100, accountId: account.id },
    });
    const line = await s.db.saleItem.findFirstOrThrow({ where: { saleId: bill.id } });
    expect(line).toMatchObject({ price: 12555, total: 25110, totalCost: 20000 });
    expect((await s.snapshot()).sales[0]).toMatchObject({
      mode: "Wholesale", subtotal: 25110, total: 25000, outstanding: 15000,
    });
    expect(await invoiceHtml(s, bill.id, "A5")).toContain("PKR 125.55");
    await s.returnInvoice({
      type: "SALE", invoiceId: bill.id, reason: "One pack returned",
      items: [{ itemId: line.id, quantity: 1 }], accountId: account.id,
    });
    const view = await s.snapshot();
    expect(view.customers[0].balance).toBe(2500);
    expect(view.variants[0]).toMatchObject({ retail: 15000, wholesale: 13000, stock: { quantity: 19000 } });
    const today = new Date().toLocaleDateString("en-CA");
    const sales = await report(s, { name: "Wholesale sales", from: today, to: today });
    expect(sales.rows[0]).toMatchObject({ Returns: "PKR 125.00", "Net sales": "PKR 125.00" });
    const next = await sale(1, 150);
    expect(await s.db.sale.findUnique({ where: { id: next.id } })).toMatchObject({
      mode: "Retail", total: 15000,
    });
  });
  it("keeps shop rates independent and requires an agreed price for an unpriced pack", async () => {
    const { s, product, variant, unit, account } = await fixture();
    const pack = await s.saveMaster({
      entity: "variant",
      values: {
        productId: product.id, unitId: unit.id, packageSize: "2 liters",
        capacity: 2, cost: 200, retail: 290, wholesale: 0, openingStock: 5,
      },
    });
    await expect(s.sale({
      mode: "Wholesale", items: [{ variantId: pack.id, quantity: 1 }],
      payment: { amount: 290, accountId: account.id },
    })).rejects.toThrow("below the normal price");
    const bill = await s.sale({
      mode: "Wholesale",
      items: [
        { variantId: variant.id, quantity: 1.5, unitPriceCents: 12001 },
        { variantId: pack.id, quantity: 2, unitPriceCents: 27000 },
      ],
      expectedSubtotal: 72002, payment: { amount: 720.02, accountId: account.id },
    });
    const lines = await s.db.saleItem.findMany({ where: { saleId: bill.id }, orderBy: { id: "asc" } });
    expect(lines).toMatchObject([
      { variantId: variant.id, price: 12001, total: 18002 },
      { variantId: pack.id, price: 27000, total: 54000 },
    ]);
  });
  it("rejects unauthorized or invalid shop prices before posting anything", async () => {
    const { s, variant, account } = await fixture();
    const item = { variantId: variant.id, quantity: 1 };
    const payload = {
      mode: "Wholesale", items: [{ ...item, unitPriceCents: 10500 }],
      payment: { amount: 105, accountId: account.id },
    };
    await expect(s.sale({ ...payload, mode: "Retail" })).rejects.toThrow("only available for shop sales");
    await expect(s.estimate({ items: payload.items, prices: [10500] })).rejects.toThrow("only available for shop sales");
    for (const unitPriceCents of [0, -1, 12.5, 2147483648, null, "10500"]) {
      await expect(s.sale({ ...payload, items: [{ ...item, unitPriceCents }] })).rejects.toThrow();
    }
    await expect(s.sale({ ...payload, expectedSubtotal: 13000 })).rejects.toThrow("Prices changed");
    s.user = { ...s.user, role: "Cashier", permissions: ["sale"] };
    await expect(s.sale(payload)).rejects.toThrow("permission");
    expect(await s.db.sale.count()).toBe(0);
    expect(await s.db.cashTransaction.count()).toBe(0);
    expect((await s.snapshot()).variants[0].stock?.quantity).toBe(20000);
  });
  it("rejects negative stock and rolls back every financial change", async () => {
    const f = await fixture(1);
    await expect(f.sale(2, 300)).rejects.toThrow("Insufficient stock");
    expect(await f.s.db.sale.count()).toBe(0);
    expect(await f.s.db.cashTransaction.count()).toBe(0);
    expect((await f.s.snapshot()).variants[0].stock?.quantity).toBe(1000);
  });
  it("allows Udhaar without a credit limit but disallows anonymous credit", async () => {
    const f = await fixture(100);
    await f.sale(40, 0);
    expect((await f.s.snapshot()).customers.find(c => c.id === f.customer.id)?.balance).toBe(600000);
    await f.s.db.customer.update({where:{id:f.customer.id},data:{creditLimit:100}});
    await f.sale(1, 50);
    expect((await f.s.snapshot()).customers.find(c => c.id === f.customer.id)?.balance).toBe(610000);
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
  it("converts only exact pack quantities within the database range", () => {
    expect(convertedQuantity(1000,4000,1000)).toBe(4000);
    expect(convertedQuantity(1,1,2)).toBe(0);
    expect(convertedQuantity(1000,1000,3000)).toBe(0);
    expect(convertedQuantity(2147483647,2147483647,2147483647)).toBe(2147483647);
    expect(convertedQuantity(2147483647,2,1)).toBe(0);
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
    await expect(f.s.adjustment({
      variantId: v.id, quantity: -0.0015, kind: "DAMAGE", reason: "Too precise",
    })).rejects.toThrow("three decimal places");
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
    expect(names.slice(0, storeCategories.length)).toEqual(storeCategories);
    for (const retired of ["Brushes, Rollers & Tools", "Red Oxide Primer", "Synthetic Varnish"])
      expect(names).not.toContain(retired);
    expect(names).toContain("Test Category");
    expect(names).not.toContain("Sheet");
    expect(names).not.toContain("Wall Putty");
    expect(names).not.toContain("Primers & Sealers");
    for (const oldName of ["Primer", "Primer Interior", "Primer Exterior"])
      expect(names).not.toContain(oldName);
    expect(names).toContain("WetherSheet");
    expect(fixedSizes("WetherSheet")).toEqual(["Balti", "Gallon", "Quarter"]);
    expect(names).not.toContain("Sunehri");
    const grams = [100, 500, 1000];
    expect(fixedSizes("Sunyre")).toEqual(grams.map(g => g + " g"));
    expect(categorySizes("Sunyre").map(size => packDefaults(size))).toEqual(
      grams.map(g => ({ symbol: "kg", capacity: g / 1000, measured: true })),
    );
    for (const [name, sizes] of Object.entries({
      "Metallic Finish": ["Quarter", "Gallon"],
      "Matt Finish": ["Quarter", "Gallon"],
      "Aluminium Paint": ["Pound", "Quarter"],
      "Sealer": ["Gallon", "Quarter"],
      "Wall Sealer": ["Gallon", "Quarter"],
      Gilo: ["1000 g", "500 g", "100 g"],
      Neel: ["1 kg"],
      Chuna: ["1 kg"],
      "Patta Regmal": ["1 ft"],
      "Waterproof Regmal": ["Piece"],
      Turpentine: ["Small", "Medium", "Large"],
      Roller: ["Piece"],
      "Roll Buff": ["Piece"],
      "Chonnatube": ["Piece"],
      "Stick Roller": ["3 m", "4 m"],
      "Paint Spray": ["250 ml", "300 ml", "400 ml", "450 ml"],
      Thinners: ["Quarter", "Gallon"],
      "Lacquer": ["Quarter", "Gallon"],
      "Undercoat Primer": ["Quarter", "Gallon"],
      "Red Ox": ["Gallon", "Quarter"],
      "Paint Remover": ["Quarter", "Gallon"],
      "Interior Primer": ["Gallon", "Quarter", "Balti"],
      "Interior Wall Putty": ["Quarter", "Gallon", "Balti"],
      "Exterior Wall Putty": ["Quarter", "Gallon", "Balti"],
      "Exterior Primer": ["Gallon", "Quarter", "Balti"],
      "Aqua Stainmree": ["Gallon", "Quarter"],
      "SUNRISE Flexi Coat Paint": ["Gallon", "Balti"],
      "Varnish": ["Quarter", "Gallon", "Pound"],
      "Polyurethane Varnish": ["Quarter"],
    })) {
      expect(names.filter(n => n === name)).toHaveLength(1);
      expect(categorySizes(name)).toEqual(sizes);
      expect(fixedSizes(name)).toEqual(sizes);
    }
    expect(names).not.toContain("Thinners & Solvents");
    expect(fixedSizes("Thinners & Solvents")).toEqual(["Quarter", "Gallon"]);
    expect(names).not.toContain("Oil");
    expect(names).not.toContain("Spray Paint");
    expect(new Set(names.map((name) => name.toLowerCase())).size).toBe(
      names.length,
    );
  });
  it("quotes current rates without posting a sale, reserving stock or writing ledger entries", async()=>{
    const {s,customer,variant}=await fixture(0);
    await s.db.customerPrice.create({data:{customerId:customer.id,variantId:variant.id,price:12500}});
    const before=await s.snapshot();
    const cart={items:[{variantId:variant.id,quantity:2.5}],prices:[15000],name:"Walk-in <Buyer>",discount:25};
    const quote=await s.estimate(cart);
    expect(quote).toMatchObject({subtotal:37500,discount:2500,total:35000});
    expect(quote.items[0]).not.toHaveProperty("cost");
    for(const format of ["A4","A5","58","80"]){
      const doc=estimateHtml(quote,await s.settings(),"EST-TEST",new Date(),format);
      expect(doc).toContain("ESTIMATE · EST-TEST");
      expect(doc).toContain("Walk-in &lt;Buyer&gt;");
      expect(doc).toContain("PKR 350.00");
      expect(doc).not.toContain("Outstanding");
    }
    await expect(s.estimate({...cart,customerId:customer.id})).rejects.toThrow("Prices changed");
    const special=await s.estimate({...cart,customerId:customer.id,prices:[12500]});
    expect(special).toMatchObject({customer:"Test Customer",total:28750});
    await expect(s.estimate({...cart,discount:400})).rejects.toThrow("Discount exceeds");
    await expect(s.estimate({...cart,payment:{amount:1}})).rejects.toThrow();
    expect(await s.snapshot()).toEqual(before);
  });
  it("prints purchase totals, part payments and pending orders separately",async()=>{
    const {s,supplier,variant,account}=await fixture();
    await s.db.supplier.update({where:{id:supplier.id}, data:{name:"A & B <Store>"}});
    const values={supplierId:supplier.id,items:[{variantId:variant.id,quantity:3,price:100}],discount:5,charges:2};
    const bill=await s.purchase({...values,terms:"Udhaar",payment:{amount:100,accountId:account.id}});
    const order=await s.purchase({...values,status:"ORDERED",payment:{amount:0}});
    for(const size of ["A4","A5","58","80"]){
      const html=await purchaseBillHtml(s,bill.id,size);
      expect(html).toContain("Purchase bill · "+bill.number);
      expect(html).toContain("A &amp; B &lt;Store&gt;");
      expect(html).toContain("PKR 297.00");
      expect(html).toContain("PKR 197.00");
      expect(html).toContain("Test Paint");
      const pending=await purchaseBillHtml(s,order.id,size);
      expect(pending).toContain("Purchase order · "+order.number);
      expect(pending).not.toContain("Outstanding");
    }
  });
  it("buys and sells every category size with independent stock", async () => {
    const {s, supplier, account} = await fixture();
    const units = await s.db.unit.findMany();
    const categories = await s.db.category.findMany();
    const ids = new Set<number>();
    for (const category of categories) {
      const sizes = category.name === "Test Category" ? ["Custom box"] : categorySizes(category.name);
      expect(sizes.length, category.name).toBeGreaterThan(0);
      const packs = sizes.map(packageSize => {
        const defaults = packDefaults(packageSize, category.name);
        const symbol = defaults.symbol.toLowerCase();
        if (packageSize === "Balti") expect(symbol).toBe("balti");
        const unit = units.find(u => u.symbol.toLowerCase() === symbol);
        expect(unit, category.name + " " + packageSize).toBeDefined();
        return {packageSize, unitId:unit!.id, capacity:defaults.capacity || 1, quantity:3, cost:10, retail:20};
      });
      const values = {categoryId:category.id, name:"QA "+category.name, packs};
      const result = await s.saveMaster({entity:"purchaseProduct",values}) as {id:number;lines:{variantId:number;quantity:number;price:number}[]};
      expect(result.lines, category.name).toHaveLength(sizes.length);
      const received = await s.purchase({supplierId:supplier.id, items:result.lines, payment:{amount:0}});
      const purchased = await s.db.purchase.findUniqueOrThrow({where:{id:received.id}});
      expect(purchased.total, category.name).toBe(3000 * sizes.length);
      const items = result.lines.map(({variantId}) => ({variantId, quantity:1}));
      const bill = await s.sale({mode:"Retail",items,payment:{amount:20*items.length,accountId:account.id}});
      const posted = await s.db.sale.findUniqueOrThrow({where:{id:bill.id},include:{items:true}});
      expect(posted.total, category.name).toBe(2000 * sizes.length);
      expect(posted.cogs, category.name).toBe(1000 * sizes.length);
      expect(posted.items, category.name).toHaveLength(sizes.length);
      for (const line of posted.items) {
        expect(line, category.name).toMatchObject({quantity:1000,price:2000,total:2000,totalCost:1000});
      }
      for (const {variantId} of items) {
        expect(ids.has(variantId), category.name).toBe(false);
        ids.add(variantId);
      }
    }
    expect(await s.db.stockBalance.count({where:{variantId:{in:[...ids]},quantity:2000}})).toBe(ids.size);
    console.log("Categories tested:", categories.map(c=>c.name).join(", "), "Packs:", ids.size);
  }, 60000);
  it("renames Sunehri to Sunyre without changing product links or stock", async () => {
    const f = await fixture();
    const category = await f.s.db.category.update({where:{name:"Sunyre"},data:{name:"Sunehri"}});
    await f.s.db.product.update({where:{id:f.product.id},data:{categoryId:category.id}});
    await f.s.db.$executeRawUnsafe("DELETE FROM _app_migrations WHERE name >= '202612210001_rename_sunyre'");
    await f.s.db.$disconnect();
    f.s.db = await initialize(f.file, f.migrations);
    const product = await f.s.db.product.findUniqueOrThrow({where:{id:f.product.id},include:{category:true}});
    expect(product.category).toMatchObject({id:category.id,name:"Sunyre"});
    expect(await f.s.db.stockBalance.findUniqueOrThrow({where:{variantId:f.variant.id}})).toMatchObject({quantity:20000});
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
    await expect(add("Drum")).rejects.toThrow("Choose a package size");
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
    expect(fresh.wholesale).toBe(0);
    expect(fresh.stock?.quantity ?? 0).toBe(0);
    expect(fresh.product.brand?.name).toBe(values.brandName);
  });
  it("keeps pack choices, stock and sale prices separate by category", async () => {
    const f = await fixture();
    const categories = await f.s.db.category.findMany();
    const units = await f.s.db.unit.findMany();
    for (const name of ["Paint", "Paint Oil", "Distemper", "WetherSheet"]) {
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
      await expect(make(paint ? "Drum" : "Pound", 40)).rejects.toThrow(
        "Choose a package size",
      );
      const gallon = await make("Gallon", 100);
      const quarter = await make("Quarter", 30);
      await make(paint ? "Pound" : "Balti", 50);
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
  it("uses calendar periods including leap days and Monday week boundaries", () => {
    expect(privacyRange("Daily", "2024-02-29")).toEqual({
      from: "2024-02-29",
      to: "2024-02-29",
    });
    expect(privacyRange("Weekly", "2025-01-05")).toEqual({
      from: "2024-12-30",
      to: "2025-01-05",
    });
    expect(privacyRange("Monthly", "2024-02-14")).toEqual({
      from: "2024-02-01",
      to: "2024-02-29",
    });
    expect(privacyRange("Yearly", "2024-02-29")).toEqual({
      from: "2024-01-01",
      to: "2024-12-31",
    });
  });
  it("protects profit reports across windows, locks and logouts", async () => {
    const { s } = await fixture();
    const query = { name: "Net profit", from: "2020-01-01", to: "2099-12-31" };
    await expect(report(s, query)).rejects.toThrow("Unlock Privacy");
    const credentials = { username: "admin", password: "testing-secret-123" };
    const access = await s.unlockPrivacy(credentials);
    const req = { ...query, privacyToken: access.token };
    const other = new StoreService(s.db);
    await other.login(credentials);
    await expect(report(other, req)).rejects.toThrow("Unlock Privacy");
    s.lockPrivacy();
    await expect(report(s, req)).rejects.toThrow("Unlock Privacy");
    req.privacyToken = (await s.unlockPrivacy(credentials)).token;
    await s.logout();
    await s.login(credentials);
    await expect(report(s, req)).rejects.toThrow("Unlock Privacy");
    for (let i = 0; i < 5; i++)
      await expect(s.unlockPrivacy({ password: "wrong" })).rejects.toThrow(
        "Incorrect",
      );
    await expect(s.unlockPrivacy(credentials)).rejects.toThrow("Too many");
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
      privacyToken: (
        await f.s.unlockPrivacy({ password: "testing-secret-123" })
      ).token,
      from: "2020-01-01",
      to: "2099-12-31",
    });
    expect(r.totals).toMatchObject({
      sales: 30000,
      grossProfit: 10000,
      netProfit: 8000,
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
        adminPassword: "testing-secret-123",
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
    const { token } = await f.s.unlockPrivacy({
      password: "testing-secret-123",
    });
    for (const name of reportNames) {
      const r = await report(f.s, {
        privacyToken: token,
        name,
        from: "2020-01-01",
        to: "2099-12-31",
      });
      expect(Array.isArray(r.rows)).toBe(true);
    }
    for (const format of ["A4", "58", "80"]) {
      const html = await invoiceHtml(f.s, 1, format);
      expect(html).toContain("Test Store");
      expect(html).toContain("Invoice No. 01");
      expect(html).toContain("Cash Bill");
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
  it("detects same-size damage and retains only verified managed backup files", async () => {
    const f = await fixture();
    const dir = path.join(f.directory, "local");
    await f.s.db.setting.update({where:{key:"backupRetention"},data:{value:"1"}});
    const old = await backup(f.s, dir);
    const damaged = await backup(f.s, dir);
    const bytes = await readFile(damaged.path);
    bytes[0] ^= 1;
    await writeFile(damaged.path, bytes);
    expect(await matchesSnapshot(damaged)).toBe(false);
    await expect(publishRecovery(f.s, damaged, "missing.zip")).rejects.toThrow("checksum");
    await pruneBackups(f.s, damaged);
    expect(await matchesSnapshot(old)).toBe(true);
    const unrelated = path.join(dir,"paintpro-2000-auto.db");
    await writeFile(unrelated,"unrelated");
    const safety = await backup(f.s, dir, undefined, "PRE_RESTORE");
    const latest = await backup(f.s, dir);
    await pruneBackups(f.s, latest);
    expect(await matchesSnapshot(old)).toBe(false);
    expect(await matchesSnapshot(safety)).toBe(true);
    expect(await matchesSnapshot(latest)).toBe(true);
    expect(await readFile(unrelated,"utf8")).toBe("unrelated");
    expect(await readFile(damaged.path)).toEqual(bytes);
  });
  it("exports independently of broken local storage and refuses to overwrite", async () => {
    const f = await fixture();
    const dest = path.join(f.directory,"usb.db");
    const saved = await backup(f.s, f.file, dest);
    await expect(backup(f.s, f.file, dest)).rejects.toThrow();
    expect(await matchesSnapshot(saved)).toBe(true);
    expect((await readdir(f.directory)).some(n=>n.endsWith(".partial"))).toBe(false);
  });
  it("keeps a local recovery set offline, retries and restores the Drive copy", async () => {
    const f = await fixture();
    await f.sale();
    const local = path.join(f.directory, "local");
    const drive = path.join(f.directory, "drive");
    const archive = path.join(f.directory, "project.zip");
    await writeFile(archive, "test project");
    const snap = await backup(f.s, local);
    await expect(publishRecovery(f.s, snap, archive, drive)).rejects.toThrow();
    await verifyBackup(snap.path);
    const zip = (await readdir(local)).find(n => n.endsWith(".zip"))!;
    expect(await readFile(path.join(local, zip), "utf8")).toBe("test project");
    await mkdir(drive);
    await expect(publishRecovery(f.s, snap, archive, local)).rejects.toThrow("separate");
    await publishRecovery(f.s, snap, archive, drive);
    await publishRecovery(f.s, snap, archive, drive);
    expect(await f.s.db.backupLog.count({where:{kind:"DRIVE"}})).toBe(1);
    const copy = path.join(drive, path.basename(snap.path));
    expect(await readFile(copy)).toEqual(await readFile(snap.path));
    expect(await readFile(path.join(drive, zip), "utf8")).toBe("test project");
    await f.sale();
    await restore(f.s, copy, f.file, local, f.migrations);
    expect(await f.s.db.sale.count()).toBe(1);
    await writeFile(copy, "changed");
    await expect(publishRecovery(f.s, snap, archive, drive)).rejects.toThrow("checksum");
    await verifyBackup(snap.path);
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
      privacyToken: (
        await f.s.unlockPrivacy({ password: "testing-secret-123" })
      ).token,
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
      privacyToken: (
        await f.s.unlockPrivacy({ password: "testing-secret-123" })
      ).token,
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
      privacyToken: (
        await f.s.unlockPrivacy({ password: "testing-secret-123" })
      ).token,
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
        adminPassword: "testing-secret-123",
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
      await legacy.$executeRawUnsafe(
        "ALTER TABLE stock_balances DROP COLUMN remainder",
      );
      await legacy.$executeRawUnsafe(
        "ALTER TABLE sale_items DROP COLUMN totalCost",
      );
      await legacy.$executeRawUnsafe(
        "ALTER TABLE stock_movements DROP COLUMN totalCost",
      );
      for (const field of ["colour", "shadeCode", "swatch"])
        await legacy.$executeRawUnsafe(
          "ALTER TABLE products DROP COLUMN " + field,
        );
      await legacy.$executeRawUnsafe("ALTER TABLE sales DROP COLUMN deletedAt");
      await legacy.$executeRawUnsafe(
        "ALTER TABLE suppliers DROP COLUMN brandId",
      );
      await legacy.$executeRawUnsafe(
        "ALTER TABLE categories DROP COLUMN image",
      );
      await legacy.$executeRawUnsafe("DROP TABLE auth_limits");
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

describe("Exact invoice and stock values", () => {
  async function profit(f: Awaited<ReturnType<typeof fixture>>) {
    return (
      await report(f.s, {
        name: "Net profit",
        from: "2020-01-01",
        to: "2099-12-31",
        privacyToken: (
          await f.s.unlockPrivacy({ password: "testing-secret-123" })
        ).token,
      })
    ).totals;
  }
  async function buy(
    f: Awaited<ReturnType<typeof fixture>>,
    quantity: number,
    price: number,
    discount = 0,
    amount = 0,
    charges = 0,
  ) {
    return f.s.purchase({
      supplierId: f.supplier.id,
      items: [{ variantId: f.variant.id, quantity, price }],
      discount,
      charges,
      payment: { accountId: f.account.id, amount },
    });
  }
  async function back(
    f: Awaited<ReturnType<typeof fixture>>,
    type: string,
    quantity: number,
  ) {
    const item =
      type === "SALE"
        ? await f.s.db.saleItem.findFirstOrThrow()
        : await f.s.db.purchaseItem.findFirstOrThrow();
    return f.s.returnInvoice({
      type,
      invoiceId: "saleId" in item ? item.saleId : item.purchaseId,
      reason: "Audit",
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity }],
    });
  }
  it("shows the same remaining inventory cost after purchases, estimates, sales and returns", async () => {
    const f = await fixture(0);
    const total = async () => totalStockValue((await f.s.snapshot(true)).variants);
    expect(await total()).toBe(0);
    await buy(f, 10, 100, 50, 500, 20);
    expect(await total()).toBe(97000);
    await f.s.estimate({items:[{variantId:f.variant.id,quantity:4}],prices:[15000]});
    expect(await total()).toBe(97000);
    await f.sale(4, 300, 20);
    expect(await total()).toBe(58200);
    await back(f, "SALE", 1);
    expect(await total()).toBe(67900);
    await back(f, "PURCHASE", 2);
    expect(await total()).toBe(48500);
  });
  it("cross checks purchase to partial sale to return and profit", async () => {
    const f = await fixture(0);
    await buy(f, 10, 100, 50, 500, 20);
    await f.sale(4, 300, 20);
    await back(f, "SALE", 1);
    await f.s.expense({
      category: "Rent",
      description: "Rent",
      amount: 20,
      accountId: f.account.id,
    });
    const d = await f.s.snapshot();
    expect(d.variants[0].stock?.quantity).toBe(7000);
    expect(d.suppliers[0].balance).toBe(47000);
    expect(d.customers[0].balance).toBe(13500);
    expect(d.accounts[0].balance).toBe(-22000);
    expect(await profit(f)).toMatchObject({
      sales: 58000,
      returns: 14500,
      revenue: 43500,
      cogs: 29100,
      grossProfit: 14400,
      netProfit: 12400,
    });
  });
  it("partial discounted supplier credit", async () => {
    const f = await fixture(0);
    await buy(f, 300, 100, 1);
    await back(f, "PURCHASE", 150);
    const d = await f.s.snapshot();
    expect(d.suppliers[0].balance).toBe(1499950);
  });
  it("split returns should cancel sale cost", async () => {
    const f = await fixture(0);
    await buy(f, 1, 100.01);
    await f.sale();
    await back(f, "SALE", 0.5);
    await back(f, "SALE", 0.5);
    expect((await profit(f))?.netProfit).toBe(0);
  });
  it("POS subtotal matches saved value", async () => {
    const f = await fixture();
    await f.s.db.productVariant.update({
      where: { id: f.variant.id },
      data: { retail: 11500 },
    });
    await f.sale(0.145, 0);
    const d = await f.s.snapshot();
    expect(d.sales[0].total).toBe(1668);
    expect(previewAmount(d.variants[0].retail, 0.145)).toBe(d.sales[0].total);
  });
  it("purchase subtotal matches saved value", async () => {
    const f = await fixture(0);
    await buy(f, 0.5, 128.17);
    expect((await f.s.snapshot()).purchases[0].total).toBe(6409);
    expect(previewAmount(128.17 * 100, 0.5)).toBe(
      (await f.s.snapshot()).purchases[0].total,
    );
  });

  it("full batch profit includes the purchase discount", async () => {
    const f = await fixture(0);
    await buy(f, 300, 100, 1);
    await f.sale(300, 45000);
    expect((await profit(f))?.netProfit).toBe(1500100);
  });
  it("ordering, charges and payment report correctly on a standard batch", async () => {
    const f = await fixture(0);
    await buy(f, 10, 100, 50, 500, 20);
    await f.sale(10, 1500);
    expect((await profit(f))?.netProfit).toBe(53000);
  });
  it("damaged full return costs the business the item cost", async () => {
    const f = await fixture();
    const sale = await f.sale();
    const item = await f.s.db.saleItem.findFirstOrThrow();
    await f.s.returnInvoice({
      type: "SALE",
      invoiceId: sale.id,
      accountId: f.account.id,
      items: [{ itemId: item.id, quantity: 1, damaged: true }],
      reason: "Damage",
    });
    expect(await profit(f)).toMatchObject({
      revenue: 0,
      grossProfit: 0,
      damage: 10000,
      netProfit: -10000,
    });
  });

  it("conserves stock value across repeated sales and a restart", async () => {
    const f = await fixture(0);
    await buy(f, 300, 100, 1);
    await f.sale(100, 15000);
    await f.s.db.$disconnect();
    f.s.db = await initialize(f.file, f.migrations);
    const d = await f.s.snapshot();
    expect(stockValue(d.variants[0]) + d.sales[0].cogs).toBe(2999900);
    await f.sale(200, 30000);
    expect((await profit(f))?.netProfit).toBe(1500100);
  });
});

describe("Shade purchasing", () => {
  it("keeps two colours and three packs separate across sale, invoice, report and return", async () => {
    const f = await fixture(0);
    const category = await f.s.db.category.findFirstOrThrow({
      where: { name: "Distemper" },
    });
    const packs = ["Balti", "Gallon", "Quarter"].map((packageSize, index) => ({
      packageSize,
      unitId: f.unit.id,
      quantity: 10,
      capacity: [16, 4, 1][index],
      cost: [4000, 1500, 400][index],
      retail: [4500, 1800, 500][index],
    }));
    const values = {
      categoryId: category.id,
      name: "Plastic Distemper",
      brandName: "Master",
      colour: "Sky Blue",
      shadeCode: "0103",
      swatch: "#87ceeb",
      packs,
    };
    const add = (patch: Record<string, unknown> = {}) =>
      f.s.saveMaster({
        entity: "purchaseProduct",
        values: { ...values, ...patch },
      }) as Promise<{
        id: number;
        lines: { variantId: number; quantity: number; price: number }[];
      }>;
    const blue = await add();
    const white = await add({
      colour: "White",
      shadeCode: "0101",
      swatch: "#ffffff",
    });
    expect(
      (await add({ name: " plastic  DISTEMPER ", brandName: "master" })).lines,
    ).toEqual(blue.lines);
    await expect(add({ colour: "Red" })).rejects.toThrow("already listed");
    await expect(add({ packs: [packs[0], packs[0]] })).rejects.toThrow(
      "only once",
    );
    await expect(
      add({
        shadeCode: "bad",
        packs: [packs[0], { ...packs[2], packageSize: "Pound" }],
      }),
    ).rejects.toThrow();
    expect(await f.s.db.product.count({ where: { name: values.name } })).toBe(
      2,
    );
    const items = [...blue.lines, ...white.lines];
    await f.s.purchase({
      supplierId: f.supplier.id,
      items,
      payment: { amount: 0 },
    });
    const sale = await f.s.sale({
      mode: "Retail",
      items: [{ variantId: blue.id, quantity: 2 }],
      payment: { amount: 9000, accountId: f.account.id },
    });
    expect(await invoiceHtml(f.s, sale.id, "A5")).toContain(
      "Sky Blue · 0103 · Balti",
    );
    const inventory = await report(f.s, {
      name: "Colour-wise inventory",
      from: "2020-01-01",
      to: "2099-01-01",
    });
    expect(inventory.rows).toHaveLength(6);
    expect(
      inventory.rows.find((i) => i.Shade === "0103" && i.Package === "Balti")
        ?.Stock,
    ).toBe(8);
    expect(inventory.rows.filter((i) => i.Stock === 10)).toHaveLength(5);
    const item = await f.s.db.saleItem.findFirstOrThrow();
    await f.s.returnInvoice({
      type: "SALE",
      invoiceId: sale.id,
      accountId: f.account.id,
      reason: "Unused",
      items: [{ itemId: item.id, quantity: 2 }],
    });
    const stock = await f.s.db.stockBalance.findMany({
      where: { variantId: { in: items.map((i) => i.variantId) } },
    });
    expect(stock.filter((i) => i.quantity === 10000)).toHaveLength(6);
  });
});

describe("Account security", () => {
  const credentials = { username: "admin", password: "testing-secret-123" };
  it("persists failed logins across windows and restarts, and clears them on successful login", async () => {
    const f = await fixture();
    await f.s.logout();
    const other = new StoreService(f.s.db);
    for (let i = 0; i < 5; i++)
      await expect(
        (i % 2 ? other : f.s).login({ ...credentials, password: "wrong" }),
      ).rejects.toThrow("Invalid username");
    await f.s.db.$disconnect();
    f.s.db = await initialize(f.file, f.migrations);
    await expect(f.s.login(credentials)).rejects.toThrow("Too many");
    await f.s.db.authLimit.updateMany({ data: { blockedUntil: new Date(0) } });
    await f.s.login(credentials);
    expect(await f.s.db.authLimit.count()).toBe(0);
    expect(
      await f.s.db.auditLog.count({ where: { action: "AUTH_LOCKOUT" } }),
    ).toBe(1);
  });
  it("upgrades the previous scrypt format at login without changing the password", async () => {
    const f = await fixture();
    await f.s.logout();
    const { scryptSync, randomBytes } = await import("node:crypto");
    const salt = randomBytes(16).toString("hex");
    const password = "short-old-1";
    const passwordHash =
      salt + ":" + scryptSync(password, salt, 64).toString("hex");
    await f.s.db.user.updateMany({ data: { passwordHash } });
    await f.s.login({ username: "admin", password });
    const user = await f.s.db.user.findFirstOrThrow();
    expect(user.passwordHash).toMatch(/^scrypt-64m-v1:/);
    expect(JSON.stringify(await f.s.snapshot())).not.toContain(
      user.passwordHash,
    );
    await f.s.logout();
    await f.s.login({ username: "admin", password });
  });
  it("rejects weak and unauthorized changes, revokes sessions and keeps credentials out of audits", async () => {
    const { s } = await fixture();
    const currentPassword = credentials.password,
      newPassword = "my new long test phrase";
    const { token } = await s.unlockPrivacy(credentials);
    for (const weak of ["short", "aaaaaaaaaaaaaaaaaaaa", "Password12345678"])
      await expect(
        s.changePassword({ currentPassword, newPassword: weak }),
      ).rejects.toThrow();
    await expect(
      s.changePassword({ currentPassword: "wrong", newPassword }),
    ).rejects.toThrow("Incorrect");
    const role = await s.db.role.findFirstOrThrow({ where: { name: "Admin" } });
    const values = {
      username: "other",
      name: "Other",
      roleId: role.id,
      password: newPassword,
    };
    await expect(s.saveMaster({ entity: "user", values })).rejects.toThrow();
    await expect(
      s.saveMaster({
        entity: "user",
        values: { ...values, adminPassword: currentPassword },
      }),
    ).rejects.toThrow("Only cashier");
    await s.execute("changePassword", { currentPassword, newPassword });
    expect(s.user).toBeNull();
    await expect(s.snapshot()).rejects.toThrow();
    await expect(s.login(credentials)).rejects.toThrow("Invalid username");
    await s.login({ ...credentials, password: newPassword });
    expect(() => s.requirePrivacy(token)).toThrow();
    const audit = JSON.stringify(await s.db.auditLog.findMany());
    expect(audit).not.toContain(newPassword);
    expect(audit).not.toContain(currentPassword);
  });
});

describe("Invoice numbering and payment labels",()=>{
  it("keeps old references and allocates sequential numbers including after returns and restart",async()=>{
    const f=await fixture();
    const old=await f.sale(1,0);
    await f.s.db.sale.update({where:{id:old.id},data:{number:"INV-legacy"}});
    const cash=await f.sale();
    expect(cash.number).toBe("01");
    const item=await f.s.db.saleItem.findFirstOrThrow({where:{saleId:cash.id}});
    await f.s.returnInvoice({type:"SALE",invoiceId:cash.id,accountId:f.account.id,reason:"Return",items:[{itemId:item.id,quantity:1}]});
    await f.s.execute("deleteSale",{id:cash.id,number:cash.number});
    await f.s.db.$disconnect();
    f.s.db=await initialize(f.file,f.migrations);
    await expect(f.sale(100,15000)).rejects.toThrow();
    expect((await f.sale()).number).toBe("02");
    expect(await invoiceHtml(f.s,old.id,"A4")).toContain("Invoice No. INV-legacy");
    await f.s.db.sale.update({where:{id:old.id},data:{number:"99"}});
    expect((await f.sale()).number).toBe("100");
  });
  it("keeps settled Udhaar receipts identifiable and prints the shop details",async()=>{
    const f=await fixture();
    for(const paid of [0,50,150]){
      const sale=await f.sale(1,paid);
      const html=await invoiceHtml(f.s,sale.id,"A4");
      expect(html).toContain("Bin IQBAL Plaza Near Faisal Bank Shewa Adda Swabi");
      expect(html).toContain("03146954300");
      expect(html).toContain("03285819705");
      expect(html.match(/aria-label="WhatsApp"/g)).toHaveLength(2);
      expect(html).toContain(paid===150?"Cash Bill":"Udhaar Receipt");
      if(paid<150){
        await f.s.payment({kind:"customer",partyId:f.customer.id,invoiceId:sale.id,amount:150-paid,accountId:f.account.id});
        const settled=await invoiceHtml(f.s,sale.id,"A4");
        expect(settled).toContain("Udhaar Receipt");
        expect(settled).toContain('class="status">Paid');
      }
    }
  });
});

describe("Category packaging suggestions",()=>{
  it("provides unique suggestions with sensible pack conversions",async()=>{
    const f=await fixture();
    const names=(await f.s.db.category.findMany()).map(c=>c.name).filter(n=>n!=="Test Category");
    for(const name of names){
      const sizes=categorySizes(name);
      expect(sizes.length,name).toBeGreaterThan(0);
      expect(new Set(sizes).size,name).toBe(sizes.length);
    }
    expect(categorySizes(" Brushes ")).toContain("2 inch");
    expect(packDefaults("2 inch")).toMatchObject({symbol:"pc",capacity:1});
    expect(packDefaults("5 ft", "Regmal")).toEqual({symbol:"ft",capacity:5,measured:true});
    expect(packDefaults("3 ft", "Stick Roller")).toMatchObject({symbol:"pc",capacity:1});
    expect(packDefaults("Piece", "Chonnatube")).toMatchObject({symbol:"pc",capacity:1});
    expect(packDefaults("1 L tin")).toMatchObject({symbol:"L",capacity:1});
    for (const ml of [250, 300, 400, 450])
      expect(packDefaults(ml + " ml", "Paint Spray")).toEqual({symbol:"L",capacity:ml/1000,measured:true});
    expect(packDefaults("250 g")).toMatchObject({symbol:"kg",capacity:0.25});
    expect(packDefaults("20 kg")).toMatchObject({symbol:"kg",capacity:20});
    expect(fixedSizes("Paint")).toEqual(["Balti","Gallon","Quarter","Pound"]);
    for (const size of categorySizes("Turpentine"))
      expect(packDefaults(size, "Turpentine")).toEqual({symbol:"pc",capacity:1,measured:true});
    expect(packDefaults("10 L", "Turpentine").symbol).toBe("L");
    expect(categorySizes("Primer")).toEqual(["Quarter", "Gallon", "Balti", "1 L", "4 L", "16 L"]);
    expect(categorySizes("Wall Putty & Fillers")).toContain("40 kg");
    expect(categorySizes("Roll Buff")).toContain("Piece");
    expect(fixedSizes("Distemper")).toEqual(["Balti","Gallon","Quarter"]);
    expect(categorySizes("My own category")).toEqual([]);
  });
  it("receives standard and custom brush widths without combining their stock",async()=>{
    const f=await fixture(0);
    const category=await f.s.db.category.findFirstOrThrow({where:{name:"Brushes"}});
    const unit=await f.s.db.unit.findFirstOrThrow({where:{symbol:"pc"}});
    const values={categoryId:category.id,name:"Bristle",packs:["1 inch","2 inch","3.5 inch"].map((packageSize,i)=>({
      packageSize,unitId:unit.id,capacity:1,cost:50+i*10,retail:80+i*10,quantity:i+1
    }))};
    const saved=await f.s.saveMaster({entity:"purchaseProduct",values}) as {id:number;lines:Record<string,number>[]};
    await f.s.purchase({supplierId:f.supplier.id,items:saved.lines,payment:{amount:0}});
    const state=await f.s.snapshot();
    expect(state.purchases[0].total).toBe(38000);
    for(const line of saved.lines){
      expect(state.variants.find(v=>v.id===line.variantId)?.stock?.quantity).toBe(line.quantity*1000);
    }
    expect((await f.s.saveMaster({entity:"purchaseProduct",values})).id).toBe(saved.id);
  });
});

it("keeps Balti counts separate from litres", () => {
  const balti = {symbol:"balti",dimension:"volume"};
  const litre = {symbol:"L",dimension:"volume"};
  expect(compatiblePackUnits(balti,litre)).toBe(false);
  expect(compatiblePackUnits(litre,balti)).toBe(false);
  expect(compatiblePackUnits(litre,litre)).toBe(true);
});

it("deletes only the confirmed stock balance and supports restocking", async () => {
  const {s, variant, sale} = await fixture(3);
  const variantId = variant.id;
  const remove = (expectedQuantity:number) => s.execute("deleteStock", {variantId,expectedQuantity});
  await sale();
  await expect(remove(3000)).rejects.toThrow("Stock changed");
  await remove(2000);
  expect(await s.db.stockBalance.findUnique({where:{variantId}})).toBeNull();
  expect(await s.db.saleItem.count({where:{variantId}})).toBe(1);
  const ledger = await s.db.stockMovement.aggregate({where:{variantId},_sum:{quantity:true}});
  expect(ledger._sum.quantity).toBe(0);
  await expect(remove(2000)).rejects.toThrow("Stock changed");
  await s.adjustment({variantId,quantity:4,reason:"Restock"});
  expect((await s.db.stockBalance.findUniqueOrThrow({where:{variantId}})).quantity).toBe(4000);
});

it("prices Patta Regmal purchases and sales by the foot", async () => {
  const {s,supplier,account} = await fixture();
  const category = await s.db.category.findUniqueOrThrow({where:{name:"Patta Regmal"}});
  const unit = await s.db.unit.findFirstOrThrow({where:{symbol:"ft"}});
  expect(packDefaults("1 ft",category.name)).toEqual({symbol:"ft",capacity:1,measured:true});
  const pack = await s.saveMaster({entity:"purchaseProduct",values:{
    categoryId:category.id,name:"Fine Regmal",brandName:"Test Brand",
    packs:[{packageSize:"1 ft",unitId:unit.id,capacity:1,quantity:12.5,cost:10,retail:20}]
  }}) as {id:number;lines:{variantId:number;quantity:number;price:number}[]};
  const purchase=await s.purchase({supplierId:supplier.id,items:pack.lines,payment:{amount:0}});
  expect((await s.db.purchase.findUniqueOrThrow({where:{id:purchase.id}})).total).toBe(12500);
  const sale=await s.sale({mode:"Retail",items:[{variantId:pack.id,quantity:5}],payment:{amount:100,accountId:account.id}});
  expect((await s.db.sale.findUniqueOrThrow({where:{id:sale.id}})).total).toBe(10000);
  expect((await s.db.stockBalance.findUniqueOrThrow({where:{variantId:pack.id}})).quantity).toBe(7500);
});

it.each([
  ["Brushes","0.5 inch"],
  ["Chonnatube","Piece"],
  ["Waterproof Regmal","Piece"],
  ["Turpentine","Medium"],
  ["Roller","Piece"],
  ["Roll Buff","Piece"],
  ["Stick Roller","3 m"],
  ["Stick Roller","4 m"],
])("prices %s purchases and sales by the piece", async (name, packageSize) => {
  const {s,supplier,account} = await fixture();
  const category = await s.db.category.findUniqueOrThrow({where:{name}});
  const unit = await s.db.unit.findFirstOrThrow({where:{symbol:"pc"}});
  expect(packDefaults(packageSize,category.name)).toEqual({symbol:"pc",capacity:1,measured:true});
  const pack = await s.saveMaster({entity:"purchaseProduct",values:{
    categoryId:category.id,name:"Test "+name,brandName:"Test Brand",
    packs:[{packageSize,unitId:unit.id,capacity:1,quantity:12,cost:10,retail:20}]
  }}) as {id:number;lines:{variantId:number;quantity:number;price:number}[]};
  const purchase=await s.purchase({supplierId:supplier.id,items:pack.lines,payment:{amount:0}});
  expect((await s.db.purchase.findUniqueOrThrow({where:{id:purchase.id}})).total).toBe(12000);
  const half = [{variantId:pack.id,quantity:0.5}];
  const before = await s.snapshot();
  await expect(s.estimate({items:half,prices:[2000]})).rejects.toThrow("whole pieces");
  await expect(s.sale({mode:"Retail",items:half,payment:{amount:10,accountId:account.id}})).rejects.toThrow("whole pieces");
  for (const status of ["ORDERED","RECEIVED"]) {
    await expect(s.purchase({status,supplierId:supplier.id,items:[{...half[0],price:10}],payment:{amount:0}})).rejects.toThrow("whole pieces");
  }
  await expect(s.adjustment({variantId:pack.id,quantity:0.5,reason:"Check"})).rejects.toThrow("whole pieces");
  expect(await s.snapshot()).toEqual(before);
  const sale=await s.sale({mode:"Retail",items:[{variantId:pack.id,quantity:5}],payment:{amount:100,accountId:account.id}});
  expect((await s.db.sale.findUniqueOrThrow({where:{id:sale.id}})).total).toBe(10000);
  expect((await s.db.stockBalance.findUniqueOrThrow({where:{variantId:pack.id}})).quantity).toBe(7000);
});

it("converts a currency amount to the nearest whole gram within stock limits", () => {
  expect(gramsForAmount(12000, 10000)).toBe(1200);
  expect(gramsForAmount(5000, 15000)).toBe(333);
  expect(gramsForAmount(10000, 15000)).toBe(667);
  expect(gramsForAmount(1001, 2000)).toBe(501);
  expect(gramsForAmount(1, 10000)).toBe(0);
  expect(gramsForAmount(12000, 0)).toBe(0);
  expect(gramsForAmount(2147483647, 1)).toBe(0);
});

it("rejects a money amount on products that aren't sold by kilogram", async () => {
  const { s, variant, account } = await fixture();
  await expect(s.sale({
    mode: "Retail", items: [{ variantId: variant.id, quantity: 1, kgAmountCents: 15000 }],
    payment: { amount: 150, accountId: account.id },
  })).rejects.toThrow("only available for products sold by kilogram");
  expect(await s.db.sale.count()).toBe(0);
});

it.each(["Neel", "Chuna"])("prices %s purchases and sales by the kilogram", async (name) => {
  const {s,supplier,account} = await fixture();
  const category = await s.db.category.findUniqueOrThrow({where:{name}});
  expect(categorySizes(category.name)).toEqual(["1 kg"]);
  const unit = await s.db.unit.findFirstOrThrow({where:{symbol:"kg"}});
  expect(packDefaults("1 kg",category.name)).toEqual({symbol:"kg",capacity:1,measured:true});
  const pack = await s.saveMaster({entity:"purchaseProduct",values:{
    categoryId:category.id,name:"Test "+name,brandName:"Test Brand",
    packs:[{packageSize:"1 kg",unitId:unit.id,capacity:1,quantity:12.5,cost:10,retail:20}]
  }}) as {id:number;lines:{variantId:number;quantity:number;price:number}[]};
  const purchase=await s.purchase({supplierId:supplier.id,items:pack.lines,payment:{amount:0}});
  expect((await s.db.purchase.findUniqueOrThrow({where:{id:purchase.id}})).total).toBe(12500);
  const sale=await s.sale({mode:"Retail",items:[{variantId:pack.id,quantity:0.5}],payment:{amount:10,accountId:account.id}});
  expect((await s.db.sale.findUniqueOrThrow({where:{id:sale.id}})).total).toBe(1000);
  expect((await s.db.stockBalance.findUniqueOrThrow({where:{variantId:pack.id}})).quantity).toBe(12000);
  const variantId = pack.id;
  await s.db.productVariant.update({where:{id:variantId}, data:{retail:10000,wholesale:9000}});
  const item = { variantId, quantity: 1.2, kgAmountCents: 12000 };
  const before = await s.snapshot();
  const quote = await s.estimate({ items:[item], prices:[10000] });
  expect(quote.items[0]).toMatchObject({quantity:1200, price:10000, total:12000});
  expect(await s.snapshot()).toEqual(before);
  const payment = { amount:120, accountId:account.id };
  await expect(s.sale({mode:"Retail", items:[{...item, quantity:1.3}], payment})).rejects.toThrow("rate or weight changed");
  await expect(s.sale({mode:"Wholesale", items:[item], payment})).rejects.toThrow("rate or weight changed");
  const bill = await s.sale({mode:"Retail", items:[item], payment});
  expect(await invoiceHtml(s,bill.id,"A5")).toContain("1.2 kg");
  const sold = await s.db.saleItem.findFirstOrThrow({where:{saleId:bill.id}});
  expect(sold).toMatchObject({quantity:1200,price:10000,total:12000,totalCost:1200});
  const stock = async () => (await s.db.stockBalance.findUniqueOrThrow({where:{variantId}})).quantity;
  expect(await stock()).toBe(10800);
  const rounded = await s.sale({
    mode:"Wholesale", items:[{...item, quantity:1.333}], payment,
  });
  const row = await s.db.saleItem.findFirstOrThrow({where:{saleId:rounded.id}});
  expect(row).toMatchObject({quantity:1333,price:9000,total:12000});
  expect(await invoiceHtml(s,rounded.id,"80")).toContain("≈ 1.333 kg");
  expect(await stock()).toBe(9467);
  const returned = await s.returnInvoice({
    type:"SALE",invoiceId:rounded.id,accountId:account.id,reason:"Return loose goods",
    items:[{itemId:row.id,quantity:1.333}],
  });
  expect(returned.total).toBe(12000);
  expect(await stock()).toBe(10800);
  const day = new Date().toLocaleDateString("en-CA");
  const products = await report(s,{name:"Product-wise sales",from:day,to:day});
  expect(products.rows).toHaveLength(1);
  expect(products.rows[0]).toMatchObject({
    Quantity:1.7, Sales:"PKR 250.00", Returns:"PKR 120.00", "Net sales":"PKR 130.00",
  });
});
