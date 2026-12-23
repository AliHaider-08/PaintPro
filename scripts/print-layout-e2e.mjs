import { _electron as electron } from "playwright";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

await mkdir("test-results", { recursive: true });
const root = await mkdtemp(path.resolve("test-results/print-layout-"));
const env = { ...process.env, PAINTPRO_DATA_DIR: root };
delete env.PAINTPRO_DEV_URL;
delete env.ELECTRON_RUN_AS_NODE;
const app = await electron.launch({ args: ["."], env });
try {
  const page = await app.firstWindow();
  await page.locator("input[name=username]").waitFor({timeout:15000});
  const call = (action, payload = {}) => page.evaluate(
    ([key, data]) => window.paintpro.call(key, data), [action, payload]);
  const login = { username:"printadmin", password:"print-test-1234" };
  await call("setup", { ...login, name:"Print tester", shopName:"Adnan Paint Store", currency:"PKR" });
  await call("login", login);
  await call("billing", {paperSize:"A5"});
  const { units, accounts } = await call("snapshot");
  await app.evaluate(({app}) => {
    globalThis.printSizes = [];
    app.on("browser-window-created", (_event, window) => {
      window.webContents.print = (options, callback) => {
        globalThis.printSizes.push(options.pageSize);
        callback(true);
      };
    });
  });
  function dimensions(pdf) {
    const box = pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
    assert(box, "Expected PDF page dimensions");
    return box.slice(1).map(Number);
  }
  const add = (entity, values) => call("saveMaster", { entity, values });
  const items = [];
  console.log(root);
  for (let i = 1; i <= 95; i++) {
    const product = await add("product", { name:"Interior paint " + i, sku:"TEST-" + i });
    const pack = await add("variant", {
      productId:product.id, unitId:units.find(u=>u.symbol==="L").id,
      packageSize:"Gallon", capacity:4, cost:100, retail:150, wholesale:130, openingStock:10,
    });
    items.push({variantId:pack.id,quantity:1});
    const formats = {1:["A4","A5"], 10:["A5","58","80"], 20:["A4","A5"], 55:["A4"], 95:["A4","A5"]}[i];
    if (!formats) continue;
    await call("sale", {items,mode:"Retail",payment:{amount:150*i, accountId:accounts[0].id}});
    const before = await call("snapshot");
    const id = before.sales[0].id;
    if (i === 1) {
      await page.reload();
      await page.locator(".sidebar nav").getByRole("button",{name:"Point of Sale"}).click();
      await page.getByRole("button",{name:"Estimate",exact:true}).click();
      await page.locator(".product-card").first().click();
      await page.getByRole("button",{name:"Preview estimate"}).click();
      const modal = page.getByRole("dialog",{name:"Estimate preview"});
      assert.equal(await modal.getByLabel("Estimate paper size").inputValue(),"A5");
      await modal.frameLocator("iframe").getByText("Estimated total").waitFor();
      await page.waitForFunction(() => {
        const doc = document.querySelector(".estimate-preview iframe")?.contentDocument;
        return doc?.body.style.zoom && doc.documentElement.scrollWidth <= doc.documentElement.clientWidth;
      }, null, {timeout: 5000});
      // Sales and estimates share the same A5 header. Check the rendered lines after font loading.
      const header = modal.frameLocator("iframe").locator("header");
      const address = header.getByText("Bin IQBAL Plaza Near Faisal Bank Shewa Adda Swabi", {exact:true});
      assert.equal(await address.evaluate(el => {
        const range = el.ownerDocument.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      }), 1, "The full A5 address should fit on one line");
      assert(await header.locator("h1").evaluate(el => Number(getComputedStyle(el).fontWeight) >= 700));
      assert(await header.evaluate(el => {
        const mark = el.querySelector(".store-mark").getBoundingClientRect();
        const sunrise = el.querySelector(".sunrise-mark").getBoundingClientRect();
        return mark.left >= 0 && mark.left < sunrise.left && mark.right < el.querySelector("p").getBoundingClientRect().left;
      }), "The store logo should sit left of Sunrise and clear of the address");
      await modal.screenshot({path:path.join(root,"estimate-preview.png"),animations:"disabled"});
      await modal.getByRole("button",{name:"Done"}).click();
      assert.equal(await page.locator(".cart-line").count(),0);
    }
    const estimate = {
      reference: crypto.randomUUID(), createdAt: new Date().toISOString(),
      cart: { items, prices: items.map(() => 15000), name: "Estimate only" },
    };
    for (const format of formats) {
      const file = path.join(root, format+"-"+i+".pdf");
      await app.evaluate(({dialog}, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled:false, filePath });
      }, file);
      await call("print",{id,format,operation:"pdf"});
      const pdf = await readFile(file,"latin1");
      const pages = pdf.match(/\/Type\s*\/Page\b/g)?.length ?? 0;
      console.log(format, i, "items", pages, "pages");
      assert(i === 95 ? pages >= 3 : i === 55 ? pages > 1 : pages === 1);
      const quotePath = path.join(root, "estimate-"+format+"-"+i+".pdf");
      await app.evaluate(({dialog}, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled:false, filePath });
      }, quotePath);
      const preview = await call("estimate", {...estimate,format,operation:"preview"});
      assert.match(preview, /<h2>ESTIMATE · EST-/);
      assert.doesNotMatch(preview, /Invoice No\.|Net paid|Outstanding/);
      await call("estimate", {...estimate,format,operation:"pdf"});
      const quote = await readFile(quotePath,"latin1");
      const [width,height] = dimensions(pdf);
      const [quoteWidth,quoteHeight] = dimensions(quote);
      assert.equal(quoteWidth,width);
      if (format.startsWith("A")) assert.equal(quoteHeight,height);
      const quotePages = quote.match(/\/Type\s*\/Page\b/g)?.length ?? 0;
      assert(i <= 20 ? quotePages === 1 : quotePages > 1);
      if (i <= 10) {
        await call("print",{id,format,operation:"print"});
        await call("estimate",{...estimate,format,operation:"print"});
        const [billSize,estimateSize] = await app.evaluate(() => globalThis.printSizes.splice(0));
        if (format.startsWith("A")) assert.equal(estimateSize, billSize);
        else assert.equal(estimateSize.width, billSize.width);
      }
    }
    const after = await call("snapshot");
    for (const key of ["sales","customers","suppliers","purchases","variants","movements","returns","accounts"])
      assert.deepEqual(after[key], before[key], "Estimate changed "+key);
    // A scheduled backup can run between PDF jobs, independent of the estimate.
    const activity = snapshot => snapshot.audits.filter(row =>
      row.action !== "BACKUP" || JSON.parse(row.detail).kind !== "AUTO");
    assert.deepEqual(activity(after),activity(before),"Unexpected activity during estimate output");
  }
} finally {
  await app.evaluate(({dialog})=>{dialog.showMessageBox = async ()=>({response:0});});
  await app.close();
}
