import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { _electron as electron } from "playwright";

await mkdir("test-results", { recursive: true });
const root = await mkdtemp(path.resolve("test-results/backup-"));
const local = path.join(root, "backups");
const drive = path.join(root, "simulated-drive");
const env = { ...process.env, PAINTPRO_DATA_DIR: root };
delete env.ELECTRON_RUN_AS_NODE;
delete env.PAINTPRO_DEV_URL;
const username = "backupadmin", password = "backup-test-987";
const executablePath = process.env.PAINTPRO_TEST_EXE && path.resolve(process.env.PAINTPRO_TEST_EXE);
let app, page;
async function launch() {
  app = await electron.launch(executablePath
    ? { executablePath, args: [], cwd: root, env }
    : { args: ["."], env });
  page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  await page.locator("input[name=username]").waitFor();
}
// Simulate a lost window without an exit snapshot for the startup recovery cases.
async function stopFixture() {
  if (!app || !app.windows().length) return;
  const stopped = app.waitForEvent("close", { timeout: 15000 });
  await app.evaluate(({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) win.destroy();
  });
  await stopped;
  app = undefined;
}
const call = (action, payload = {}) => page.evaluate(
  ([key, data]) => window.paintpro.call(key, data), [action, payload],
);
async function login() {
  await page.locator("input[name=username]").fill(username);
  await page.locator("input[name=password]").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".sidebar").waitFor();
}
try {
  await launch();
  await page.locator("input[name=name]").fill("Backup Tester");
  await page.locator("input[name=username]").fill(username);
  await page.locator("input[name=password]").fill(password);
  await page.getByRole("button", { name: "Create store" }).click();
  await page.getByRole("heading", { name: "Sign in", exact: true }).waitFor();
  await stopFixture();
  await writeFile(path.join(root,"drive-folder.json"), JSON.stringify(drive));
  await launch();
  await login();
  assert.equal((await call("status")).recoveryWarning, true);
  const first = (await readdir(local)).find(name => name.endsWith("-auto.db"));
  assert(first);
  await stopFixture();
  const damaged = await readFile(path.join(local, first));
  damaged[0] ^= 1;
  await writeFile(path.join(local, first), damaged);
  await mkdir(drive);
  await launch();
  await login();
  assert.equal((await call("status")).recoveryWarning, false);
  const replacement = (await readdir(drive)).find(name => name.endsWith("-auto.db"));
  assert(replacement && replacement !== first);
  const manual = await call("backup");
  assert.deepEqual(await readFile(manual.path), await readFile(path.join(drive,path.basename(manual.path))));
  const zip = (await readdir(drive)).find(name => name.endsWith(".zip"));
  const archive = executablePath
    ? path.join(path.dirname(executablePath), "resources", "paintpro-project.zip")
    : ".data/paintpro-project.zip";
  assert.deepEqual(await readFile(path.join(drive, zip)), await readFile(archive));
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
    dialog.showMessageBox = async () => ({ response: 1 });
  }, manual.path);
  await page.locator(".sidebar nav").getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Backup & restore", exact: true }).click();
  await page.getByRole("button", { name: "Restore from backup", exact: true }).click();
  await page.getByLabel("Current admin password").fill(password);
  await page.getByRole("button", { name: "Choose backup", exact: true }).click();
  await login();
  assert((await readdir(local)).some(name => name.endsWith("-pre_restore.db")));
  await stopFixture();
  await launch();
  await login();
  assert.equal((await call("status")).recoveryWarning, false);
  console.log("Passed automatic replacement, offline recovery, folder copies, restore UI and restart");
  await call("openCashier");
  const main = await app.browserWindow(page);
  await app.evaluate(({ dialog }) => {
    globalThis.exitPrompts = [];
    globalThis.exitAnswer = 2;
    dialog.showMessageBox = async (_win, options) => {
      globalThis.exitPrompts.push(options);
      return { response: globalThis.exitAnswer };
    };
  });
  const waitPrompt = async count => {
    for (let i = 0; i < 150; i++) {
      const prompts = await app.evaluate(() => globalThis.exitPrompts);
      if (prompts.length >= count) return prompts.at(-1);
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error("Missing close prompt");
  };
  const before = await readdir(local);
  await main.evaluate(win => { win.close(); win.close(); });
  const prompt = await waitPrompt(1);
  assert.deepEqual(prompt.buttons, ["Back up and close", "Close without backup", "Cancel"]);
  assert.equal(prompt.defaultId, 0);
  assert.equal(prompt.cancelId, 2);
  assert.match(prompt.detail, /cashier/);
  assert.deepEqual(await readdir(local), before);
  assert.equal(app.windows().length, 2);
  await app.evaluate(() => { globalThis.exitAnswer = 0; });
  await rename(local, local + "-offline");
  await writeFile(local, "blocked test directory");
  await main.evaluate(win => win.close());
  assert.equal((await waitPrompt(3)).type, "error");
  assert.equal((await call("status")).recoveryWarning, true);
  assert.equal(await readFile(local,"utf8"), "blocked test directory");
  await rename(local, local + "-blocker");
  await rename(local + "-offline", local);
  await rename(drive, drive + "-offline");
  await app.evaluate(({ app }) => app.quit());
  assert.equal((await waitPrompt(5)).type, "error");
  assert.equal((await call("status")).recoveryWarning, true);
  assert.equal(app.windows().length, 2);
  await rename(drive + "-offline", drive);
  const stopped = app.waitForEvent("close", { timeout: 20000 });
  await main.evaluate(win => win.close());
  await stopped;
  app = undefined;
  const saved = (await readdir(drive)).filter(n => n.endsWith("-manual.db") && !before.includes(n));
  assert.equal(saved.length, 1);
  assert.deepEqual(await readFile(path.join(local,saved[0])), await readFile(path.join(drive,saved[0])));
  console.log("Passed repeated close, cancel, failed quit, retry and verified exit with cashier");
  await launch();
  await login();
  await call("openCashier");
  const customer = await call("saveMaster", { entity: "customer", values: { name: "Saved before exit" } });
  const localBefore = (await readdir(local)).sort();
  const driveBefore = (await readdir(drive)).sort();
  const lastBackupId = (await call("status")).lastBackupId;
  assert(lastBackupId > 0);
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async (_win, options) => ({
      response: options.buttons.indexOf("Close without backup"),
    });
  });
  const skipped = app.waitForEvent("close", { timeout: 15000 });
  await (await app.browserWindow(page)).evaluate(win => win.close());
  await skipped;
  app = undefined;
  assert.deepEqual((await readdir(local)).sort(), localBefore);
  assert.deepEqual((await readdir(drive)).sort(), driveBefore);
  await launch();
  await login();
  assert.equal((await call("status")).lastBackupId, lastBackupId);
  assert((await call("snapshot")).customers.some(row => row.id === customer.id && row.name === "Saved before exit"));
  // The skip choice is per exit. A subsequent verified close must still be possible.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async (_win, options) => ({ response: options.defaultId });
  });
  const nextExit = app.waitForEvent("close", { timeout: 20000 });
  await app.evaluate(({ app }) => app.quit());
  await nextExit;
  app = undefined;
  const next = (await readdir(local)).filter(name => name.endsWith("-manual.db") && !localBefore.includes(name));
  assert.equal(next.length, 1);
  assert.deepEqual(await readFile(path.join(local,next[0])), await readFile(path.join(drive,next[0])));
  console.log("Passed close without backup, saved data after restart and normal backup on next exit");
} finally {
  await stopFixture();
}
