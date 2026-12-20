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
const { startRendererFixture } = createRequire(import.meta.url)(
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
      if (width === 1366) await metrics.screenshot({path: path.join(directory, tab + "-cards.png")});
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
  await page.keyboard.press("Escape");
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
          "admin and cashier navigation",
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
