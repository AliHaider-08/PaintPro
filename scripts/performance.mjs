// After building the app, run node scripts/performance.mjs.
// Both profiles use synthetic data and are retained under test-results.
import { _electron as electron } from "playwright";
import { build } from "esbuild";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, writeFile, copyFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
await mkdir("test-results", { recursive: true });
const dir = await mkdtemp(path.resolve("test-results/perf-"));
console.log(dir);
const js = path.join(dir, "bench.cjs");
await build({
  stdin: {
    contents:
      'export {StoreService} from "./electron/service";export {initialize} from "./electron/database";export {report} from "./electron/reports"',
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: "node",
  outfile: js,
  plugins: [
    {
      name: "local",
      setup(b) {
        b.onResolve({ filter: /generated\/prisma$/ }, () => ({
          path: path.resolve("generated/prisma"),
          external: true,
        }));
      },
    },
  ],
});
const { StoreService, initialize, report } = createRequire(import.meta.url)(js);
const db = await initialize(
  path.join(dir, "bench.db"),
  path.resolve("prisma/migrations"),
);
const s = new StoreService(db);
const results = [];
const times = async (fn, n = 3) => {
  const ms = [];
  for (let i = 0; i < n; i++) {
    const a = performance.now();
    await fn();
    ms.push(Math.round(performance.now() - a));
  }
  return ms;
};
try {
  const login = { username: "perfadmin", password: "perf-fixture-1234" };
  await s.setup({
    ...login,
    name: "Performance test",
    shopName: "Synthetic test",
    currency: "PKR",
  });
  await s.login(login);
  const product = await s.saveMaster({
    entity: "product",
    values: { name: "Test paint", sku: "PERF-01" },
  });
  const unit = await db.unit.findFirstOrThrow();
  const variant = await s.saveMaster({
    entity: "variant",
    values: {
      productId: product.id,
      unitId: unit.id,
      packageSize: "1 L",
      capacity: 1,
      cost: 100,
      retail: 150,
      wholesale: 130,
      openingStock: 20000,
    },
  });
  const variantId = variant.id,
    userId = s.user.id,
    accountId = (await db.cashAccount.findFirstOrThrow()).id;
  const list = (a, b, fn) =>
    Array.from({ length: b - a }, (_, i) => fn(a + i + 1));
  let prev = 0;
  for (const size of [100, 1000, 5000, 10000]) {
    const count = size / 10;
    await db.customer.createMany({
      data: list(prev / 10, count, (id) => ({ id, name: "Test " + id })),
    });
    for (let a = prev; a < size; a += 250) {
      const rows = list(a, Math.min(size, a + 250), (id) => ({
        id,
        customerId: 1 + ((id - 1) % count),
        number: "TEST-" + id,
        createdAt: new Date(Date.now() - ((id - 1) % 365) * 86400000),
      }));
      await db.sale.createMany({
        data: rows.map((r) => ({
          ...r,
          mode: "Retail",
          subtotal: 15000,
          discount: 0,
          total: 15000,
          cogs: 10000,
          userId,
        })),
      });
      await db.saleItem.createMany({
        data: rows.map((r) => ({
          saleId: r.id,
          variantId,
          description: "Test paint",
          quantity: 1000,
          price: 15000,
          cost: 10000,
          total: 15000,
        })),
      });
      await db.salePayment.createMany({
        data: rows.map((r) => ({
          saleId: r.id,
          customerId: r.customerId,
          reference: r.number,
          accountId,
          amount: 10000,
          method: "Cash",
          createdAt: r.createdAt,
        })),
      });
      await db.stockMovement.createMany({
        data: rows.map((r) => ({
          variantId,
          quantity: -1000,
          cost: 10000,
          type: "SALE",
          reference: r.number,
          userId,
          createdAt: r.createdAt,
        })),
      });
    }
    prev = size;
    const snap = await s.snapshot(true);
    assert.equal(
      snap.customers.reduce((a, c) => a + c.balance, 0),
      size * 5000,
    );
    const snapshot = await times(() => s.snapshot(true));
    const clone = await times(() => structuredClone(snap));
    const daily = await times(() =>
      report(s, { name: "Daily sales", from: "2020-01-01", to: "2035-12-31" }),
    );
    const date = (v) => new Date(v).toLocaleDateString("en-CA");
    const keys = list(0, 30, (i) => date(Date.now() - (i - 1) * 86400000));
    const trend = await times(() => {
      const t = new Map();
      for (const r of snap.activity.sales) {
        const k = date(r.createdAt);
        t.set(k, (t.get(k) || 0) + r.total);
      }
      return keys.map((k) => t.get(k) || 0);
    });
    const result = {
      size,
      count,
      snapshot,
      clone,
      daily,
      trend,
      bytes: Buffer.byteLength(JSON.stringify(snap)),
    };
    console.log(result);
    results.push(result);
    await writeFile(
      path.join(dir, "results.json"),
      JSON.stringify(results, null, 2),
    );
  }
} finally {
  await db.$disconnect();
}

async function measureDesktop(src) {
  const dir = await mkdtemp(path.resolve("test-results/desktop-perf-"));
  console.log(dir);
  const file = path.join(dir, "paintpro.db");
  await copyFile(path.join(src, "bench.db"), file);
  const db = await initialize(file, path.resolve("prisma/migrations"));
  try {
    const unitId = (await db.unit.findFirstOrThrow()).id;
    const list = Array.from({ length: 999 }, (_, i) => i + 2);
    await db.product.createMany({
      data: list.map((id) => ({
        id,
        name: "Sample paint " + id,
        sku: "PERF-SAMPLE-" + id,
      })),
    });
    await db.productVariant.createMany({
      data: list.map((id) => ({
        id,
        productId: id,
        unitId,
        packageSize: "1 L",
        cost: 10000,
        retail: 15000,
        wholesale: 13000,
      })),
    });
    await db.stockBalance.createMany({
      data: list.map((variantId) => ({ variantId, quantity: 10000 })),
    });
    await db.stockBalance.update({
      where: { variantId: 1 },
      data: { quantity: 10000000 },
    });
  } finally {
    await db.$disconnect();
  }
  const env = { ...process.env, PAINTPRO_DATA_DIR: dir };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.PAINTPRO_DEV_URL;
  let app, page;
  const errors = [];
  const results = {};
  const timed = async (label, fn) => {
    const a = performance.now();
    await fn();
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r(true))),
        ),
    );
    const t = Math.round(performance.now() - a);
    (results[label] ??= []).push(t);
    console.log(label, t);
    await writeFile(
      path.join(dir, "times.json"),
      JSON.stringify(results, null, 2),
    );
  };
  try {
    await timed("launch", async () => {
      app = await electron.launch({ args: ["."], env });
      page = await app.firstWindow();
      page.setDefaultTimeout(30000);
      page.on("pageerror", (e) => errors.push(e.message));
      await page.locator("input[name=username]").waitFor();
    });
    await page.locator("input[name=username]").fill("perfadmin");
    await page.locator("input[name=password]").fill("perf-fixture-1234");
    await timed("login", async () => {
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.locator(".dashboard-grid").waitFor();
    });
    for (let i = 0; i < 3; i++) {
      await timed("snapshotIPC", () =>
        page.evaluate(async () => {
          const s = await window.paintpro.call("snapshot", {
            view: "workspace",
          });
          if (
            s.sales.length !== 5 ||
            s.customers.reduce((n, c) => n + c.balance, 0) !== 50000000
          )
            throw Error("unexpected count");
        }),
      );
      await timed("30day", () =>
        page.getByLabel("Sales period").selectOption("30"),
      );
      for (const [name, selector] of [
        ["Inventory", ".inventory-view"],
        ["Sales History", ".sales-history"],
        ["Point of Sale", ".product-card"],
        ["Dashboard", ".dashboard-grid"],
      ]) {
        await timed(name, async () => {
          await page
            .locator(".sidebar nav")
            .getByRole("button", { name, exact: true })
            .click();
          await page.locator(selector).first().waitFor();
        });
        if (name === "Sales History" && i === 2) {
          const list = page.locator(".sales-history .history-list");
          await list.getByRole("button", { name: "Next page" }).click();
          await list.getByText("TEST-9988", { exact: true }).waitFor();
          await list
            .getByRole("button", { name: "View", exact: true })
            .first()
            .click();
          await page
            .getByRole("dialog")
            .getByText(/TEST-9988/)
            .first()
            .waitFor();
          await page.keyboard.press("Escape");
          await page.getByLabel("Search sales").fill("TEST-4321");
          await list.getByText("TEST-4321", { exact: true }).waitFor();
        }
        if (name === "Point of Sale" && i === 2) {
          const cards = page.locator(".product-card");
          if ((await cards.count()) > 80) throw Error("Too many mounted cards");
          await page
            .locator(".pos-results")
            .evaluate((el) => (el.scrollTop = el.scrollHeight));
          await cards
            .filter({ hasText: "Sample paint 1000" })
            .first()
            .waitFor();
          await page
            .locator(".pos-results")
            .evaluate((el) => (el.scrollTop = 0));
          await cards.filter({ hasText: "Test paint" }).first().waitFor();
        }
        if (name === "Point of Sale")
          await timed("POS search", async () => {
            await page.locator(".pos-search input").fill("Sample paint 999");
            await page
              .locator(".product-card")
              .filter({ hasText: "Sample paint 999" })
              .first()
              .waitFor();
          });
      }
    }
    // Include the write and workspace round trip, without a print dialog.
    for (let i = 0; i < 20; i++) {
      await timed("saleAndRefresh", () =>
        page.evaluate(async () => {
          const api = window.paintpro;
          const bill = await api.call("sale", {
            mode: "Retail",
            customerId: 1,
            discount: 0,
            items: [{ variantId: 1, quantity: 1 }],
            payment: { amount: 150, accountId: 1, method: "Cash" },
          });
          const fresh = await api.call("snapshot", { view: "workspace" });
          if (fresh.sales[0].id !== bill.id)
            throw Error("Sale missing after refresh");
        }),
      );
    }
    assert.deepEqual(errors, []);
    const sorted = [...results.saleAndRefresh].sort((a, b) => a - b);
    console.log("Sale and refresh ms", {
      median: (sorted[9] + sorted[10]) / 2,
      p95: sorted[18],
    });
  } finally {
    if (app) {
      await app.evaluate(({ dialog }) => {
        dialog.showMessageBox = async () => ({ response: 0 });
      });
      await app.close();
    }
  }
}
await measureDesktop(dir);
