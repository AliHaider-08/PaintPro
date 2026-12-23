import { build } from "esbuild";
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { access, mkdir } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
const root = process.cwd(),
  directory = path.join(root, "test-results", "renderer-" + Date.now());
await mkdir(directory, { recursive: true });
await mkdir(path.join(root, ".data"), { recursive: true });
await build({
  entryPoints: ["tests/renderer-server.ts"],
  outfile: ".data/renderer-server.cjs",
  bundle: true,
  platform: "node",
  target: "node22",
  external: ["../generated/prisma"],
});
const { startRendererFixture, categorySizes, fixedSizes, packDefaults } = createRequire(import.meta.url)(
  path.join(root, ".data/renderer-server.cjs"),
);
const fixture = await startRendererFixture(root, directory);
let browser, page;
const errors = [];
try {
  const candidates = process.env.PAINTPRO_BROWSER_PATH
    ? [process.env.PAINTPRO_BROWSER_PATH]
    : [
        "C:/Program Files/Google/Chrome/Application/chrome.exe",
        "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
      ];
  let executablePath;
  for (const candidate of candidates) {
    try {
      await access(candidate);
      executablePath = candidate;
      break;
    } catch {}
  }
  if (!executablePath)
    throw Error(
      "Set PAINTPRO_BROWSER_PATH to a local Chromium browser executable",
    );
  browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await context.addInitScript((token) => {
    window.paintpro = {
      call: async (action, payload = {}) => {
        const response = await fetch("/bridge", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-test-token": token,
          },
          body: JSON.stringify({ action, payload }),
        });
        const result = await response.json();
        if (!result.ok) throw Error(result.error);
        return result.data;
      },
    };
  }, fixture.token);
  page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(fixture.url);
  await page.locator(".sidebar").waitFor();
  const call = (action, payload = {}) =>
    page.evaluate(
      ({ action, payload }) => window.paintpro.call(action, payload),
      { action, payload },
    );
  async function checkNavigation() {
    for (const name of [
      "Customer Payments",
      "Supplier Payments",
      "Accounts",
      "Expenses",
      "Staff Management",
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
  }
  await checkNavigation();
  const state = await call("snapshot");
  assert.equal(state.sales[0].outstanding, 20000);
  assert.equal(state.purchases[0].outstanding, 8000);
  assert.equal(state.sales[0].total, 30000);
  assert.equal(state.variants[0].stock.quantity, 10000);
  const valuationCard = page.getByRole("button", {name:/Inventory Value/});
  assert.equal(await page.getByText("Total Stock Items", {exact:true}).count(),0);
  const asCents = text => Math.round(Number(text.replace(/[^0-9.-]/g,""))*100);
  // 10 at 100, 2 sold, 2 received at 90. Selling prices and payment amounts are irrelevant.
  assert.equal(asCents(await valuationCard.locator("strong").innerText()),98000);
  await valuationCard.click();
  const inventoryStock = page.locator(".inventory-stock");
  await inventoryStock.getByText("Total Stock Items", {exact:true}).waitFor();
  assert.equal(await inventoryStock.locator("strong").innerText(),"10");
  assert.equal(await inventoryStock.locator(".stock-change").innerText(),"+10 today");
  const inventoryTotal = page.locator(".inventory-value strong");
  assert.equal(asCents(await inventoryTotal.innerText()),98000);
  await page.locator(".sidebar nav").getByRole("button",{name:"Dashboard",exact:true}).click();
  await page.locator(".toast").waitFor({ state: "hidden" });
  await page.screenshot({
    path: path.join(directory, "dashboard.png"),
    fullPage: true,
  });
  assert.equal(state.newCustomers, 1);
  const nav = page.locator(".sidebar nav");
  await nav.getByRole("button", { name: "Udhaar & Loans" }).click();
  const metrics = page.locator(".udhaar-page .history-metrics");
  for (const tab of ["Customer", "Supplier"]) {
    await page.getByRole("button", { name: tab + " Udhaar", exact: true }).click();
    await metrics.getByText(tab === "Supplier" ? /390,500\.00/ : /12,345,678\.90/).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [1100, 1366, 1672]) {
      await page.setViewportSize({width, height: 768});
      assert(await metrics.locator("strong").evaluateAll(nodes =>
        nodes.length === 4 && nodes.every(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getClientRects().length === 1 && el.scrollWidth <= el.clientWidth &&
            el.closest(".card").offsetTop === nodes[0].closest(".card").offsetTop;
        })), tab + " balances must fit on one line at " + width);
      assert.ok(await page.locator(".udhaar-page .table-wrap").evaluate(el => el.scrollWidth <= el.clientWidth));
      if (width === 1366) {
        await metrics.screenshot({path: path.join(directory, tab + "-cards.png")});
        await page.screenshot({path: path.join(directory, tab + "-udhaar.png")});
      }
    }
    const balancesPage = page.locator(".udhaar-page");
    const loanAction = tab === "Customer" ? "Lend to customer" : "Borrow from supplier";
    for (const [action, title] of [
      [loanAction, loanAction],
      ["Statement", /statement/i],
      tab === "Customer" ? ["Collect", "Collect payment"] : ["Pay", "Pay supplier"],
    ]) {
      await balancesPage.getByRole("button",{name:action,exact:true}).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.getByText(title).first().waitFor();
      if (action === "Statement") {
        await dialog.getByText(tab + " Account Statement", {exact:true}).waitFor();
        await page.setViewportSize({width:1366,height:768});
        await page.screenshot({path:path.join(directory,tab+"-account.png"),animations:"disabled"});
        await page.evaluate(() => {
          const print = window.print;
          window.print = () => {
            window.print = print;
            window.dispatchEvent(new Event("beforeprint"));
          };
          window.addEventListener("beforeprint", () => document.body.dataset.printRequested = "true", {once:true});
        });
        await dialog.getByRole("button",{name:"Print Statement"}).click();
        assert.equal(await page.locator("body").getAttribute("data-print-requested"),"true");
        await page.emulateMedia({media:"print"});
        assert.equal(await nav.isVisible(),false);
        assert.equal(await dialog.locator("footer").isVisible(),false);
        assert.ok(await dialog.locator(".statement-print-shop").isVisible());
        assert.ok(await dialog.locator(".table-wrap").evaluate(el=>el.scrollWidth <= el.clientWidth));
        await page.evaluate(() => {window.dispatchEvent(new Event("afterprint")); delete document.body.dataset.printRequested});
        await page.emulateMedia({media:"screen"});
        await page.pdf({path:path.join(directory,tab+"-statement.pdf"),format:"A4",margin:{top:"12mm",bottom:"12mm",left:"10mm",right:"10mm"}});
        await dialog.getByRole("button",{name:"Close",exact:true}).click();
        await dialog.waitFor({state:"hidden"});
        continue;
      }
      await page.keyboard.press("Escape");
      await dialog.waitFor({state:"hidden"});
    }
  }
  await nav.getByRole("button", {name:"Dashboard", exact:true}).click();
  await page.locator(".dashboard-grid").waitFor();
  console.log("Verified single-line balances", directory);
  for (const [width, height] of [
    [1672, 900],
    [1350, 681],
    [1100, 700],
  ]) {
    await page.setViewportSize({ width, height });
    assert(await page.locator(".dashboard-metric").evaluateAll(cards =>
      cards.length === 4 && cards.every(card => card.scrollWidth <= card.clientWidth &&
        card.querySelector("strong").getBoundingClientRect().height <=
          parseFloat(getComputedStyle(card.querySelector("strong")).lineHeight) + 1)));
    await page.screenshot({
      path: path.join(directory, "dashboard-" + width + ".png"),
    });
    assert(
      await page
        .locator(".dashboard-grid")
        .evaluate(
          (el) =>
            el.getBoundingClientRect().bottom <=
            document.querySelector(".store-footer").getBoundingClientRect()
              .top +
              1,
        ),
    );
  }
  await page.getByLabel("Sales period").selectOption("30");
  assert.equal(await page.locator(".chart-point").count(), 30);
  await page.getByLabel("Sales period").selectOption("7");
  assert.equal(await page.locator(".chart-point").count(), 7);
  const quick = (name) =>
    page
      .locator(".quick-actions")
      .getByRole("button", { name, exact: true })
      .click();
  const home = () =>
    page.locator(".sidebar").getByRole("button", { name: "Dashboard" }).click();
  await quick("Add Product");
  await page.getByRole("dialog").waitFor();
  const categories = (await call("snapshot")).categories.map(c => c.name);
  const shadeCategories = new Set([
    "Paint", "Paint Oil", "Paint Spray", "Sunyre", "Interior Primer",
    "Exterior Primer", "Aqua Stainmree", "Enamel Paint", "Exterior Paint",
    "Interior Emulsion", "Matt Finish", "Metallic Finish", "Tints & Colorants",
    "WetherSheet", "QA Custom",
  ]);
  const categoryEditor = page.getByRole("dialog").last();
  const categoryField = name => categoryEditor.getByLabel(name,{exact:true});
  async function checkCategories(purchase) {
    const select = categoryField("Category");
    await select.selectOption({label:"Paint Spray"});
    await categoryField("Colour").fill("Blue");
    await categoryField("Shade code").fill("123");
    if (purchase) await categoryField("250 ml quantity").fill("4");
    await select.selectOption({label:"Roller"});
    for (const label of categories) {
      await select.selectOption({label});
      for (const field of ["Colour","Shade code","Preview"]) {
        assert.equal(await categoryField(field).count(), Number(shadeCategories.has(label)), label+" "+field);
        if (shadeCategories.has(label) && field !== "Preview")
          assert.equal(await categoryField(field).inputValue(), "", label+" retained "+field);
      }
      if (!purchase) continue;
      const sizes = categorySizes(label);
      assert.deepEqual(await categoryEditor.locator(".pack-row strong").allTextContents(), sizes, label);
      assert.equal(await categoryEditor.locator(".pack-custom").count(), Number(!fixedSizes(label).length), label);
      for (const size of sizes) {
        const unit = categoryField(size+" unit");
        const defaults = packDefaults(size,label);
        assert.equal(await unit.locator("option:checked").innerText(),defaults.symbol,label+" "+size);
        assert.equal(await unit.isDisabled(),defaults.measured,label+" "+size);
        assert.equal(await categoryField(size+" quantity").inputValue(),"",label+" "+size);
      }
    }
    if (purchase) {
      await select.selectOption({label:"QA Custom"});
      await categoryField("Custom 1 pack size").fill("Box");
      await categoryEditor.getByRole("button",{name:"Add size",exact:true}).click();
      await categoryField("Custom 2 pack size").fill("Bag");
      await select.selectOption({label:"Thinners"});
      assert.equal(await categoryField("Custom 1 pack size").count(),0);
    }
    console.log(purchase ? "Purchases" : "Products", categories.length, "categories checked");
  }
  await checkCategories(false);
  await page.keyboard.press("Escape");
  await page.locator(".sidebar").getByRole("button",{name:"Purchases",exact:true}).click();
  await page.getByRole("button",{name:"New purchase",exact:true}).click();
  await categoryField("Supplier").selectOption({label:"QA Supplier"});
  await categoryEditor.getByRole("button",{name:"New product & pack",exact:true}).click();
  await checkCategories(true);
  await page.reload();
  await home();
  for (const [action, title] of [
    ["New Sale", "Point of Sale"],
    ["View Reports", "Reports"],
    ["Settings", "Settings"],
  ]) {
    await quick(action);
    await page.getByRole("heading", { level: 1, name: title }).waitFor();
    await home();
  }
  await page.locator(".topbar .pos-clock").waitFor();
  assert.equal(await page.locator(".topbar input").count(), 0);
  await page.locator(".sidebar").getByRole("button", { name: "Products", exact: true }).click();
  await page.locator(".catalog-filters input").fill("QA Paint");
  await page.getByRole("heading", { level: 1, name: "Products" }).waitFor();
  await page.getByText("QA Paint", { exact: true }).first().waitFor();
  await home();
  await page.locator(".sidebar").getByText("Stock Adjustments", { exact: true }).first().click();
  for (const [label, expected] of [
    ["Record damage", 8000],
    ["Adjust quantity", 6000],
    ["Opening stock", 8000],
  ]) {
    await page.locator(".change-buttons button").filter({ hasText: label }).click();
    const form = page.locator("form").filter({ hasText: "Movement type" });
    await form.getByRole("combobox", { name: "Product & packaging" }).fill("QA Paint");
    await form.getByRole("option", { name: /QA Paint/ }).first().click();
    if (label === "Adjust quantity")
      await form.getByRole("button", { name: "Remove stock" }).click();
    await form.locator("input").last().fill("QA adjustment");
    const amount = form.locator("input[type=number]");
    const save = form.getByText("Record change");
    if (label === "Record damage") {
      await amount.fill("11");
      assert(await save.isDisabled());
    }
    await amount.fill("2");
    await save.click();
    await form.waitFor({ state: "hidden" });
    assert.equal((await call("snapshot")).variants[0].stock.quantity, expected);
  }
  await page.setViewportSize({width:1366,height:768});
  await nav.getByRole("button",{name:"Sales History",exact:true}).click();
  await page.locator(".sales-history .history-list").getByRole("button",{name:"View",exact:true}).first().click();
  const saleDetails = page.locator(".sale-details");
  await saleDetails.getByText("QA Paint",{exact:false}).first().waitFor();
  await page.locator(".toast").waitFor({state:"hidden"});
  await page.screenshot({path:path.join(directory,"sale-details.png"),animations:"disabled"});
  await saleDetails.getByRole("button",{name:"Invoice & print"}).click();
  const preview = page.locator(".sale-preview");
  for (const format of ["A4","A5","80","58"]) {
    await preview.getByLabel("Invoice paper size").selectOption(format);
    const sheet = preview.frameLocator("iframe");
    await sheet.getByText("Invoice No. "+state.sales[0].number).waitFor();
    await sheet.getByText(/QA Paint/).first().waitFor();
    assert.ok(await preview.getByRole("button",{name:"Save PDF"}).isEnabled());
    assert.ok(await preview.getByRole("button",{name:"Print",exact:true}).isEnabled());
    await page.screenshot({path:path.join(directory,"sale-"+format+".png"),animations:"disabled"});
  }
  await page.keyboard.press("Escape");
  for (const [section, invoice] of [
    ["Suppliers", state.purchases[0]],
    ["Customers", state.sales[0]],
    ["Udhaar & Loans", state.sales[0]],
  ]) {
    await page.locator(".sidebar").getByText(section, { exact: true }).first().click();
    if (section === "Customers") {
      await page.locator(".customer-directory .page-toolbar .primary").click();
      const type = page.getByRole("dialog").getByLabel("Customer type");
      assert.equal(await page.getByLabel("Credit limit").count(), 0);
      assert.equal(await type.inputValue(), "Normal customer");
      assert.equal(await type.isEditable(), false);
      await page.keyboard.press("Escape");
    }
    await page.getByRole("button", { name: "Statement", exact: true }).first().click();
    const account = page.locator(".account-statement");
    await account.getByText((section === "Suppliers" ? "Supplier" : "Customer")+" Account Statement").waitFor();
    assert.ok(await account.getByRole("button",{name:"Print Statement"}).isEnabled());
    await page.screenshot({path:path.join(directory,section+"-statement.png"),animations:"disabled"});
    const link = page.getByRole("button", { name: invoice.number, exact: true });
    if (section !== "Suppliers") {
      const items = page.getByRole("table", { name: "Items bought on invoice " + invoice.number });
      await items.getByText(invoice.items[0].description, {exact:true}).waitFor();
      const cells = await items.getByRole("cell").allTextContents();
      assert.equal(cells[1], "2");
      assert.match(cells[2], /150\.00/);
      assert.match(cells[3], /300\.00/);
      if (section === "Udhaar & Loans")
        await page.getByRole("dialog").screenshot({path:path.join(directory,"customer-statement.png")});
    }
    await link.click();
    const details = page.getByRole("dialog", { name: invoice.number, exact: true });
    await details.waitFor();
    assert((await details.innerText()).includes(invoice.items[0].description));
    await details.getByText("Back to statement").click();
    assert(await link.isVisible());
    await page.keyboard.press("Escape");
  }
  await page.locator(".sidebar").getByRole("button",{name:"Purchases",exact:true}).click();
  const purchaseButton = name => page.getByRole("button",{name,exact:true});
  await page.getByRole("row").filter({hasText:state.purchases[0].number}).getByRole("button",{name:"View",exact:true}).click();
  const purchaseView = page.getByRole("dialog",{name:/Purchase bill/});
  await purchaseView.getByText("Purchase total").waitFor();
  assert.match(await purchaseView.locator(".invoice-due").innerText(),/80\.00/);
  assert.ok(await purchaseView.getByRole("button",{name:"Return items"}).isEnabled());
  await page.screenshot({path:path.join(directory,"purchase-view.png"),animations:"disabled"});
  await purchaseButton("Print / PDF").click();
  await page.frameLocator('iframe[title="Invoice"]').getByText("Purchase bill · "+state.purchases[0].number).waitFor();
  await page.keyboard.press("Escape");
  await purchaseButton("New purchase").click();
  await purchaseButton("New product & pack").click();
  await categoryField("Category").selectOption({label:"Paint"});
  await categoryField("Product name").fill("Silk Emulsion");
  await categoryField("Colour").fill("Sky Blue");
  for (const [size,rate] of [["Gallon",400],["Quarter",200],["Balti",800]]) {
    await categoryField(size+" quantity").fill("2");
    await categoryField(size+" purchase price").fill(String(rate));
    await categoryField(size+" selling price").fill(String(rate+100));
  }
  await purchaseButton("Add to purchase").click();
  const bill = page.locator(".purchase-bill");
  await bill.waitFor();
  assert.equal(await bill.locator("tbody tr").count(),3);
  await bill.getByRole("button",{name:/Remove .*Balti/}).click();
  await bill.getByRole("button",{name:/Edit .*Quarter/}).click();
  await bill.getByLabel(/Quantity for .*Quarter/).fill("3");
  await bill.getByLabel(/Rate for .*Quarter/).fill("250");
  await bill.getByRole("button",{name:/Done editing .*Quarter/}).click();
  await purchaseButton("Cash").click();
  assert.equal(await categoryField("Amount paid").inputValue(),"1550.00");
  await purchaseButton("Udhaar").click();
  await categoryField("Amount paid").fill("550");
  const balances = page.locator(".supplier-projection b");
  const amounts = (await balances.allTextContents()).map(t=>Number(t.replace(/[^0-9.-]/g,"")));
  assert.equal(amounts[1]-amounts[0],1000);
  await page.locator(".toast").waitFor({state:"hidden"});
  await page.setViewportSize({width:1440,height:1250});
  await page.locator(".purchase-dialog .modal-body").evaluate(el=>el.scrollTop=0);
  await page.locator(".purchase-dialog").screenshot({path:path.join(directory,"purchase-bill.png")});
  await page.setViewportSize({width:1366,height:768});
  await purchaseButton("Receive purchase").click();
  await purchaseButton("View, print or save PDF").waitFor();
  const saved = await call("snapshot");
  assert.equal(saved.suppliers[0].balance,Math.round(amounts[1]*100));
  assert.equal(saved.purchases[0].outstanding,100000);
  await purchaseButton("View, print or save PDF").click();
  const frame = page.frameLocator('iframe[title="Invoice"]');
  await frame.getByText("Purchase bill · "+saved.purchases[0].number).waitFor();
  await frame.getByText(/Silk Emulsion/).first().waitFor();
  assert.ok(await purchaseButton("Save PDF").isEnabled());
  await page.keyboard.press("Escape");
  await page.locator(".sidebar").getByRole("button",{name:"Inventory",exact:true}).click();
  await page.getByRole("heading",{name:"Stock Overview"}).waitFor();
  await page.locator(".topbar .pos-clock").waitFor();
  assert.equal(await page.locator(".pos-clock").count(),1);
  assert.equal(await page.locator(".topbar-store span").innerText(),saved.settings.shopName);
  const storeCents = saved.variants.reduce((n,v) =>
    n + Math.round((v.stock?.quantity || 0)*v.cost/1000) + (v.stock?.remainder || 0),0);
  assert.equal(asCents(await inventoryTotal.innerText()),storeCents);
  const allItems = await inventoryStock.locator("strong").innerText();
  const dailyChange = await inventoryStock.locator(".stock-change").innerText();
  await page.getByLabel("Search inventory").fill("Silk Emulsion");
  assert.equal(await inventoryStock.locator("strong").innerText(),allItems);
  assert.equal(await inventoryStock.locator(".stock-change").innerText(),dailyChange);
  await inventoryStock.getByText("Filtered · 5",{exact:true}).waitFor();
  const inventory = page.locator(".inventory-view");
  const filteredCost = inventory.locator(".inventory-value small");
  assert.equal(asCents(await inventoryTotal.innerText()),storeCents);
  assert.equal(asCents(await filteredCost.innerText()),155000);
  assert.equal(await inventory.locator("tbody tr").count(),3);
  for (const width of [1730,1366]) {
    await page.setViewportSize({width,height:width === 1366 ? 768 : 875});
    assert.ok(await inventory.locator(".table-wrap").evaluate(el=>el.scrollWidth <= el.clientWidth));
    await page.screenshot({path:path.join(directory,"inventory-"+width+".png")});
  }
  await inventory.getByRole("button",{name:/Out of stock: 1/i}).click();
  assert.equal(await inventoryStock.locator("strong").innerText(),allItems);
  await inventoryStock.getByText("Filtered · 0",{exact:true}).waitFor();
  assert.equal(await inventory.locator("tbody tr").count(),1);
  assert.equal(asCents(await inventoryTotal.innerText()),storeCents);
  assert.match(await filteredCost.innerText(),/Filtered.*0\.00/);
  await inventory.getByLabel("Stock level").selectOption("");
  assert.equal(await inventory.locator("tbody tr").count(),3);
  await inventory.getByRole("row").filter({hasText:"Balti"}).getByRole("button",{name:"View ledger"}).click();
  const ledger = page.locator(".stock-ledger");
  await ledger.getByText("No stock movements yet").waitFor();
  await page.keyboard.press("Escape");
  await page.getByLabel("Search inventory").fill("QA Paint");
  await inventory.getByRole("button",{name:"View ledger"}).click();
  await ledger.getByText(/Stock ledger/).waitFor();
  const variant = saved.variants.find(v=>v.product.name==="QA Paint");
  const movements = saved.movements.filter(m=>m.variantId===variant.id);
  const quantities = movements.map(m=>m.quantity/1000);
  const totals = await ledger.locator(".ledger-summary strong").allTextContents();
  assert.deepEqual(totals.map(parseFloat),[variant.stock.quantity/1000,
    quantities.reduce((s,n)=>s+Math.max(0,n),0), quantities.reduce((s,n)=>s-Math.min(0,n),0)]);
  assert.ok(await ledger.locator(".ledger-in").count() && await ledger.locator(".ledger-out").count());
  await page.locator(".toast").waitFor({state:"hidden"});
  await page.screenshot({path:path.join(directory,"stock-ledger.png"),animations:"disabled"});
  await page.emulateMedia({media:"print"});
  assert.equal(await nav.isVisible(),false);
  assert.equal(await ledger.locator("footer").isVisible(),false);
  await page.emulateMedia({media:"screen"});
  await page.pdf({path:path.join(directory,"stock-ledger.pdf"),format:"A4",margin:{top:"12mm",bottom:"12mm",left:"10mm",right:"10mm"}});
  await ledger.getByRole("button",{name:"Close",exact:true}).click();
  for (const kind of ["customer","supplier"]) {
    const customer = kind === "customer";
    const label = customer ? "Customer" : "Supplier";
    const name = "Settlement test " + kind;
    const party = await call("saveMaster",{entity:kind,values:{name,openingBalance:100}});
    const openBalances = async () => {
      await page.reload();
      await nav.getByRole("button",{name:"Udhaar & Loans"}).click();
      await page.getByRole("button",{name:label+" Udhaar",exact:true}).click();
      assert.equal(await page.getByLabel("Balance filter").inputValue(),"due");
      await page.getByLabel("Search balances").fill(name);
    };
    await openBalances();
    const list = page.locator(".udhaar-page");
    const row = list.getByRole("row").filter({hasText:name});
    const dialog = page.getByRole("dialog");
    for (const amount of ["40","60"]) {
      await row.getByRole("button",{name:customer ? "Collect" : "Pay",exact:true}).click();
      await dialog.getByLabel("Payment amount").fill(amount);
      await dialog.getByRole("button",{name:"Record payment"}).click();
      await dialog.waitFor({state:"hidden"});
      if (amount === "40") assert.match(await row.innerText(),/60\.00/);
    }
    await openBalances();
    assert.equal(await row.count(),0);
    await list.getByRole("button",{name:"Settled (1)",exact:true}).click();
    await row.getByText("Settled",{exact:true}).waitFor();
    await row.getByRole("button",{name:"Statement"}).click();
    await dialog.locator(".statement-summary").waitFor();
    assert.equal(await dialog.locator(".table-wrap > table > tbody > tr").count(),3);
    assert.match(await dialog.locator(".statement-summary strong").first().innerText(),/^Rs\s+0\.00$/);
    await dialog.getByRole("button",{name:"Close",exact:true}).click();
    await list.getByRole("button",{name:customer ? "Lend to customer" : "Borrow from supplier"}).click();
    await dialog.getByLabel(label,{exact:true}).selectOption(String(party.id));
    await dialog.getByLabel("Loan amount").fill("25");
    await dialog.getByRole("button",{name:"Record loan"}).click();
    await dialog.waitFor({state:"hidden"});
    assert.equal(await page.getByLabel("Balance filter").inputValue(),"due");
    assert.match(await row.innerText(),/25\.00/);
  }
  await page.locator(".sidebar nav").getByRole("button", { name: "Point of Sale" }).click();
  const cart = page.locator(".cart");
  const pricing = cart.getByRole("group", { name: "Sale pricing" });
  const shop = pricing.getByRole("button", { name: "Shop" });
  const normal = pricing.getByRole("button", { name: "Normal" });
  const rate = cart.getByLabel(/Shop price for QA Paint/);
  const product = page.locator(".product-card").filter({ hasText: "QA Paint" }).first();
  const gallon = page.locator(".product-card").filter({ hasText: "Silk Emulsion" }).filter({ hasText: "Gallon" });
  await shop.click();
  await gallon.getByText("Set in cart").waitFor();
  await gallon.click();
  const missingPrice = cart.getByLabel(/Shop price for .*Gallon/);
  assert.equal(await missingPrice.inputValue(), "");
  assert.match(await cart.locator(".normal-rate").innerText(), /500\.00/);
  assert.ok(await cart.getByRole("button", { name: "Process Sale" }).isDisabled());
  await missingPrice.fill("475");
  assert.match(await cart.locator(".pos-total").innerText(), /475\.00/);
  assert.match(await gallon.locator("strong").innerText(), /475\.00/);
  await normal.click();
  assert.match(await gallon.locator("strong").innerText(), /500\.00/);
  assert.match(await cart.locator(".pos-total").innerText(), /500\.00/);
  await cart.getByRole("button", { name: "Clear", exact: true }).click();
  await product.click();
  assert.equal(await normal.getAttribute("aria-pressed"), "true");
  assert.match(await cart.locator(".pos-item-price").innerText(), /150\.00/);
  await shop.click();
  assert.equal(await rate.inputValue(), "130");
  for (const input of ["", "0", "-1", "12.345", "1e2", "21474836.48", "150", "150.01"]) {
    await rate.fill(input);
    assert.ok(await cart.getByRole("button", { name: "Process Sale" }).isDisabled());
  }
  await page.keyboard.press("F9");
  assert.equal(await page.locator(".pos-payment").count(), 0);
  await rate.fill("111.99");
  await cart.getByLabel("Customer", { exact: true }).selectOption(String(saved.customers[0].id));
  assert.equal(await normal.getAttribute("aria-pressed"), "true");
  assert.match(await cart.locator(".pos-item-price").innerText(), /150\.00/);
  assert.match(await product.locator("strong").innerText(), /150\.00/);
  await shop.click();
  assert.equal(await rate.inputValue(), "127");
  assert.match(await product.locator("strong").innerText(), /127\.00/);
  await rate.fill("125.50");
  await product.click();
  await cart.getByRole("button", { name: "Increase quantity" }).click();
  assert.match(await cart.locator(".pos-total").innerText(), /376\.50/);
  await cart.getByRole("button", { name: "Estimate", exact: true }).click();
  await product.click();
  assert.equal(await pricing.count(), 0);
  assert.match(await cart.locator(".pos-item-price").innerText(), /150\.00/);
  await cart.getByRole("button", { name: "Sale", exact: true }).click();
  assert.equal(await rate.inputValue(), "125.50");
  await cart.getByLabel("Discount", { exact: true }).fill("10");
  await cart.getByRole("button", { name: "Process Sale" }).click();
  assert.equal(await page.getByLabel("Amount paid").inputValue(), "338.85");
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await frame.getByText(/125\.50/).first().waitFor();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  assert.equal(await normal.getAttribute("aria-pressed"), "true");
  const shopBill = (await call("snapshot")).sales[0];
  assert.equal(shopBill.mode, "Wholesale");
  assert.equal(shopBill.total, 33885);
  await product.click();
  assert.match(await cart.locator(".pos-item-price").innerText(), /150\.00/);

  const kgUnit = saved.units.find(u => u.symbol === "kg");
  const chuna = await call("saveMaster", { entity: "product", values: {
    name: "QA Chuna", categoryId: saved.categories.find(c => c.name === "Chuna").id,
  } });
  const loose = await call("saveMaster", { entity: "variant", values: {
    productId: chuna.id, packageSize: "1 kg", capacity: 1, unitId: kgUnit.id,
    cost: 70, retail: 100, wholesale: 90, openingStock: 10,
  } });
  const brush = await call("saveMaster", { entity:"product", values:{
    name:"Test Brush", categoryId:saved.categories.find(c=>c.name==="Brushes").id,
  }});
  await call("saveMaster", {entity:"variant", values:{
    productId:brush.id, unitId:saved.units.find(u=>u.symbol==="pc").id, packageSize:"0.5 inch",
    capacity:1, cost:50, retail:100, wholesale:80, openingStock:5,
  }});
  await page.reload();
  await page.locator(".sidebar nav").getByRole("button", { name: "Point of Sale" }).click();
  const kgCard = page.locator(".product-card").filter({ hasText: "QA Chuna" });
  const kgAmount = cart.getByLabel(/Amount for QA Chuna/);
  const kgWeight = cart.getByLabel(/Weight for QA Chuna/);
  await page.locator(".product-card").filter({hasText:"Test Brush"}).first().click();
  const brushCount = cart.getByLabel("Quantity for Test Brush");
  await cart.getByRole("button", {name:"Decrease quantity"}).click();
  assert.equal(await brushCount.inputValue(),"1");
  await brushCount.fill("0.5");
  assert.ok(await cart.getByRole("button",{name:"Process Sale"}).isDisabled());
  await page.keyboard.press("F9");
  assert.equal(await page.locator(".pos-payment").count(),0);
  await brushCount.fill("2");
  assert.match(await cart.locator(".pos-total").innerText(),/200\.00/);
  await cart.getByRole("button",{name:"Clear",exact:true}).click();
  await kgCard.click();
  await kgAmount.fill("120");
  assert.equal(await kgWeight.inputValue(), "1.2");
  assert.equal(await kgCard.locator(".stock-after").innerText(), "After sale: 8.8 kg");
  await shop.click();
  assert.equal(await kgWeight.inputValue(), "1.333");
  await cart.getByText("≈ 1,333 g", { exact: true }).waitFor();
  await cart.getByLabel(/Shop price for QA Chuna/).fill("80");
  assert.equal(await kgWeight.inputValue(), "1.5");
  await kgWeight.fill("0.5");
  assert.equal(await kgAmount.inputValue(), "40.00");
  await normal.click();
  assert.equal(await kgAmount.inputValue(), "50.00");
  await cart.getByText("500 g", { exact: true }).waitFor();
  for (const [field, value] of [[kgAmount, "0.01"], [kgAmount, "10.005"], [kgWeight, "0.0005"], [kgWeight, ""]]) {
    await field.fill(value);
    assert.ok(await cart.getByRole("button", { name: "Process Sale" }).isDisabled());
  }
  await kgAmount.fill("120");
  await product.click();
  assert.match(await cart.locator(".pos-total").innerText(), /270\.00/);
  await cart.getByRole("button", { name: "Estimate", exact: true }).click();
  await kgCard.click();
  await kgAmount.fill("25");
  assert.equal(await kgWeight.inputValue(), "0.25");
  await cart.getByRole("button", { name: "Sale", exact: true }).click();
  assert.equal(await kgWeight.inputValue(), "1.2");
  await cart.getByRole("button", { name: "Process Sale" }).click();
  assert.equal(await page.getByLabel("Amount paid").inputValue(), "270");
  await page.getByRole("button", { name: /Complete sale/ }).click();
  await frame.getByText(/QA Chuna · 1\.2 kg/).first().waitFor();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  assert.equal((await call("snapshot")).variants.find(v => v.id === loose.id).stock.quantity, 8800);
  await call("logout");
  await page.reload();
  await page.locator("input[name=username]").fill("cashier");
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
  await page.locator(".pos-clock").waitFor();
  assert.equal(await page.locator(".global-search").count(), 0);
  await page.keyboard.press("Control+k");
  assert.equal(await page.locator(".pos-search input:focus").count(), 1);
  await page.locator(".pos-banner").waitFor();
  assert.equal(await page.locator("#discount").count(), 0);
  assert.equal(await pricing.count(), 0);
  await kgCard.click();
  await kgAmount.fill("75");
  assert.equal(await kgWeight.inputValue(), "0.75");
  await cart.getByRole("button", { name: "Clear", exact: true }).click();
  const stockCard = page.locator(".product-card").filter({hasText:"QA Paint"}).first();
  const available = (await call("snapshot")).variants.find(v=>v.product.name==="QA Paint").stock.quantity/1000;
  assert.equal(await stockCard.locator(".stock-label").innerText(), "Available: "+available);
  await stockCard.click();
  assert.equal(await stockCard.locator(".stock-after").innerText(), "After sale: "+(available-1));
  await page.getByLabel("Quantity for QA Paint").fill(String(available+2));
  assert.equal(await stockCard.locator(".stock-after").innerText(),"Short by 2");
  await page.screenshot({path:path.join(directory,"stock-labels.png")});
  await purchaseButton("Clear").click();
  assert.equal(await stockCard.locator(".stock-after").count(),0);
  // Simulate a running desktop process that predates the estimate command.
  await page.evaluate(() => {
    const original = window.paintpro.call;
    window.paintpro.call = async (action,payload) => {
      if (action === "estimate") throw new Error("Unknown operation");
      return original(action,payload);
    };
  });
  await purchaseButton("Estimate").click();
  await page.locator(".product-card").filter({hasText:"QA Paint"}).first().click();
  assert.equal(await stockCard.locator(".stock-label").innerText(), "Available: "+available);
  await purchaseButton("Preview estimate").click();
  await frame.getByText(/ESTIMATE · EST-/).waitFor();
  await frame.getByText(/QA Paint · 1 L/).waitFor();
  await frame.getByText("Estimated total").waitFor();
  assert.ok(await purchaseButton("Print").isEnabled());
  assert.ok(await purchaseButton("Save PDF").isEnabled());
  await page.getByLabel("Estimate paper size").selectOption("A5");
  await frame.getByText(/ESTIMATE · EST-/).waitFor();
  await page.locator(".estimate-preview").screenshot({path:path.join(directory,"estimate-compatibility.png")});
  await purchaseButton("Done").click();
  assert.equal(await page.locator(".cart-line").count(),0);
  await purchaseButton("Sale").click();
  const denied = await page.evaluate(async () => {
    try {
      await window.paintpro.call("reverse", {
        kind: "customer",
        id: 1,
        reason: "Unauthorized",
      });
      return false;
    } catch (e) {
      return e.message.includes("permission");
    }
  });
  assert.equal(denied, true);
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.locator(".signin").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    JSON.stringify(
      {
        passed: true,
        checks: [
          "dashboard layouts, sales periods, quick actions and search",
          "inventory cost, dashboard shortcut and independent filtered subtotals",
          "admin and cashier navigation",
          "per-sale shop pricing, invoice, customer changes and estimate isolation",
          "kilogram sale by amount or weight, mixed cart, cashier and stock deduction",
          "cashier restriction",
        ],
        artifacts: directory,
      },
      null,
      2,
    ),
  );
} catch (e) {
  if (page)
    await page
      .screenshot({ path: path.join(directory, "failure.png"), fullPage: true })
      .catch(() => {});
  throw e;
} finally {
  if (browser) await browser.close();
  await fixture.stop();
}
