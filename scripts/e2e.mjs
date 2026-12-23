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
          executablePath: path.resolve(
            process.env.PAINTPRO_TEST_EXE ||
              "release/win-unpacked/PaintPro.exe",
          ),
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
  await page.getByRole("heading", { name: "Sign up" }).waitFor();
  assert.equal(await page.getByLabel("Currency").inputValue(), "PKR");
  assert.equal(
    await page.getByLabel("Shop name").inputValue(),
    "Adnan Paint Store",
  );
  await page.screenshot({ path: path.join(directory, "signup.png") });
  await page.getByRole("button", { name: "Show password" }).click();
  assert.equal(
    await page.locator("input[name=password]").getAttribute("type"),
    "text",
  );
  await page.getByRole("button", { name: "Hide password" }).click();
  await page.locator("input[name=name]").fill("QA Administrator");
  await page.locator("input[name=shopName]").fill("Adnan Paint Store");
  await page.locator("input[name=username]").fill("qaadmin");
  await page.locator("input[name=password]").fill("qa-password-123");
  await page.getByRole("button", { name: "Create store" }).click();
  await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
  await page.getByText("Account created. Sign in to continue.").waitFor();
  assert.equal((await bridge("status")).user, null);
  assert.equal((await bridge("status")).setup, false);
  assert.equal(await page.locator(".sidebar").count(), 0);
  assert.equal(await page.locator("input[name=username]").inputValue(), "");
  assert.equal(await page.locator("input[name=password]").inputValue(), "");
  await assert.rejects(bridge("snapshot"));
  await assert.rejects(
    bridge("setup", {
      name: "Duplicate",
      shopName: "Other",
      username: "another",
      password: "duplicate-123",
    }),
    /already complete/,
  );
  await page.screenshot({ path: path.join(directory, "first-login.png") });
  await page.locator("input[name=username]").fill("qaadmin");
  await page.locator("input[name=password]").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText(/Invalid username or password/).waitFor();
  assert.equal((await bridge("status")).user, null);
  await page.locator("input[name=password]").fill("qa-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".sidebar").waitFor();
  const freshStore = await bridge("snapshot");
  for (const key of [
    "products",
    "variants",
    "customers",
    "suppliers",
    "sales",
    "purchases",
    "returns",
    "movements",
    "expenses",
    "brands",
  ]) {
    assert.equal(freshStore[key].length, 0, "New store contains " + key);
  }
  assert.equal(freshStore.users.length, 1);
  assert(freshStore.accounts.every((account) => account.balance === 0));
  assert(freshStore.categories.some((category) => category.name === "Paint"));
  console.log(
    "Verified clean installation with only the newly created administrator",
  );
  async function addMaster(nav, button, values) {
    await goto(nav);
    if (nav === "Customers") {
      await page.locator(".toast").waitFor({state:"hidden"});
      await page.screenshot({path:path.join(directory,"customers-empty.png")});
      await page.locator(".customer-directory .empty .primary").click();
      await page.getByRole("dialog").waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({state:"hidden"});
      await page.locator(".customer-directory .page-toolbar .primary").click();
    } else {
      await page.getByRole("button", { name: button, exact: true }).click();
    }
    const dialog = page.getByRole("dialog");
    for (const [label, value] of Object.entries(values))
      await dialog.getByLabel(label, { exact: true }).fill(String(value));
    if (values.Name === "QA Customer") {
      const type = dialog.getByLabel("Customer type");
      assert.equal(await type.inputValue(), "Normal customer");
      assert.equal(await type.isEditable(), false);
    }
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await dialog.waitFor({ state: "hidden" });
  }

  await goto("Point of Sale");
  await page.locator(".pos-empty").waitFor();
  const clockText = await page.locator(".pos-clock").textContent();
  assert.match(clockText, /^\d{2}:\d{2}:\d{2}(AM|PM)$/);
  await page.waitForFunction(
    (before) => document.querySelector(".pos-clock")?.textContent !== before,
    clockText,
    { timeout: 5000 },
  );
  await page.screenshot({ path: path.join(directory, "pos-empty.png") });
  await page.getByRole("button", { name: "Browse Products" }).click();
  await page.getByRole("heading", { level: 1, name: "Products" }).waitFor();
  await addMaster("Categories", "Add category", { Name: "QA Specialty Paint" });
  await goto("Products");
  await page.getByRole("button", { name: "Add product", exact: true }).click();
  let modal = page.getByRole("dialog");
  await modal.getByLabel("Name", { exact: true }).fill("QA Interior Paint");
  await modal.getByLabel("Brand", { exact: true }).fill("QA Brand");
  await modal
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Interior Emulsion" });
  await modal.getByRole("button", { name: "Save changes" }).click();
  await modal.waitFor({ state: "hidden" });
  const filter = page.getByLabel("Filter by category");
  await filter.selectOption({ label: "QA Specialty Paint" });
  assert.equal(
    await page
      .getByRole("row")
      .filter({ hasText: "QA Interior Paint" })
      .count(),
    0,
  );
  await filter.selectOption({ label: "Interior Emulsion" });
  await page
    .getByRole("row")
    .filter({ hasText: "QA Interior Paint" })
    .waitFor();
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
  await modal.getByRole("button", { name: "Save changes" }).click();
  await modal.waitFor({ state: "hidden" });
  await addMaster("Customers", "Add customer", {
    Name: "QA Customer", Phone: "03001234560",
  });
  const customerSearch = page.getByLabel("Search customers", {exact:true});
  await customerSearch.fill("unknown");
  await page.getByRole("button", {name:"Clear search"}).click();
  await customerSearch.fill("03001234560");
  const customerDirectory = page.locator(".customer-directory");
  await customerDirectory.locator(".cell-title").filter({hasText:"QA Customer"}).waitFor();
  await customerSearch.clear();
  await page.locator(".toast").waitFor({state:"hidden"});
  await page.screenshot({path:path.join(directory,"customers.png")});
  for (const name of ["Statement","Edit"]) {
    await customerDirectory.getByRole("button",{name, exact:true}).click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({state:"hidden"});
  }
  await addMaster("Suppliers", "Add supplier", { Name: "QA Supplier", Phone: "03001234567", Brand: "QA Brand" });
  let state = await bridge("snapshot");
  const v = state.variants[0],
    customer = state.customers[0];
  await goto("Purchases");
  await page.getByRole("button", { name: "New purchase" }).click();
  modal = page.getByRole("dialog");
  await modal.getByRole("button",{name:/Purchase details/}).click();
  await modal.getByPlaceholder("Type a product name…").fill("interior");
  await modal.getByRole("option", { name: /QA Interior Paint/ }).click();
  await modal.getByLabel("Quantity", { exact: true }).fill("10");
  await modal.getByLabel("Unit cost", { exact: true }).fill("90");
  const receivePurchase = modal.getByRole("button", {name:"Receive purchase"});
  assert(await receivePurchase.isDisabled());
  await modal.getByRole("button",{name:"Cash",exact:true}).click();
  const amountPaid = modal.getByLabel("Amount paid", {exact:true});
  assert.equal(await amountPaid.inputValue(),"900.00");
  await modal.getByLabel("Discount",{exact:true}).fill("10");
  assert.equal(await amountPaid.inputValue(),"890.00");
  await modal.getByLabel("Discount",{exact:true}).fill("0");
  await modal.getByRole("button",{name:"Udhaar",exact:true}).click();
  assert.equal(await amountPaid.inputValue(),"0");
  assert.equal(await modal.getByLabel("Payment account").count(),0);
  await amountPaid.fill("900");
  assert(await receivePurchase.isDisabled());
  await amountPaid.fill("500");
  assert.match(await modal.locator(".purchase-balance strong").innerText(),/400\.00/);
  await receivePurchase.scrollIntoViewIfNeeded();
  await page.screenshot({path:path.join(directory,"purchase-udhaar.png")});
  await modal.getByRole("button", { name: "Receive purchase" }).click();
  await modal.waitFor({ state: "hidden" });
  assert.equal((await bridge("snapshot")).variants[0].stock.quantity, 40000);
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
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({ path: path.join(directory, "pos-products.png") });
  await page.locator(".pos-filter summary").click();
  await page
    .getByRole("button", { name: "Interior Emulsion", exact: true })
    .click();
  await page
    .locator(".product-card")
    .filter({ hasText: "QA Interior Paint" })
    .waitFor();
  await page
    .getByLabel("Search product, brand, colour or shade code")
    .fill("interior paint");
  await page
    .getByLabel("Search product, brand, colour or shade code")
    .press("Enter");
  await page
    .locator(".cart")
    .getByLabel("Customer", { exact: true })
    .selectOption(String(customer.id));
  assert.equal(customer.type, "Retail");
  assert.equal(
    await page
      .getByRole("button", { name: /(Retail|Wholesale) Pricing/i })
      .count(),
    0,
  );
  await page.getByLabel("Discount type").selectOption("amount");
  await page.getByLabel("Discount", { exact: true }).fill("10");
  await page
    .locator(".cart-totals")
    .getByText(/140.00/)
    .waitFor();
  await page.getByLabel("Discount type").selectOption("percent");
  await page.getByLabel("Discount", { exact: true }).fill("10");
  await page.screenshot({ path: path.join(directory, "pos-cart.png") });
  const preQuote = await bridge("snapshot");
  await page.getByRole("button",{name:"Estimate",exact:true}).click();
  assert.equal(await page.locator(".cart-line").count(),0);
  await page.getByLabel("Name on estimate").fill("Walk-in estimate");
  await page.locator(".product-card").filter({hasText:"QA Interior Paint"}).first().click();
  await page.keyboard.press("F9");
  const preview = page.getByRole("dialog",{name:"Estimate preview"});
  assert.equal(await preview.getByLabel("Estimate paper size").inputValue(), preQuote.settings.paperSize);
  await preview.frameLocator("iframe").getByText(/Customer · Walk-in estimate/).waitFor();
  await preview.frameLocator("iframe").locator(".watermark").waitFor();
  await preview.getByLabel("Estimate paper size").selectOption("A5");
  await preview.frameLocator("iframe").getByText(/ESTIMATE · EST-/).waitFor();
  await page.keyboard.press("F9");
  assert.equal(await page.getByRole("button",{name:"Complete sale"}).count(),0);
  await preview.getByRole("button",{name:"Done"}).click();
  assert.equal(await page.locator(".cart-line").count(),0);
  assert.equal(await page.getByLabel("Name on estimate").inputValue(),"");
  await page.getByRole("button",{name:"Sale",exact:true}).click();
  assert.equal(await page.locator(".cart-line").count(),1);
  assert.equal(await page.getByLabel("Discount",{exact:true}).inputValue(),"10");
  const postQuote = await bridge("snapshot");
  for (const key of ["sales","customers","variants","accounts","movements","audits"])
    assert.deepEqual(postQuote[key],preQuote[key]);
  await page.getByRole("button", { name: "Process Sale" }).click();
  await page
    .locator(".pos-payment .grand-total")
    .getByText(/135.00/)
    .waitFor();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByLabel("Discount", { exact: true }).fill("0");
  await page.getByRole("button", { name: "Process Sale" }).click();
  await page
    .locator(".pos-payment")
    .getByLabel("Amount paid", { exact: false })
    .fill("50");
  await app.evaluate(({ app }) => {
    globalThis.paintproPrintJobs = [];
    app.on("browser-window-created", (_event, window) => {
      window.webContents.print = (options, callback) => {
        globalThis.paintproPrintJobs.push(options);
        callback(true);
      };
    });
  });
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await page.getByRole("dialog", { name: "Invoice preview" }).waitFor();
  assert.equal(await page.getByLabel("Invoice paper size").inputValue(), "A4");
  await page
    .frameLocator('iframe[title="Invoice"]')
    .getByText(/Partial payment/)
    .waitFor();
  const bill = page.frameLocator('iframe[title="Invoice"]');
  await bill.getByText("Bin IQBAL Plaza Near Faisal Bank Shewa Adda Swabi").waitFor();
  for (const phone of ["03146954300", "03285819705"])
    await bill.getByText(phone).getByRole("img", {name:"WhatsApp"}).waitFor();
  await bill.getByText("Invoice No. 01").waitFor();
  await bill.getByText("Udhaar Receipt").waitFor();
  await bill.getByText("Adnan Paint Store", { exact: true }).waitFor();
  await bill.locator(".watermark").waitFor();
  await page.screenshot({ path: path.join(directory, "invoice.png") });
  const printJobs = () => app.evaluate(() => globalThis.paintproPrintJobs);
  assert.equal((await printJobs()).length, 0, "Checkout waits for Print");
  await page.getByText("Windows default printer · 1 copy · Single-sided").waitFor();
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await page.getByText("Invoice sent to printer", {exact:true}).waitFor();
  const direct = await printJobs();
  assert.equal(direct.length, 1);
  assert.equal(direct[0].silent, true);
  assert.equal(direct[0].copies, 1);
  assert.equal(direct[0].duplexMode, "simplex");
  assert.equal(direct[0].deviceName, undefined);
  assert.equal(direct[0].pageRanges, undefined, "All pages of the invoice must print");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.locator(".pos-search input:focus").waitFor();
  await page.getByText("Your cart is empty", {exact:true}).waitFor();
  state = await bridge("snapshot");
  assert.equal(state.sales.length, 1);
  assert.equal(state.sales[0].mode, "Retail");
  assert.equal(state.sales[0].total, 15000);
  assert.equal(state.sales[0].outstanding, 10000);
  assert.equal(state.variants[0].stock.quantity, 37000);
  for (const name of [
    "Color Studio",
    "Customer Payments",
    "Supplier Payments",
    "Accounts",
    "Expenses",
    "Staff Management",
    "Brands",
  ]) {
    assert.equal(
      await page
        .locator(".sidebar nav")
        .getByRole("button", { name, exact: true })
        .count(),
      0,
      name,
    );
  }
  await goto("Dashboard");
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({
    path: path.join(directory, "dashboard.png"),
    fullPage: true,
  });
  const privacyReport={ name:"Net profit",from:"2020-01-01",to:"2099-12-31" };
  await assert.rejects(bridge("report",privacyReport),/Unlock Privacy/);
  await assert.rejects(bridge("export",{format:"pdf",report:privacyReport}),/Unlock Privacy/);
  await page.getByRole("button",{name:"Privacy Account"}).click();
  const unlockAdmin=async(password)=>{
    await page.getByLabel("Admin password").fill(password);
    await page.getByRole("button",{name:"Unlock",exact:true}).click();
  };
  await unlockAdmin("incorrect");
  await page.getByText("Incorrect admin password.").waitFor();
  assert.equal(await page.locator(".privacy-cards").count(),0);
  await unlockAdmin("qa-password-123");
  for(const period of ["Weekly","Monthly","Yearly","Daily"]){
    await page.getByRole("button",{name:period,exact:true}).click();
    await page.locator(".privacy-cards").getByText(/150.00/).waitFor();
  }
  await page.getByLabel("Date in period").fill("2020-02-29");
  await page.locator(".privacy-range").filter({hasText:"2020-02-29"}).waitFor();
  await page.getByRole("button",{name:"Today",exact:true}).click();
  await page.locator(".privacy-cards").getByText(/150.00/).waitFor();
  await page.screenshot({path:path.join(directory,"privacy.png")});
  await page.getByRole("button",{name:"Lock now"}).click();
  await page.getByRole("button",{name:"Privacy Account"}).click();
  await page.getByLabel("Admin password").waitFor();
  await page.keyboard.press("Escape");
  await goto("Point of Sale");
  await page.screenshot({
    path: path.join(directory, "pos.png"),
    fullPage: true,
  });
  const pages = [
    "Sales History",
    "Products",
    "Udhaar & Loans",
    "Categories",
    "Inventory",
    "Stock Adjustments",
    "Purchases",
    "Suppliers",
    "Customers",
    "Reports",
    "Settings",
  ];
  for (const name of pages) {
    await goto(name);
    await page.locator(".topbar .pos-clock").waitFor();
    assert.equal(await page.locator(".topbar input").count(), 0);
    if (name === "Settings") {
      const settings = page.locator(".preferences-page");
      await settings.locator(".image-upload img").waitFor();
      await page.screenshot({path:path.join(directory, "settings.png")});
      const shop = settings.getByLabel("Shop name", {exact:true});
      const original = await shop.inputValue();
      await shop.fill("Cancel this change");
      await settings.getByRole("button",{name:"Cancel",exact:true}).click();
      assert.equal(await shop.inputValue(),original);
      await settings.getByRole("button",{name:"Quick guide"}).click();
      await page.getByRole("dialog").waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({state:"hidden"});
      for (const tab of ["Users","Units","Customer prices","Audit log","Store & preferences"]) {
        const button = settings.getByRole("button",{name:tab,exact:true});
        await button.click();
        assert.equal(await button.getAttribute("aria-pressed"),"true");
      }
      assert.equal(await shop.inputValue(),original);
    }
    if (name === "Reports") {
      const reports = page.locator(".reports-page");
      await reports.locator(".report-summary").waitFor();
      assert.equal(await reports.locator("nav button").count(), 19);
      await reports.getByRole("button", {name:"Excel", exact:true}).waitFor();
      await reports.getByRole("button", {name:"Download PDF", exact:true}).waitFor();
      await page.screenshot({path:path.join(directory,"reports.png")});
      await reports.getByRole("button",{name:"Colour-wise inventory"}).click();
      await reports.locator(".report-summary").waitFor();
      await reports.getByRole("button", {name:"Monthly sales"}).click();
      await reports.getByLabel("Full month").fill("2024-02");
      assert.equal(await reports.getByLabel("From date").inputValue(), "2024-02-01");
      assert.equal(await reports.getByLabel("To date").inputValue(), "2024-02-29");
      await app.evaluate(({ dialog }, dir) => {
        dialog.showSaveDialog = async (_, options) => ({
          canceled: false, filePath: dir + "/" + options.defaultPath,
        });
      }, directory);
      await reports.getByRole("button", {name:"Download PDF"}).click();
      await page.getByText("PDF report saved", {exact:true}).waitFor();
      const monthlyPdf = await fs.readFile(path.join(directory, "Monthly-sales-2024-02.pdf"));
      assert.equal(monthlyPdf.subarray(0,4).toString(), "%PDF");
      await reports.getByLabel("From date").fill("2020-01-01");
      await reports.getByRole("button", {name:"Generate report"}).click();
      await reports.locator(".report-summary").getByText(/2020-01-01/).waitFor();
    }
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
    report: {...privacyReport,privacyToken:(await bridge("unlockPrivacy",{password:"qa-password-123"})).token},
  });
  for (const format of ["A4", "58", "80", "A5"]) {
    await bridge("print", { id: 1, format, operation: "pdf" });
    await fs.rename(
      path.join(directory, "Invoice-01.pdf"),
      path.join(directory, `invoice-${format}.pdf`),
    );
    const pdf = (
      await fs.readFile(path.join(directory, `invoice-${format}.pdf`))
    ).toString("latin1");
    const media = pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
    if (format === "A4") assert(Math.abs(Number(media?.[2]) - (297 / 25.4) * 72) < 2);
    if (format === "A5")
      assert(Math.abs(Number(media?.[2]) - (210 / 25.4) * 72) < 2);
    assert(media, `PDF page dimensions: ${format}`);
    const expectedWidth =
      ((format === "A4" ? 210 : format === "A5" ? 148 : Number(format)) /
        25.4) *
      72;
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
  assert.equal((await printJobs()).length, 1, "PDF export must not submit a print job");
  for (const format of ["A4", "58", "80", "A5"])
    await bridge("print", { id: 1, format, operation: "print" });
  const jobs = (await printJobs()).slice(1);
  assert.equal(jobs.length, 4);
  assert(jobs.every(job => job.silent && job.duplexMode === "simplex"));
  assert.equal(jobs[0].pageSize, "A4");
  assert.equal(jobs[3].pageSize, "A5");
  assert.equal(jobs[1].pageSize.width, 58000);
  assert.equal(jobs[2].pageSize.width, 80000);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.getPrintersAsync =
      async () => [{ name: "QA-Thermal", displayName: "QA Receipt Printer" }];
  });
  await goto("Settings");
  await page.getByRole("button", { name: "Billing & printing" }).click();
  await page.getByLabel("Send sales directly to the Windows default printer").uncheck();
  await page.getByRole("button", { name: "Save billing settings" }).click();
  await page.getByText("Billing settings saved", { exact: true }).waitFor();
  await bridge("print", { id: 1, format: "A5", operation: "print" });
  assert.equal((await printJobs()).at(-1).silent, false);
  await page.getByLabel("Invoice printer").selectOption("QA-Thermal");
  await page.getByLabel("Default paper size").selectOption("80");
  await page.getByLabel("Copies per invoice").selectOption("2");
  await page.getByLabel("Print automatically after each sale").check();
  await page.getByRole("button", { name: "Save billing settings" }).click();
  await page.getByText("Billing settings saved", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Print test page" }).click();
  await page.getByText("Test page sent", { exact: true }).waitFor();
  await bridge("print", { id: 1, format: "80", operation: "print" });
  const configured = await app.evaluate(() =>
    globalThis.paintproPrintJobs.slice(-2),
  );
  assert.equal(configured[0].copies, 1);
  assert.equal(configured[1].copies, 2);
  assert.equal(configured[1].deviceName, "QA-Thermal");
  assert.equal(configured[1].silent, true);
  assert.equal(configured[1].duplexMode, "simplex");
  const namedJobs = (await printJobs()).length;
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].webContents.getPrintersAsync = async () => [];
  });
  await assert.rejects(bridge("print", { id: 1, format: "A5", operation: "print" }), /saved printer is unavailable/);
  assert.equal((await printJobs()).length, namedJobs, "Never reroute a missing saved printer");
  await page.getByRole("button", { name: "Cashiers", exact: true }).click();
  await page.getByRole("button", { name: "Add cashier" }).click();
  const cashierForm = page.getByRole("dialog");
  await cashierForm.getByLabel("Name", { exact: true }).fill("QA Cashier");
  await cashierForm.getByLabel("Username", { exact: true }).fill("counter");
  await cashierForm
    .getByLabel("Password", { exact: true })
    .fill("qa-cashier-12345");
  await cashierForm.getByLabel("Your admin password").fill("qa-password-123");
  await cashierForm.getByRole("button", { name: "Save changes" }).click();
  await cashierForm.waitFor({ state: "hidden" });
  const beforeStock = (await bridge("snapshot")).variants[0].stock.quantity;
  const admin = page;
  const pending = app.waitForEvent("window");
  await admin.getByRole("button", { name: "Open Cashier POS" }).click();
  page = await pending;
  page.setDefaultTimeout(15000);
  page.on("pageerror", (error) => errors.push(error.message));
  await app.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows())
      win.webContents.getPrintersAsync = async () => [
        { name: "QA-Thermal", displayName: "QA Receipt Printer" },
      ];
  });
  await gotoAdminDashboard();
  async function gotoAdminDashboard() {
    await admin
      .locator(".sidebar nav")
      .getByRole("button", { name: "Dashboard", exact: true })
      .click();
    await admin.locator(".dashboard-metric").first().waitFor();
  }
  const salesBefore = await admin
    .locator(".dashboard-metric strong")
    .first()
    .innerText();
  assert.equal(await admin.getByText("Total Stock Items", {exact:true}).count(),0);
  const valueCard = admin.getByRole("button", {name:/Inventory Value/}).locator("strong");
  const cents = text => Math.round(Number(text.replace(/[^0-9.-]/g,""))*100);
  const costBefore = cents(await valueCard.innerText());
  await page.locator(".signin").waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await page.screenshot({ path: path.join(directory, "signin.png") });
  await page.getByRole("button", { name: "Forgot Password?" }).click();
  await page.getByRole("button", { name: "Back to sign in" }).click();
  await page.getByRole("button", { name: "Show password" }).click();
  assert.equal(
    await page.locator("input[name=password]").getAttribute("type"),
    "text",
  );
  await page.getByRole("button", { name: "Hide password" }).click();
  await page.getByLabel("Remember me").check();
  await page.locator("input[name=username]").fill("counter");
  await page.locator("input[name=password]").fill("qa-cashier-12345");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".pos-shell .pos-layout").waitFor();
  assert.deepEqual(
    await page.locator(".sidebar nav button").allTextContents(),
    ["POS"],
  );
  await page
    .locator(".sidebar")
    .getByRole("button", { name: "POS", exact: true })
    .click();
  await assert.rejects(bridge("unlockPrivacy",{password:"qa-password-123"}));
  await page.locator(".pos-clock").waitFor();
  assert.equal(await page.locator(".global-search").count(), 0);
  await page.keyboard.press("Control+k");
  assert.equal(await page.locator(".pos-search input:focus").count(), 1);
  await page.locator(".pos-banner").waitFor();
  assert.equal(await page.locator("#discount").count(), 0);
  const adminCall = (action, payload = {}) =>
    admin.evaluate(
      ({ action, payload }) => window.paintpro.call(action, payload),
      { action, payload },
    );
  await adminCall("saveMaster", {
    entity: "product",
    values: {
      id: v.productId,
      name: "Updated Interior Paint",
      colour:"Cream", shadeCode:"CR-001", swatch:"#fffdd0",
      categoryId: v.product.categoryId,
    },
  });
  await page
    .locator(".product-card")
    .getByText(/Updated Interior Paint.*CR-001/)
    .waitFor();
  await adminCall("saveMaster", {
    entity: "customer",
    values: { name: "Linked customer" },
  });
  await page
    .locator(".cart option")
    .filter({ hasText: "Linked customer" })
    .waitFor({ state: "attached" });
  await assert.rejects(bridge("openCashier"));
  const cashier = await bridge("snapshot");
  assert.deepEqual(cashier.user.permissions, ["sale"]);
  assert.equal(await page.getByText("Inventory Value",{exact:true}).count(),0);
  assert.equal(cashier.sales.length, 0);
  assert.equal(
    await page
      .getByRole("button", { name: /(Retail|Wholesale) Pricing/i })
      .count(),
    0,
  );
  await assert.rejects(bridge("invoice", { id: 1, format: "80" }));
  await page.context().setOffline(true);
  await page.screenshot({
    path: path.join(directory, "cashier.png"),
    fullPage: true,
  });
  await page
    .getByLabel("Search product, brand, colour or shade code")
    .fill("CR-001");
  await page
    .getByLabel("Search product, brand, colour or shade code")
    .press("Enter");
  await page.getByRole("button", { name: "Process Sale" }).click();
  await page.getByRole("button", { name: "Udhaar / Partial" }).click();
  assert.equal(
    await page.getByRole("button", { name: /Complete sale/ }).isDisabled(),
    true,
  );
  await page.getByRole("button", { name: "Pay in full", exact: true }).click();
  const jobCount = await app.evaluate(
    () => globalThis.paintproPrintJobs.length,
  );
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await page.getByRole("dialog", { name: "Invoice preview" }).waitFor();
  await page
    .getByText("Sale saved and sent to printer", { exact: true })
    .waitFor();
  assert.equal(
    await app.evaluate(() => globalThis.paintproPrintJobs.length),
    jobCount + 1,
  );
  await page.getByRole("button", { name: "Print", exact: true }).click();
  await page.getByText("Invoice sent to printer", { exact: true }).waitFor();
  const cashierJobs = await printJobs();
  assert.equal(cashierJobs.length, jobCount + 2);
  assert(cashierJobs.slice(-2).every(job => job.deviceName === "QA-Thermal" &&
    job.silent && job.duplexMode === "simplex" && job.copies === 2));
  assert.equal(
    (await bridge("snapshot")).variants[0].stock.quantity,
    beforeStock - 1000,
  );
  await admin.waitForFunction(
    before => document.querySelector(".dashboard-metric strong").innerText !== before,
    salesBefore,
    { timeout: 5000 },
  );
  assert.equal((await adminCall("snapshot")).user.role, "Admin");
  const cashierSale = (await adminCall("snapshot")).sales[0];
  assert.equal(cashierSale.userId, cashier.user.id);
  assert(cashierSale.cogs > 0);
  assert.equal(cents(await valueCard.innerText()),costBefore - cashierSale.cogs);
  await admin.getByRole("button",{name:/Inventory Value/}).click();
  const stockSummary = admin.locator(".inventory-stock");
  await stockSummary.getByText("Total Stock Items", {exact:true}).waitFor();
  const currentStock = await adminCall("snapshot", {view:"workspace"});
  const units = currentStock.variants.reduce((n,v) => n+(v.stock?.quantity || 0),0)/1000;
  assert.equal(Number((await stockSummary.locator("strong").innerText()).replaceAll(",","")),units);
  const delta = currentStock.activity.stockDelta/1000;
  assert.equal(await stockSummary.locator(".stock-change").innerText(),
    delta ? (delta>0?"+":"")+delta.toLocaleString("en")+" today" : "No change");
  assert.equal(await page.getByLabel("Invoice paper size").inputValue(), "80");
  assert.deepEqual(errors, []);
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0 });
  });
  await app.close();
  app = null;
  app = await electron.launch({
    ...(packaged
      ? {
          executablePath: path.resolve(
            process.env.PAINTPRO_TEST_EXE ||
              "release/win-unpacked/PaintPro.exe",
          ),
          args: [],
        }
      : { args: ["."] }),
    env,
    cwd: packaged ? directory : process.cwd(),
  });
  page = await app.firstWindow();
  assert.equal(
    await page.locator("input[name=username]").inputValue(),
    "counter",
  );
  assert.equal(await page.locator("input[name=password]").inputValue(), "");
  await page.getByLabel("Remember me").uncheck();
  await page.locator("input[name=username]").fill("qaadmin");
  await page.locator("input[name=password]").fill("qa-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".sidebar").waitFor();
  assert.equal((await bridge("snapshot")).sales.length, 2);
  assert.equal((await bridge("snapshot")).sales[0].userId, cashier.user.id);
  await goto("Sales History");
  await page.getByRole("cell", { name: "QA Cashier", exact: true }).waitFor();
  await page.screenshot({ path: path.join(directory, "sales-history.png") });
  const saleRows = page.locator(".history-list tbody tr");
  assert.equal(await saleRows.count(), 2);
  await page.getByLabel("Payment status").selectOption("Partial");
  assert.equal(await saleRows.count(), 1);
  await page.getByLabel("Search sales").fill("QA Cashier");
  await page.getByText("No matching invoices").waitFor();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByLabel("Invoice period").selectOption("today");
  await page.getByLabel("Search sales").fill("QA Cashier");
  assert.equal(await saleRows.count(), 1);
  await saleRows.getByRole("button", { name: "View", exact: true }).click();
  await page.getByRole("button", { name: "Return items" }).waitFor();
  await page.getByRole("button", { name: "Invoice & print" }).click();
  await page.getByRole("dialog", { name: "Invoice preview" }).waitFor();
  await page.getByRole("button", { name: "Close dialog" }).click();
  assert.equal((await bridge("snapshot")).settings.printerName, "QA-Thermal");
  await goto("Products");
  await page.locator(".catalog-page").waitFor();
  await page.screenshot({ path: path.join(directory, "products.png") });
  await page.getByLabel("Filter by brand").selectOption({ label: "QA Brand" });
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.getByLabel("Filter by status").selectOption("archived");
  await page.getByText("No matching records").waitFor();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  const productRow = page
    .getByRole("row")
    .filter({ hasText: "Updated Interior Paint" });
  await productRow.getByRole("button", { name: "Edit", exact: true }).click();
  assert.equal(
    await page
      .getByRole("dialog")
      .getByLabel("Name", { exact: true })
      .inputValue(),
    "Updated Interior Paint",
  );
  await page.keyboard.press("Escape");
  await productRow.locator(".package-link").click();
  await page.locator(".catalog-chip").waitFor();
  assert.equal(await page.locator(".catalog-page tbody tr").count(), 1);
  await page.getByLabel("Search catalog").fill("1 L tin");
  await page.getByText("1 L tin · L", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.screenshot({ path: path.join(directory, "packaging.png") });
  await productRow.getByRole("button", { name: "Edit", exact: true }).click();
  assert.equal(
    await page
      .getByRole("dialog")
      .getByLabel("Retail price", { exact: false })
      .inputValue(),
    "150",
  );
  await page.keyboard.press("Escape");
  const stockNow = async () =>
    (await bridge("snapshot")).variants.find((pack) => pack.id === v.id).stock
      .quantity;
  const startingStock = await stockNow();
  await goto("Purchases");
  await page.getByRole("button", { name: "New purchase" }).click();
  modal = page.getByRole("dialog");
  await modal.getByLabel("Purchase status").selectOption("ORDERED");
  await modal.getByRole("button",{name:/Purchase details/}).click();
  await modal.getByPlaceholder("Type a product name…").fill("interior");
  await modal.getByRole("option", { name: /Updated Interior Paint/ }).click();
  await modal.getByLabel("Quantity", { exact: true }).fill("3");
  await modal.getByLabel("Unit cost", { exact: true }).fill("90");
  await modal.getByRole("button", { name: "Save purchase order" }).click();
  await modal.waitFor({ state: "hidden" });
  assert.equal(await stockNow(), startingStock);
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({ path: path.join(directory, "purchases.png") });
  await page.getByRole("button", { name: "Pending", exact: true }).click();
  await page.getByLabel("Search purchases").fill("Updated Interior");
  await page.getByRole("button", { name: "Receive", exact: true }).click();
  await page.getByText("Order received into stock", { exact: true }).waitFor();
  assert.equal(await stockNow(), startingStock + 3000);
  await goto("Stock Adjustments");
  await page.getByRole("button", { name: "Record damage" }).click();
  await modal.getByRole("combobox", { name: "Product & packaging" }).fill("Updated Interior");
  await modal.getByRole("option", { name: /Updated Interior Paint/ }).first().click();
  await modal.getByLabel("Damaged quantity").fill("2");
  await modal.getByLabel("Reason").fill("Damaged tins");
  await modal.getByRole("button", { name: "Record change" }).click();
  await modal.waitFor({ state: "hidden" });
  assert.equal(await stockNow(), startingStock + 1000);
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({ path: path.join(directory, "adjustments.png") });
  await page.getByLabel("Filter movement type").selectOption("DAMAGE");
  await page.getByLabel("Search adjustments").fill("Damaged tins");
  await page.getByRole("button", { name: "View ledger" }).click();
  await modal.getByText("Updated Interior Paint").waitFor();
  await page.keyboard.press("Escape");
  await goto("Inventory");
  await page.screenshot({ path: path.join(directory, "inventory.png") });
  await page.locator(".topbar .pos-clock").waitFor();
  await page.getByLabel("Search inventory").fill("Updated Interior");
  const brandFilter = page.getByLabel("Inventory brand");
  if (await brandFilter.locator("option").count() > 1) {
    await brandFilter.selectOption({ index: 1 });
    await brandFilter.selectOption("");
  }
  await page
    .getByLabel("Stock level", { exact: true })
    .selectOption({ label: "In stock" });
  await page.getByRole("button", { name: "View ledger" }).click();
  await modal.getByText("Damaged tins").waitFor();
  await page.keyboard.press("Escape");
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
  await page.getByLabel("Current admin password").fill("qa-password-123");
  await page.getByRole("button",{name:"Choose backup",exact:true}).click();
  await page.locator("input[name=username]").waitFor();
  await page.locator("input[name=username]").fill("qaadmin");
  await page.locator("input[name=password]").fill("qa-password-123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".sidebar").waitFor();
  assert.equal((await bridge("snapshot")).sales.length, 1);
  await goto("Categories");
  await page.locator(".category-grid").waitFor();
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({ path: path.join(directory, "categories.png") });
  await page.getByLabel("Category contents").selectOption("used");
  await page.getByLabel("Search categories").fill("QA Interior Paint");
  assert.equal(await page.locator(".category-tile").count(), 1);
  await page.getByRole("button", { name: "View Interior Emulsion" }).click();
  await page.getByRole("dialog").getByText("QA Interior Paint").waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Add product" })
    .click();
  assert.equal(
    await page
      .getByRole("dialog")
      .getByLabel("Category", { exact: true })
      .locator("option:checked")
      .innerText(),
    "Interior Emulsion",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page
    .getByRole("dialog")
    .locator('input[type=file][aria-label="Category image"]')
    .waitFor({ state: "attached" });
  await page.keyboard.press("Escape");
  await goto("Udhaar & Loans");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Collect");
  await page.getByLabel("Payment amount").fill("25");
  await click("Record payment");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal((await bridge("snapshot")).customers[0].balance, 7500);
  await click("Supplier Udhaar");
  await click("Pay");
  await page.getByLabel("Payment amount").fill("50");
  await click("Record payment");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal((await bridge("snapshot")).suppliers[0].balance, 35000);
  await click("Borrow from supplier");
  await page.getByLabel("Supplier", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Loan amount").fill("200");
  await click("Record loan");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  await click("Pay");
  assert.equal(await page.getByLabel("Apply to").inputValue(), "");
  assert.equal(await page.getByLabel("Payment amount").isDisabled(), true);
  await page.getByLabel("Apply to").selectOption("loan");
  await page.getByText("Money out to supplier").waitFor();
  await page.getByLabel("Payment amount").fill("50");
  await click("Record payment");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal((await bridge("snapshot")).suppliers[0].loanBalance, 15000);
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({ path: path.join(directory, "supplier-udhaar.png") });
  await click("Customer Udhaar");
  await click("Lend to customer");
  await page.getByLabel("Customer", { exact: true }).selectOption({ index: 1 });
  await page.getByLabel("Loan amount").fill("250");
  await click("Record loan");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  assert.equal((await bridge("snapshot")).customers[0].balance, 32500);
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({ path: path.join(directory, "udhaar.png") });
  await page.getByLabel("Balance filter").selectOption("settled");
  await page.getByText("No matching balances").waitFor();
  await page.getByLabel("Balance filter").selectOption("loans");
  await page.getByLabel("Search balances").fill("QA Customer");
  await click("Collect");
  assert.equal(await page.getByLabel("Apply to").inputValue(), "loan");
  await page.getByLabel("Payment amount").fill("100");
  await page.getByText("Money in from customer").waitFor();
  await page.screenshot({path:path.join(directory,"customer-repayment.png")});
  await click("Record payment");
  await page.getByRole("dialog").waitFor({state:"hidden"});
  const repaidCustomer = (await bridge("snapshot")).customers[0];
  assert.equal(repaidCustomer.loanBalance, 15000);
  assert.equal(repaidCustomer.balance, 22500);
  await click("Statement");
  await page.getByRole("dialog").waitFor();
  await page.getByText(/Repayment from customer/).waitFor();
  await page.keyboard.press("Escape");
  await goto("Purchases");
  await click("New purchase");
  await click("Add supplier");
  const editor = page.getByRole("dialog").last();
  await editor.getByLabel("Name", { exact: true }).fill("Direct supplier");
  await editor.getByLabel("Phone", { exact: true }).fill("03101234567");
  await editor.getByLabel("Brand", { exact: true }).fill("Direct brand");
  await click("Save changes");
  assert.equal(await page.locator(".purchase-setup .badge").count(), 0);
  assert.equal(await page.getByRole("button", {name:"Add pack", exact:true}).count(), 0);
  await click("New product & pack");
  assert.equal(await editor.locator("input[type=file]").count(), 0);
  assert.equal(
    await editor.getByLabel("Brand name").inputValue(),
    "Direct brand",
  );
  const sizeCategory=editor.getByLabel("Category",{exact:true});
  const packField=name=>editor.getByLabel(name,{exact:true});
  await sizeCategory.selectOption({label:"Paint Spray"});
  await packField("Colour").fill("Blue");
  await packField("Shade code").fill("123");
  await sizeCategory.selectOption({label:"Turpentine"});
  assert.deepEqual(await editor.locator(".pack-row strong").allTextContents(), ["Small", "Medium", "Large"]);
  for (const size of ["Small", "Medium", "Large"]) {
    assert.equal(await packField(size+" unit").locator("option:checked").innerText(),"pc");
    assert.ok(await packField(size+" unit").isDisabled());
  }
  for (const label of [
    "Distemper", "Interior Wall Putty", "Exterior Wall Putty", "Sealer", "Wall Sealer",
    "Undercoat Primer", "Red Ox", "Paint Remover", "Varnish", "Aluminium Paint",
    "Chonnatube", "Lacquer", "Polyurethane Varnish", "SUNRISE Flexi Coat Paint", "Thinners",
    "Turpentine", "Roller", "Roll Buff", "Stick Roller", "Waterproof Regmal", "Patta Regmal", "Chuna", "Neel", "Gilo",
  ]) {
    await sizeCategory.selectOption({label});
    if (label === "Red Ox")
      assert.deepEqual(await editor.locator(".pack-row strong").allTextContents(), ["Gallon", "Quarter"]);
    if (["Roller", "Roll Buff", "Stick Roller"].includes(label)) {
      const sizes = label === "Stick Roller" ? ["3 m", "4 m"] : ["Piece"];
      assert.deepEqual(await editor.locator(".pack-row strong").allTextContents(), sizes);
      for (const size of sizes) {
        assert.equal(await packField(size+" unit").locator("option:checked").innerText(),"pc");
        assert.ok(await packField(size+" unit").isDisabled());
        assert.equal(await packField(size+" quantity").getAttribute("step"),"1");
      }
    }
    for (const field of ["Colour","Shade code","Preview"]) assert.equal(await packField(field).count(),0);
  }
  assert.deepEqual(await editor.locator(".pack-row strong").allTextContents(), ["1000 g", "500 g", "100 g"]);
  await sizeCategory.selectOption({label:"Brushes"});
  for (const label of ["Colour", "Shade code", "Preview"]) assert.equal(await packField(label).count(), 0);
  assert.equal(await editor.getByText("Capacity", {exact:true}).count(), 0);
  assert.equal(await packField("2 inch unit").locator("option:checked").innerText(),"pc");
  await editor.getByLabel("Product name").fill("Flat Brush");
  await packField("2 inch quantity").fill("6");
  await packField("2 inch purchase price").fill("120");
  await packField("2 inch selling price").fill("150");
  await page.locator(".toast").waitFor({state:"hidden"});
  await page.screenshot({path:path.join(directory,"brushes.png")});
  await editor.getByRole("button",{name:"Add size",exact:true}).click();
  await packField("Custom 1 pack size").fill("3.5 inch");
  await sizeCategory.selectOption({label:"Paint Spray"});
  for (const label of ["Colour", "Shade code", "Preview"]) assert.equal(await packField(label).count(), 1);
  assert.equal(await editor.getByText("Capacity", {exact:true}).count(), 0);
  const spraySizes = ["250 ml", "300 ml", "400 ml", "450 ml"];
  assert.deepEqual(await editor.locator(".pack-row strong").allTextContents(), spraySizes);
  for (const size of spraySizes) {
    assert.equal(await packField(size+" unit").locator("option:checked").innerText(),"L");
    assert.equal(await packField(size+" quantity").inputValue(),"");
  }
  assert.equal(await packField("Custom 1 pack size").count(),0);
  for (const label of ["Undercoat Primer", "Paint Remover"]) {
    await sizeCategory.selectOption({label});
    await packField("Quarter quantity").waitFor();
    await packField("Gallon quantity").waitFor();
    assert.equal(await packField("250 ml quantity").count(),0);
    assert.equal(await packField("Balti quantity").count(),0);
  }
  await editor.getByLabel("Product name").fill("Paint Remover");
  await packField("Quarter quantity").fill("4");
  await packField("Quarter purchase price").fill("300");
  await packField("Quarter selling price").fill("400");
  await page.screenshot({path:path.join(directory,"remover.png")});
  await editor
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Paint" });
  await editor.getByLabel("Product name").fill("Direct enamel");
  await editor.getByLabel("Colour",{exact:true}).fill("Sky Blue");
  await editor.getByLabel("Shade code").fill("SB-103");
  assert.equal(await editor.locator('[aria-label$=" capacity"]').count(), 0);
  await editor.getByLabel("Gallon quantity").fill("5");
  await editor.getByLabel("Gallon purchase price").fill("80");
  await editor.getByLabel("Gallon selling price").fill("120");
  await editor.getByLabel("Quarter quantity").fill("2");
  await editor.getByLabel("Quarter purchase price").fill("20");
  await editor.getByLabel("Quarter selling price").fill("35");
  await editor.getByText("Wholesale prices (optional)").click();
  await editor.getByLabel("Gallon wholesale price").fill("100");
  await editor
    .locator(".total-banner")
    .getByText(/440\.00/)
    .waitFor();
  await editor.getByText("Wholesale prices (optional)").click();
  await page.locator(".toast").waitFor({state:"hidden"});
  await page.screenshot({
    path: path.join(directory, "new-purchase-product.png"),
  });
  assert.equal(await editor.getByLabel("Gallon (L)",{exact:true}).inputValue(),"4");
  assert.equal(await editor.getByLabel("Quarter (L)",{exact:true}).inputValue(),"1");
  await click("Add to purchase");
  assert.equal(await page.getByRole("dialog",{name:"New pack measurement"}).count(),0);
  await page.locator(".purchase-product-form").waitFor({ state: "hidden" });
  assert.equal(await page.locator(".purchase-dialog .line-editor, .purchase-adjustments").count(),0);
  await editor.getByRole("button",{name:/Purchase details/}).click();
  assert.match(
    await page.locator(".purchase-product input").first().inputValue(),
    /Direct enamel.*Gallon/,
  );
  assert.equal(
    await page.getByLabel("Quantity", { exact: true }).first().inputValue(),
    "5",
  );
  assert.equal(await page.getByLabel("Unit cost").first().inputValue(), "80");
  await editor.getByRole("button",{name:/Purchase details/}).click();
  const fresh = (await bridge("snapshot")).variants.find(
    (v) => v.product.name === "Direct enamel" && v.packageSize==="Gallon",
  );
  assert.equal(fresh.stock?.quantity ?? 0, 0);
  assert.equal(fresh.capacity, 4000);
  assert.equal(fresh.retail, 12000);
  assert.equal(fresh.wholesale, 10000);
  assert.equal(fresh.product.category.name, "Paint");
  await editor.getByRole("button",{name:"Cash",exact:true}).click();
  assert.equal(await editor.getByLabel("Amount paid", { exact: true }).inputValue(),"440.00");
  await click("Receive purchase");
  await page.getByRole("dialog").waitFor({ state: "hidden" });
  const directStock = async () =>
    (await bridge("snapshot")).variants.find(
      (i) => i.product.name === "Direct enamel" && i.packageSize==="Gallon",
    ).stock.quantity;
  assert.equal(await directStock(), 5000);
  await goto("Suppliers");
  await page.locator(".toast").waitFor({ state: "hidden" });
  const directorySearch = page.getByLabel("Search suppliers", { exact: true });
  await directorySearch.waitFor();
  await page.screenshot({ path: path.join(directory, "suppliers.png") });
  await directorySearch.fill("03101234567");
  assert.equal(await page.locator(".supplier-directory tbody tr").count(), 1);
  await page.getByRole("button", { name: "Statement", exact: true }).click();
  await page.getByRole("dialog").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  assert.equal(await editor.getByLabel("Name", { exact: true }).inputValue(), "Direct supplier");
  await page.keyboard.press("Escape");
  await goto("Point of Sale");
  await page.locator(".pos-search input").fill("SB-103");
  await page.locator(".product-card").getByText(/Sky Blue.*SB-103/).first().waitFor();
  assert.equal(await page.locator(".product-card").count(),2);
  await page.screenshot({path:path.join(directory,"shade-pos.png")});
  await page.locator(".product-card").filter({hasText:"Gallon"}).click();
  await page.locator(".add-pos-customer").click();
  await editor.getByLabel("Name", { exact: true }).fill("Credit customer");
  assert.equal(await editor.getByLabel("Credit limit").count(), 0);
  await click("Save changes");
  await click("Process Sale");
  await click("Udhaar / Partial");
  await page.screenshot({ path: path.join(directory, "credit-checkout.png") });
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await page
    .frameLocator('iframe[title="Invoice"]')
    .getByText("Udhaar", { exact: true })
    .waitFor();
  await click("Close dialog");
  assert.equal(await directStock(), 4000);
  assert.equal((await bridge("snapshot")).variants.find(v=>v.product.shadeCode==="SB-103" && v.packageSize==="Quarter").stock.quantity,2000);
  await goto("Udhaar & Loans");
  const creditRow = page
    .getByRole("row")
    .filter({ hasText: "Credit customer" });
  await creditRow.getByText("120.00", { exact: false }).first().waitFor();
  await creditRow.getByRole("button", { name: "Statement" }).click();
  await editor.getByRole("table", { name: /Items bought on invoice/ })
    .getByText(/Direct enamel.*Gallon/).waitFor();
  await editor.getByText((await bridge("snapshot")).sales[0].number,{exact:true}).first().waitFor();
  await page.keyboard.press("Escape");
  await goto("Point of Sale");
  await click("Return");
  await editor.getByPlaceholder(/Find invoice/).fill("Credit customer");
  await click("Return items");
  await click("Return all remaining");
  await editor
    .locator(".return-summary")
    .getByText(/120.00/)
    .first()
    .waitFor();
  await editor.getByLabel("Return reason").fill("Unused paint");
  await page.screenshot({ path: path.join(directory, "sales-return.png") });
  await click("Record return");
  await page
    .frameLocator('iframe[title="Invoice"]')
    .getByText("Returned", { exact: true })
    .waitFor();
  assert.equal(await directStock(), 5000);
  const afterReturn = await bridge("snapshot");
  assert.equal(
    afterReturn.customers.find((c) => c.name === "Credit customer").balance,
    0,
  );
  assert.equal(afterReturn.sales[0].outstanding, 0);
  assert.equal(afterReturn.sales[0].returns[0].refund, 0);
  await click("Close dialog");
  await goto("Sales History");
  await page.getByLabel("Payment status").selectOption("FullReturn");
  const returnedRow = page
    .locator(".history-list tbody tr")
    .filter({ has: page.getByText(afterReturn.sales[0].number, {exact:true}) });
  await returnedRow.getByRole("button", { name: "View", exact: true }).click();
  await editor.getByText(/Returned .*1 of 1/).waitFor();
  await click("Close dialog");
  await returnedRow
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await click("Cancel");
  await returnedRow
    .getByRole("button", { name: "Delete", exact: true })
    .click();
  await click("Delete sale");
  await returnedRow.waitFor({ state: "hidden" });
  await click("Deleted sales");
  await returnedRow
    .getByRole("button", { name: "Restore", exact: true })
    .click();
  await returnedRow.waitFor({ state: "hidden" });
  await click("Back to sales");
  await returnedRow.waitFor();
  assert.equal(await directStock(), 5000);
  await page.screenshot({
    path: path.join(directory, "returned-invoices.png"),
  });
  const emptyCategory = await bridge("saveMaster", {entity:"category", values:{name:"QA Disposable"}});
  await bridge("saveMaster", {entity:"product", values:{name:"QA Unused", categoryId:emptyCategory.id}});
  await page.reload();
  await goto("Products");
  await page.getByLabel("Search catalog").fill("QA Unused");
  const removeProduct = page.getByRole("button", {name:/Delete product QA Unused/});
  await removeProduct.click();
  await editor.getByRole("button", {name:"Cancel"}).click();
  await removeProduct.click();
  await editor.getByRole("button", {name:"Delete product",exact:true}).click();
  await removeProduct.waitFor({state:"detached"});
  await goto("Categories");
  const removeCategory = page.getByRole("button", {name:"Delete category QA Disposable"});
  await removeCategory.click();
  await editor.getByRole("button", {name:"Delete category",exact:true}).click();
  await removeCategory.waitFor({state:"detached"});
  const cleaned = await bridge("snapshot");
  assert(!cleaned.products.some(p=>p.name==="QA Unused"));
  assert(!cleaned.categories.some(c=>c.name==="QA Disposable"));
  await goto("Stock Adjustments");
  await page.getByRole("button", {name:/Convert packs/}).click();
  await editor.getByRole("combobox", {name:"Product & packaging"}).fill("Direct enamel");
  await editor.getByRole("option", {name:/Direct enamel.*Gallon/}).click();
  await editor.getByLabel("Packs to convert").fill("1");
  await editor.getByLabel("Output packaging").selectOption({label:"Quarter"});
  await editor.getByLabel("Reason").fill("Repack a four-litre gallon");
  const gallonsBefore = await directStock();
  await editor.getByRole("button", {name:"Record change"}).click();
  await editor.waitFor({state:"hidden"});
  assert.equal(await directStock(), gallonsBefore - 1000);
  assert.equal((await bridge("snapshot")).variants.find(v=>v.product.shadeCode==="SB-103" && v.packageSize==="Quarter").stock.quantity,6000);
  const paintCategory = afterReturn.categories.find((c) => c.name === "Paint");
  const sheetCategory = afterReturn.categories.find((c) => c.name === "WetherSheet");
  for (const category of [paintCategory, sheetCategory])
    await bridge("saveMaster", {
      entity: "product",
      values: { name: "Size test " + category.name, categoryId: category.id },
    });
  await page.reload();
  await goto("Categories");
  await page.getByRole("button", { name: "View Paint", exact: true }).click();
  await editor
    .getByRole("row")
    .filter({ hasText: "Size test Paint" })
    .getByRole("button", { name: "Add package", exact: true })
    .click();
  const size = editor.getByLabel("Package size / label", { exact: true });
  assert.deepEqual(await size.locator("option").allTextContents(), [
    "Select size",
    "Balti",
    "Gallon",
    "Quarter",
    "Pound",
  ]);
  await size.selectOption("Pound");
  assert.equal(
    await editor
      .getByLabel("Unit", { exact: true })
      .locator("option:checked")
      .innerText(),
    "Kilogram",
  );
  await editor
    .getByLabel("Product", { exact: true })
    .selectOption({ label: "Size test WetherSheet" });
  assert.deepEqual(await size.locator("option").allTextContents(), [
    "Select size",
    "Balti",
    "Gallon",
    "Quarter",
  ]);
  assert.equal(await size.inputValue(), "");
  await size.selectOption("Balti");
  assert.equal(await editor.getByLabel("Capacity in base units").count(),0);
  await page.screenshot({ path: path.join(directory, "pack-sizes.png") });
  await click("Save changes");
  // A Balti is one container with no implicit litre conversion.
  await editor.waitFor({ state: "hidden" });
  assert(
    (await bridge("snapshot")).variants.some(
      (v) =>
        v.product.name === "Size test WetherSheet" &&
        v.packageSize === "Balti" &&
        v.unit.symbol === "balti" &&
        v.capacity === 1000,
    ),
  );
  await goto("Settings");
  await page.getByRole("button",{name:"Users",exact:true}).click();
  await click("Change admin password");
  await page.getByLabel("Current admin password").fill("qa-password-123");
  await page.getByLabel("New password",{exact:true}).fill("updated-example-passphrase");
  await page.getByLabel("Confirm new password").fill("updated-example-passphrase");
  await click("Save password");
  await page.locator(".signin").waitFor();
  await assert.rejects(bridge("snapshot"));
  const signinAgain=async()=>{
    await page.locator("input[name=username]").fill("qaadmin");
    await page.locator("input[name=password]").fill("updated-example-passphrase");
    await page.getByRole("button",{name:"Sign in",exact:true}).click();
    await page.locator(".sidebar").waitFor();
  };
  await signinAgain();
  await app.evaluate(({powerMonitor})=>powerMonitor.emit("lock-screen"));
  await page.locator(".signin").waitFor();
  await assert.rejects(bridge("snapshot"));
  await signinAgain();
  await app.evaluate(()=>{const now=Date.now;Date.now=()=>now()+16*60_000});
  assert.equal((await bridge("status")).user,null);
  await page.locator(".signin").waitFor();
  await assert.rejects(bridge("snapshot"));
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        passed: true,
        packaged,
        checks: [
          "first-run registration, required separate login, blocked duplicate setup and invalid password",
          "POS return, revised bill, inventory and Udhaar",
          "Returned product flags and admin delete, cancel and restore",
          "supplier brand to purchase to stock to full Udhaar and customer statement",
          "automatic thermal printing with simulated printer",
          "cash and Udhaar selection, pending purchases, receipt, stock damage and inventory ledger",
          "category pack sizes, product switching and packaging persistence",
          "catalog delete and cancel, category cards and preselected product category",
          "customer and supplier udhaar and loans",
          "purchase and sale by product name",
          "partial sale",
          "all 13 pages and removed navigation entries",
          "all PDF sizes",
          "Excel export",
          "backup",
          "USB backup",
          "single-sided print on click, Windows default, saved printer, manual dialog and missing device",
          "restore UI",
          "cashier login, offline checkout, printing and admin sales history",
          "two-way live Admin and Cashier updates",
          "restart persistence",
          "renderer isolation",
          "admin password change, screen lock and idle logout",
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
  if (app) {
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 0 });
    });
    await app.close();
  }
}
