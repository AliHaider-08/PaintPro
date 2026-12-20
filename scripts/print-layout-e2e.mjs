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
  const { units, accounts } = await call("snapshot");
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
    const id = (await call("snapshot")).sales[0].id;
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
    }
  }
} finally {
  await app.evaluate(({dialog})=>{dialog.showMessageBox = async ()=>({response:0});});
  await app.close();
}
