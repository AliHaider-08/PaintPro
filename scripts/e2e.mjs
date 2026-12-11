import { _electron as electron } from "playwright";
import path from "node:path";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
const directory = path.resolve("test-results", `desktop-${Date.now()}`);
await fs.mkdir(directory, { recursive: true });
const env = { ...process.env, PAINTPRO_DATA_DIR: directory };
delete env.ELECTRON_RUN_AS_NODE;
const packaged = process.argv.includes("--packaged");
let app, page;
const errors = [];
try {
  app = await electron.launch({
    ...(packaged
      ? {
          executablePath: path.resolve("release/win-unpacked/PaintPro.exe"),
          args: [],
        }
      : { args: ["."] }),
    env,
    cwd: packaged ? directory : process.cwd(),
  });
  page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const bridge = async (action, payload = {}) =>
    page.evaluate(
      ({ action, payload }) => window.paintpro.call(action, payload),
      { action, payload },
    );
  const goto = async (name) => {
    await page
      .locator(".sidebar nav")
      .getByRole("button", { name, exact: true })
      .click();
    await page.getByRole("heading", { level: 1 }).waitFor();
  };
  await page.locator("input[name=name]").fill("QA Administrator");
  await page.locator("input[name=shopName]").fill("QA Paint Store");
  await page.locator("input[name=username]").fill("qaadmin");
  await page.locator("input[name=password]").fill("qa-password-123");
  await page.getByRole("button", { name: "Create store" }).click();
  await page.locator(".sidebar").waitFor();
  async function addMaster(nav, button, values) {
    await goto(nav);
    await page.getByRole("button", { name: button, exact: true }).click();
    const dialog = page.getByRole("dialog");
    for (const [label, value] of Object.entries(values))
      await dialog.getByLabel(label, { exact: true }).fill(String(value));
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await dialog.waitFor({ state: "hidden" });
  }
  await addMaster("Brands", "Add brand", { Name: "QA Brand" });
  await addMaster("Categories", "Add category", { Name: "Emulsion" });
  await goto("Products");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  let modal = page.getByRole("dialog");
  await modal.getByLabel("Name", { exact: true }).fill("QA Interior Paint");
  await modal.getByLabel("SKU", { exact: true }).fill("QA-PAINT");
  await modal
    .getByLabel("Brand", { exact: true })
    .selectOption({ label: "QA Brand" });
  await modal
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Emulsion" });
  await modal.getByRole("button", { name: "Save changes" }).click();
  await modal.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: /Packaging variants/ }).click();
  await page
    .getByRole("button", { name: "Add packaging", exact: true })
    .click();
  modal = page.getByRole("dialog");
  await modal
    .getByLabel("Package size / label", { exact: true })
    .fill("1 L tin");
  for (const [label, value] of Object.entries({
    "Purchase cost": 100,
    "Retail price": 150,
    "Wholesale price": 130,
    "Opening stock": 30,
    "Minimum stock": 5,
  }))
    await modal.getByLabel(label, { exact: false }).fill(String(value));
  await modal.getByLabel("Barcode", { exact: false }).fill("QA-SCAN-001");
  await modal.getByRole("button", { name: "Save changes" }).click();
  await modal.waitFor({ state: "hidden" });
  await addMaster("Customers", "Add customer", {
    Name: "QA Customer",
    "Credit limit": 10000,
  });
  await addMaster("Suppliers", "Add supplier", { Name: "QA Supplier" });
  let state = await bridge("snapshot");
  const v = state.variants[0],
    supplier = state.suppliers[0],
    customer = state.customers[0],
    account = state.accounts[0];
  await bridge("purchase", {
    supplierId: supplier.id,
    items: [{ variantId: v.id, quantity: 10, price: 90 }],
    payment: { amount: 500, accountId: account.id },
  });
  const color = await bridge("saveMaster", {
    entity: "color",
    values: { name: "Soft Teal", code: "QA-T01", hex: "#44A1A4" },
  });
  const recipe = await bridge("recipe", {
    name: "QA Teal Formula",
    colorId: color.id,
    outputName: "QA Mixed Paint",
    outputQuantity: 1,
    unitId: v.unitId,
    sellingPrice: 250,
    materials: [{ variantId: v.id, kind: "BASE", quantity: 2 }],
  });
  await bridge("batch", {
    recipeId: recipe.id,
    actualOutput: 1,
    notes: "QA batch",
  });
  await goto("Point of Sale");
  await page
    .getByPlaceholder("Scan barcode or search products…")
    .fill("QA-SCAN-001");
  await page
    .getByPlaceholder("Scan barcode or search products…")
    .press("Enter");
  await page
    .locator(".cart")
    .getByLabel("Customer", { exact: true })
    .selectOption(String(customer.id));
  await page
    .locator(".cart")
    .getByLabel("Amount paid", { exact: false })
    .fill("50");
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await page.getByRole("dialog", { name: "Invoice preview" }).waitFor();
  await page.screenshot({ path: path.join(directory, "invoice.png") });
  await page.getByRole("button", { name: "Close dialog" }).click();
  state = await bridge("snapshot");
  assert.equal(state.sales.length, 1);
  assert.equal(state.sales[0].outstanding, 10000);
  assert.equal(state.variants[0].stock.quantity, 37000);
  await goto("Customer Payments");
  await page
    .getByRole("button", { name: "Record collection", exact: true })
    .click();
  modal = page.getByRole("dialog");
  await modal
    .getByLabel("Customer", { exact: true })
    .selectOption(String(customer.id));
  await modal
    .getByLabel("Apply payment against", { exact: true })
    .selectOption(String(state.sales[0].id));
  await modal.getByLabel("Payment amount", { exact: true }).fill("100");
  await modal
    .getByRole("button", { name: "Record payment", exact: true })
    .click();
  await modal.waitFor({ state: "hidden" });
  await goto("Dashboard");
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({
    path: path.join(directory, "dashboard.png"),
    fullPage: true,
  });
  await goto("Point of Sale");
  await page.screenshot({
    path: path.join(directory, "pos.png"),
    fullPage: true,
  });
  await goto("Color Studio");
  await page.screenshot({
    path: path.join(directory, "color-studio.png"),
    fullPage: true,
  });
  const pages = [
    "Sales History",
    "Products",
    "Brands",
    "Categories",
    "Inventory",
    "Stock Adjustments",
    "Purchases",
    "Suppliers",
    "Customers",
    "Supplier Payments",
    "Expenses",
    "Accounts",
    "Reports",
    "Staff Management",
    "Settings",
  ];
  for (const name of pages) {
    await goto(name);
    assert.equal(await page.locator(".error").count(), 0, `${name} error`);
  }
  await app.evaluate(({ dialog }, directory) => {
    dialog.showSaveDialog = async (...args) => ({
      canceled: false,
      filePath: directory + "/" + args[args.length - 1].defaultPath,
    });
  }, directory);
  await bridge("export", {
    format: "xlsx",
    report: { name: "Daily sales", from: "2020-01-01", to: "2099-12-31" },
  });
  await bridge("export", {
    format: "pdf",
    report: { name: "Net profit", from: "2020-01-01", to: "2099-12-31" },
  });
  for (const format of ["A4", "58", "80"]) {
    await bridge("print", { id: 1, format, operation: "pdf" });
    await fs.rename(
      path.join(directory, "Invoice-1.pdf"),
      path.join(directory, `invoice-${format}.pdf`),
    );
    const pdf = (
      await fs.readFile(path.join(directory, `invoice-${format}.pdf`))
    ).toString("latin1");
    const media = pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
    assert(media, `PDF page dimensions: ${format}`);
    const expectedWidth =
      ((format === "A4" ? 210 : Number(format)) / 25.4) * 72;
    assert(
      Math.abs(Number(media[1]) - expectedWidth) < 2,
      `PDF width ${format}: ${media[1]}`,
    );
  }
  const files = await fs.readdir(directory);
  assert(files.includes("Daily sales.xlsx"));
  assert(
    (await fs.readFile(path.join(directory, "invoice-A4.pdf")))
      .subarray(0, 4)
      .toString() === "%PDF",
  );
  const back = await bridge("backup");
  assert(back.hash.length === 64);
  const usb = await bridge("backup", { usb: true });
  assert(usb.hash.length === 64);
  await app.evaluate(({ app }) => {
    globalThis.paintproPrintJobs = [];
    app.on("browser-window-created", (_event, window) => {
      window.webContents.print = (options, callback) => {
        globalThis.paintproPrintJobs.push(options);
        callback(true);
      };
    });
  });
  for (const format of ["A4", "58", "80"])
    await bridge("print", { id: 1, format, operation: "print" });
  const jobs = await app.evaluate(() => globalThis.paintproPrintJobs);
  assert.equal(jobs.length, 3);
  assert.equal(jobs[1].pageSize.width, 58000);
  assert.equal(jobs[2].pageSize.width, 80000);
  await page.context().setOffline(true);
  await goto("Point of Sale");
  await page
    .getByPlaceholder("Scan barcode or search products…")
    .fill("QA-SCAN-001");
  await page
    .getByPlaceholder("Scan barcode or search products…")
    .press("Enter");
  await page.getByRole("button", { name: "Pay in full", exact: true }).click();
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await page.getByRole("dialog", { name: "Invoice preview" }).waitFor();
  assert.equal((await bridge("snapshot")).sales.length, 2);
  assert.deepEqual(errors, []);
  await app.close();
  app = null;
  app = await electron.launch({
    ...(packaged
      ? {
          executablePath: path.resolve("release/win-unpacked/PaintPro.exe"),
          args: [],
        }
      : { args: ["."] }),
    env,
    cwd: packaged ? directory : process.cwd(),
  });
  page = await app.firstWindow();
  await page.locator("input[name=username]").fill("qaadmin");
  await page.locator("input[name=password]").fill("qa-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".sidebar").waitFor();
  assert.equal((await bridge("snapshot")).sales.length, 2);
  const security = await page.evaluate(() => ({
    node: typeof window.require,
    process: typeof window.process,
  }));
  assert.deepEqual(security, { node: "undefined", process: "undefined" });
  await app.evaluate(({ dialog }, backupPath) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [backupPath],
    });
    dialog.showMessageBox = async () => ({
      response: 1,
      checkboxChecked: false,
    });
  }, back.path);
  await goto("Settings");
  await page
    .getByRole("button", { name: "Backup & restore", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Restore from backup", exact: true })
    .click();
  await page.locator("input[name=username]").waitFor();
  await page.locator("input[name=username]").fill("qaadmin");
  await page.locator("input[name=password]").fill("qa-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".sidebar").waitFor();
  assert.equal((await bridge("snapshot")).sales.length, 1);
  console.log(
    JSON.stringify(
      {
        passed: true,
        packaged,
        checks: [
          "first-run setup",
          "catalog UI",
          "barcode scan",
          "partial sale",
          "collection UI",
          "all 19 pages",
          "all PDF sizes",
          "Excel export",
          "backup",
          "USB backup",
          "printer dispatch (simulated devices)",
          "restore UI",
          "offline checkout",
          "restart persistence",
          "renderer isolation",
        ],
        artifacts: directory,
      },
      null,
      2,
    ),
  );
} catch (error) {
  if (page)
    await page
      .screenshot({ path: path.join(directory, "failure.png"), fullPage: true })
      .catch(() => {});
  console.error(error);
  console.error("Artifacts:", directory);
  process.exitCode = 1;
} finally {
  if (app) await app.close();
}
