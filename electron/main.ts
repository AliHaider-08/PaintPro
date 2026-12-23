import {
  powerMonitor,
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  shell,
} from "electron";
import path from "node:path";
import fs from "node:fs";
import { initialize } from "./database";
import { StoreService, billingSchema } from "./service";
import { backup, restore, publishRecovery, matchesSnapshot, pruneBackups, type Snapshot } from "./backups";
import { invoiceHtml, purchaseBillHtml, estimateHtml, reportHtml, documentHtml } from "./printing";
import { fitPrintLayout } from "./print-layout";
import { report } from "./reports";
import { z } from "zod";
import { excelWorkbook } from "./excel";

const testDir = process.env.PAINTPRO_DATA_DIR;
if (testDir) app.setPath("userData", path.resolve(testDir));
const locked = app.requestSingleInstanceLock();
if (!locked) app.quit();
let window: BrowserWindow,
  service: StoreService,
  backupTimer: NodeJS.Timeout | undefined,
  queue = Promise.resolve<unknown>(undefined),
  closing = false;
const dataDir = app.getPath("userData"),
  activeFile = path.join(dataDir, "paintpro.db"),
  defaultBackups = path.join(dataDir, "backups");
declare const PAINTPRO_ARCHIVE_HASH: string;
// Keep a running development session's exit backup valid across rebuilds.
const buildArchive = path.join(app.getAppPath(), ".data", `paintpro-project-${PAINTPRO_ARCHIVE_HASH}.zip`);
const projectArchive = app.isPackaged
  ? path.join(process.resourcesPath, "paintpro-project.zip")
  : fs.existsSync(buildArchive) ? buildArchive : path.join(app.getAppPath(), ".data", "paintpro-project.zip");
const driveConfig = path.join(dataDir, "drive-folder.json");
let driveFolder = "";
let recoveryMessage = "";
let pendingCopy: Snapshot | undefined;
let retryAt = 0;
let recoveryWarning = false;
let driveConfigError = false;
let nextCheck = 0;
async function completeBackup(store: StoreService, snapshot: Snapshot) {
  pendingCopy = snapshot;
  try {
    await publishRecovery(store, snapshot, projectArchive, driveFolder, PAINTPRO_ARCHIVE_HASH);
    await pruneBackups(store, snapshot);
    pendingCopy = undefined;
    nextCheck = Date.now() + 15 * 60000;
    recoveryWarning = driveConfigError;
    recoveryMessage = driveConfigError ? "Local backup verified. Select the Drive folder again." : driveFolder
      ? "Local and Drive folder copies verified. Check Google Drive for upload status."
      : "Local database and recovery ZIP verified.";
  } catch (error) {
    log(error);
    retryAt = Date.now() + 5 * 60000;
    recoveryWarning = true;
    recoveryMessage = "Backup verification, copying or cleanup incomplete. Check folder access and disk space. Retrying in five minutes.";
  }
  return { ...snapshot, recoveryMessage };
}
const migrations = app.isPackaged
  ? path.join(process.resourcesPath, "migrations")
  : path.join(app.getAppPath(), "prisma", "migrations");
const log = (error: unknown) => {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(
      path.join(dataDir, "paintpro.log"),
      `${new Date().toISOString()} ${String(error)}\n`,
    );
  } catch {
    console.error(error);
  }
};
function secureWindow(options: Electron.BrowserWindowConstructorOptions = {}) {
  const win = new BrowserWindow({
    ...options,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...options.webPreferences,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (event) => event.preventDefault());
  return win;
}
async function checkPrinter(window: BrowserWindow, name: string) {
  if (!name) return;
  const devices = await window.webContents.getPrintersAsync();
  if (!devices.some((device) => device.name === name)) {
    throw new Error(
      "The saved printer is unavailable. Check Settings → Billing & printing or save the invoice as a PDF.",
    );
  }
}
async function outputHtml(
  window: BrowserWindow,
  html: string,
  format: string,
  operation: string,
  filename: string,
  options = billingSchema.parse({}),
  saleInvoice = false,
) {
  const thermal = format === "58" || format === "80";
  const paperWidth = thermal ? Number(format) : format === "A5" ? 148 : 210;
  const printWindow = secureWindow({
    show: false,
    width: Math.ceil((paperWidth / 25.4) * 96),
    height: 800,
    useContentSize: true,
  });
  try {
    await printWindow.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(html)}`,
    );
    const contentHeight = await printWindow.webContents.executeJavaScript(
      `(${fitPrintLayout.toString()})(document, ${JSON.stringify(format)})`,
    );
    const heightInches = Math.max(3, contentHeight / 96 + 0.15);
    if (operation === "pdf") {
      const out = await dialog.showSaveDialog(window, {
        defaultPath: filename + ".pdf",
        filters: [{ name: "PDF document", extensions: ["pdf"] }],
      });
      if (out.canceled || !out.filePath) return { cancelled: true };
      const buffer = await printWindow.webContents.printToPDF(
        format === "A4" || format === "A5"
          ? { pageSize: format, printBackground: true, preferCSSPageSize: true }
          : {
              pageSize: {
                width: paperWidth / 25.4,
                height: heightInches,
              },
              printBackground: true,
              margins: { top: 0, bottom: 0, left: 0, right: 0 },
            },
      );
      await fs.promises.writeFile(out.filePath, buffer);
      return { path: out.filePath };
    }
    await new Promise<void>((resolve, reject) =>
      printWindow.webContents.print(
        {
          silent: Boolean(options.printerName) || (saleInvoice && options.salesPrinterFallback === "default"),
          ...(options.printerName ? { deviceName: options.printerName } : {}),
          // Print every invoice page on a separate sheet, even on duplex printers.
          ...(saleInvoice ? { duplexMode: "simplex" as const } : {}),
          copies: options.printCopies,
          collate: true,
          printBackground: true,
          ...(format === "A4" || format === "A5"
            ? { pageSize: format }
            : {
                pageSize: {
                  width: paperWidth * 1000,
                  height: Math.ceil(heightInches * 25400),
                },
                margins: { marginType: "none" as const },
              }),
        },
        (ok, error) =>
          ok ? resolve() : reject(new Error(error || "Printing cancelled")),
      ),
    );
    return { printed: true };
  } finally {
    printWindow.destroy();
  }
}
async function dispatch(
  window: BrowserWindow,
  service: StoreService,
  action: string,
  payload: unknown,
) {
  if (action === "status" && service.can("backup"))
    return { ...await service.status(), recoveryMessage, recoveryWarning };
  if (action === "openCashier") {
    service.need("users");
    const win =
      cashierWindow() ??
      (await createStoreWindow(new StoreService(service.db), true));
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return true;
  }
  if (action === "report") return report(service, payload);
  if (action === "estimate") {
    const p = z.object({
      cart: z.unknown(),
      reference: z.string().uuid(),
      createdAt: z.string().datetime(),
      format: z.enum(["A4", "A5", "58", "80"]),
      operation: z.enum(["preview","print","pdf"]),
    }).parse(payload);
    const quote = await service.estimate(p.cart);
    const settings = await service.settings();
    const reference = "EST-" + p.reference.slice(0,8).toUpperCase();
    const html = estimateHtml(quote, settings, reference, new Date(p.createdAt), p.format);
    if (p.operation === "preview") return html;
    const options = billingSchema.parse(settings);
    if (p.operation === "print") await checkPrinter(window, options.printerName);
    return outputHtml(window, html, p.format, p.operation, reference, options);
  }
  if (action === "invoice") {
    const p = z
      .object({
        kind: z.enum(["sale","purchase"]).default("sale"),
        id: z.number().int().positive(),
        format: z.enum(["A4", "A5", "58", "80"]).default("A4"),
      })
      .parse(payload);
    return (p.kind === "purchase" ? purchaseBillHtml : invoiceHtml)(service, p.id, p.format);
  }
  if (action === "print") {
    const p = z
      .object({
        kind: z.enum(["sale","purchase"]).default("sale"),
        id: z.number().int().positive(),
        format: z.enum(["A4", "A5", "58", "80"]),
        operation: z.enum(["print", "pdf"]),
      })
      .parse(payload);
    const purchase = p.kind === "purchase";
    const html = await (purchase ? purchaseBillHtml : invoiceHtml)(service, p.id, p.format);
    const query = {where:{id:p.id},select:{number:true as const}};
    const { number } = purchase ? await service.db.purchase.findUniqueOrThrow(query) : await service.db.sale.findUniqueOrThrow(query);
    const options = billingSchema.parse(await service.settings());
    if (p.operation === "print")
      await checkPrinter(window, options.printerName);
    return outputHtml(
      window,
      html,
      p.format,
      p.operation,
      `${purchase ? "Purchase" : "Invoice"}-${number.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
      options,
      !purchase,
    );
  }
  if (action === "export") {
    service.need("reports");
    const p = z
      .object({ format: z.enum(["xlsx", "pdf"]), report: z.unknown() })
      .parse(payload);
    const data = await report(service, p.report);
    if (p.format === "pdf") {
      const monthly = data.name === "Monthly sales";
      const period = monthly && data.from.slice(0,7) === data.to.slice(0,7) &&
        data.from.endsWith("-01") && new Date(data.to + "T00:00:00Z").getUTCDate() ===
          new Date(Date.UTC(+data.to.slice(0,4), +data.to.slice(5,7), 0)).getUTCDate()
        ? data.from.slice(0,7) : data.from + "_to_" + data.to;
      const daily = monthly && data.from.slice(0,7) === data.to.slice(0,7)
        ? await report(service, {name:"Daily sales", from:data.from, to:data.to}) : null;
      return outputHtml(
        window,
        reportHtml(data, await service.settings(), daily?.rows),
        "A4",
        "pdf",
        monthly ? "Monthly-sales-" + period : data.name,
      );
    }
    const out = await dialog.showSaveDialog(window, {
      defaultPath: data.name + ".xlsx",
      filters: [{ name: "Excel workbook", extensions: ["xlsx"] }],
    });
    if (out.canceled || !out.filePath) return { cancelled: true };
    await fs.promises.writeFile(
      out.filePath,
      excelWorkbook(data.rows, data.name),
    );
    return { path: out.filePath };
  }
  if (action === "printers") {
    service.need("settings");
    return (await window.webContents.getPrintersAsync()).map((p) => ({
      name: p.name,
      label: p.displayName || p.name,
    }));
  }
  if (action === "printerSetup") {
    service.need("settings");
    await shell.openExternal("ms-settings:printers");
    return true;
  }
  if (action === "billing" || action === "testPrint") {
    service.need("settings");
    const options = billingSchema.parse(payload);
    await checkPrinter(window, options.printerName);
    if (action === "billing") return service.saveBilling(options);
    const html = documentHtml(
      "Test print",
      await service.settings(),
      "<p>Printer setup · " +
        options.paperSize +
        (options.paperSize.startsWith("A") ? "" : " mm") +
        "</p><p>0123456789</p><p>Sample total: 123.45</p>",
      options.paperSize,
    );
    return outputHtml(window, html, options.paperSize, "print", "Test", {
      ...options,
      printCopies: 1,
    }, true);
  }
  if (action === "snapshot" && service.can("backup")) {
    return { ...(await service.snapshot((payload as {view?:string})?.view === "workspace")), recovery: { driveFolder, recoveryMessage, recoveryWarning,
      local: (await service.settings()).backupDirectory || defaultBackups } };
  }
  if (action === "backupDirectory") {
    service.need("settings");
    const { drive, disconnect } = z.object({
      drive: z.boolean().optional(), disconnect: z.boolean().optional(),
    }).parse(payload);
    if (disconnect) {
      fs.rmSync(driveConfig, { force: true });
      driveFolder = "";
      driveConfigError = recoveryWarning = false;
      nextCheck = 0;
      recoveryMessage = "";
      pendingCopy = undefined;
      return { disconnected: true };
    }
    const result = await dialog.showOpenDialog(window, {
      title: drive ? "Choose a private folder inside Google Drive" : "Choose local backup folder",
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled) return { cancelled: true };
    const value = result.filePaths[0];
    const other = drive ? (await service.settings()).backupDirectory || defaultBackups : driveFolder;
    if (other && path.resolve(value).toLowerCase() === path.resolve(other).toLowerCase())
      throw new Error("Select different folders for the local and Drive copies.");
    if (drive) {
      const answer = await dialog.showMessageBox(window, {
        type: "warning", buttons: ["Cancel", "Enable backups"], cancelId: 0, defaultId: 0,
        message: "Is this a private Google Drive synced folder?",
        detail: value + "\nPaintPro will copy the full store database and recovery ZIP here. Anyone with folder access can read these files. Confirm sync in Google Drive for desktop.",
      });
      if (answer.response !== 1) return { cancelled: true };
      fs.writeFileSync(driveConfig, JSON.stringify(value));
      driveFolder = value;
      driveConfigError = false;
      nextCheck = 0;
      return completeBackup(service, await backup(service, other));
    }
    const first = await backup(service, value);
    recoveryMessage = "";
    pendingCopy = undefined;
    await service.db.setting.upsert({
      where: { key: "backupDirectory" },
      create: { key: "backupDirectory", value },
      update: { value },
    });
    await completeBackup(service, first);
    return { path: value, recoveryMessage };
  }
  if (action === "backup") {
    service.need("backup");
    const p = z.object({ usb: z.boolean().default(false) }).parse(payload);
    let destination: string | undefined;
    if (p.usb) {
      const result = await dialog.showSaveDialog(window, {
        defaultPath: `paintpro-${Date.now()}.db`,
        filters: [{ name: "PaintPro backup", extensions: ["db"] }],
      });
      if (result.canceled) return { cancelled: true };
      destination = result.filePath;
      if (destination && fs.existsSync(destination))
        throw new Error("Choose a new backup filename");
    }
    const saved = await backup(
      service,
      (await service.settings()).backupDirectory || defaultBackups,
      destination,
    );
    return destination ? saved : completeBackup(service, saved);
  }
  if (action === "restore") {
    service.need("settings");
    await service.confirmAdmin(
      z.object({ adminPassword: z.string() }).parse(payload).adminPassword,
    );
    if (cashierWindow())
      throw new Error("Close the cashier window before restoring a backup.");
    const result = await dialog.showOpenDialog(window, {
      filters: [{ name: "PaintPro backup", extensions: ["db"] }],
      properties: ["openFile"],
    });
    if (result.canceled) return { cancelled: true };
    const confirm = await dialog.showMessageBox(window, {
      type: "warning",
      buttons: ["Cancel", "Restore backup"],
      defaultId: 0,
      cancelId: 0,
      message: "Replace current business data with this backup?",
      detail:
        "A safety backup will be created first. You will need to sign in again.",
    });
    if (confirm.response !== 1) return { cancelled: true };
    service.need("settings");
    await restore(
      service,
      result.filePaths[0],
      activeFile,
      defaultBackups,
      migrations,
    );
    pendingCopy = undefined;
    recoveryMessage = "";
    nextCheck = 0;
    return { restored: true };
  }
  return service.execute(action, payload);
}
// Each window owns its authentication state. All requests share the store queue.
const sessions = new Map<Electron.WebContents, WindowSession>();
type WindowSession = {
  win: BrowserWindow;
  store: StoreService;
  cashierOnly: boolean;
  lastInput: number;
  generation: number;
};
const idleLimit = 15 * 60_000;
function expire(session: WindowSession) {
  session.generation++;
  session.store.endSession();
  if (!session.win.isDestroyed())
    session.win.webContents.send("paintpro:expired");
}
function checkIdle(session: WindowSession) {
  if (session.store.user && (Date.now() < session.lastInput || Date.now() - session.lastInput >= idleLimit))
    expire(session);
}
const cashierWindow = () =>
  [...sessions.values()].find((s) => s.cashierOnly)?.win;

let prompting = false;
let readyToQuit = false;
async function requestClose(main: BrowserWindow) {
  if (prompting || closing) return;
  prompting = true;
  let backUpOnExit = true;
  let backupFailure: string | undefined;
  try {
    await queue;
    if (main.isDestroyed()) return;
    const configured = (await service.db.user.count()) > 0;
    if (configured) {
      const answer = await dialog.showMessageBox(main, {
        type: "question",
        title: "Close PaintPro",
        message: "Back up your store before closing PaintPro?",
        detail: (cashierWindow() ? "The cashier window will also close. " : "") +
          "Unsaved work will be lost. Skipping this backup leaves automatic backups enabled.",
        buttons: ["Back up and close", "Close without backup", "Cancel"],
        defaultId: 0,
        cancelId: 2,
        noLink: true,
      });
      if (answer.response !== 0 && answer.response !== 1) return;
      backUpOnExit = answer.response === 0;
    }
    // Stop new requests before draining accepted work, including cashier sales.
    closing = true;
    for (const { win } of sessions.values()) win.setEnabled(false);
    main.setTitle(backUpOnExit ? "PaintPro · Backing up before closing…" : "PaintPro · Closing…");
    if (backUpOnExit) main.setProgressBar(2);
    await queue;
    if (backUpOnExit && (configured || await service.db.user.count())) {
      backupFailure = "Could not create the closing backup. Check folder access and disk space.";
      const directory = (await service.settings()).backupDirectory || defaultBackups;
      await completeBackup(service, await backup(service, directory));
      if (recoveryWarning) {
        backupFailure = recoveryMessage;
        throw new Error(backupFailure);
      }
      backupFailure = undefined;
    }
    await service.db.$disconnect();
    if (backupTimer) clearInterval(backupTimer);
    readyToQuit = true;
    app.quit();
  } catch (error) {
    log(error);
    if (backupFailure) {
      recoveryWarning = true;
      recoveryMessage = backupFailure;
    }
    for (const { win } of sessions.values()) win.setEnabled(true);
    if (!main.isDestroyed()) {
      main.setTitle("PaintPro");
      main.setProgressBar(-1);
      await dialog.showMessageBox(main, {
        type: "error",
        title: "PaintPro is still open",
        message: backupFailure ? "Backup incomplete. PaintPro stayed open." : "PaintPro could not close safely.",
        detail: backupFailure
          ? backupFailure + " Check Settings → Backup & restore, then try closing again."
          : "Finish any open work and try closing again.",
        buttons: ["OK"],
      });
    }
  } finally {
    if (!readyToQuit) closing = false;
    prompting = false;
  }
}
async function createStoreWindow(store: StoreService, cashierOnly: boolean) {
  const win = secureWindow({
    width: 1480,
    height: 960,
    minWidth: 1080,
    minHeight: 720,
    backgroundColor: "#F5F8F8",
    title: cashierOnly ? "PaintPro · Cashier" : "PaintPro",
    autoHideMenuBar: true,
    icon: path.join(app.getAppPath(), "assets", "icon.ico"),
    webPreferences: { preload: path.join(__dirname, "preload.cjs") },
  });

  const contents = win.webContents;
  if (!cashierOnly) {
    win.on("close", event => {
      if (readyToQuit) return;
      event.preventDefault();
      void requestClose(win);
    });
  }
  sessions.set(contents, {
    win,
    store,
    cashierOnly,
    lastInput: Date.now(),
    generation: 0,
  });
  win.on("blur", () => store.lockPrivacy());
  contents.on("did-start-loading", () => store.lockPrivacy());
  win.on("closed", () => {
    sessions.delete(contents);
  });
  try {
    if (!app.isPackaged && process.env.PAINTPRO_DEV_URL)
      await win.loadURL(process.env.PAINTPRO_DEV_URL);
    else await win.loadFile(path.join(app.getAppPath(), "dist", "index.html"));
    return win;
  } catch (error) {
    if (!win.isDestroyed()) win.destroy();
    throw error;
  }
}
app.on("second-instance", () => {
  const existing = window && !window.isDestroyed() ? window : cashierWindow();
  existing?.show();
  existing?.focus();
});
const writes = new Set([
  "saveMaster",
  "sale",
  "deleteStock",
  "deleteCatalogItem",
  "deleteSale",
  "restoreSale",
  "purchase",
  "receive",
  "loan",
  "payment",
  "adjustment",
  "recipe",
  "batch",
  "return",
  "exchange",
  "expense",
  "reverse",
  "transfer",
  "closing",
  "settings",
  "billing",
  "backup",
  "backupDirectory",
]);
app
  .whenReady()
  .then(async () => {
    if (!locked) return;
    service = new StoreService(await initialize(activeFile, migrations));
    const expireAll = () => {
      for (const session of sessions.values()) expire(session);
    };
    powerMonitor.on("lock-screen", expireAll);
    powerMonitor.on("suspend", expireAll);
    setInterval(() => {
      for (const session of sessions.values()) checkIdle(session);
    }, 5000).unref();
    ipcMain.on("paintpro:activity", (event) => {
      const session = sessions.get(event.sender);
      if (!session || event.senderFrame !== event.sender.mainFrame) return;
      checkIdle(session);
      session.lastInput = Date.now();
    });
    ipcMain.handle("paintpro:call", (event, action, payload) => {
      if (closing) return { ok: false, error: "PaintPro is closing." };
      const session = sessions.get(event.sender);
      if (!session || event.senderFrame !== event.sender.mainFrame)
        return { ok: false, error: "Untrusted request" };
      checkIdle(session);
      const generation = session.generation;
      const task = queue.then(async () => {
        try {
          if (
            typeof action !== "string" ||
            Buffer.byteLength(JSON.stringify(payload ?? {})) > 8_000_000
          )
            throw new Error("Invalid request");
          if (session.win.isDestroyed()) throw new Error("Session closed");
          checkIdle(session);
          if (generation !== session.generation)
            throw new Error("Session expired. Sign in again.");
          if (
            !session.store.user &&
            !["status", "login", "setup", "logout", "lockPrivacy"].includes(
              action,
            )
          )
            throw new Error("Please sign in");
          if (session.cashierOnly && action === "setup")
            throw new Error("Setup requires the main window.");
          if (action === "login" && session.store.user)
            throw new Error("Sign out first.");
          const data =
            session.cashierOnly && action === "login"
              ? await session.store.login(payload, true)
              : await dispatch(session.win, session.store, action, payload);
          if (generation !== session.generation) {
            session.store.endSession();
            throw new Error("Session expired. Sign in again.");
          }
          if (action === "login") session.lastInput = Date.now();
          if (writes.has(action) && !(data as any)?.cancelled) {
            for (const [contents, other] of sessions) {
              if (
                other === session ||
                !other.store.user ||
                contents.isDestroyed()
              )
                continue;
              if (
                action === "saveMaster" &&
                payload?.entity === "user" &&
                Number(payload.values?.id) === other.store.user.id
              ) {
                expire(other);
                continue;
              }
              contents.send("paintpro:changed");
            }
          }
          return { ok: true, data };
        } catch (error: any) {
          log(
            "Request failed: " +
              (error instanceof z.ZodError
                ? "validation"
                : error.code || "operation"),
          );
          return {
            ok: false,
            error:
              error instanceof z.ZodError
                ? error.issues
                    .map((i) => `${i.path.join(".")}: ${i.message}`)
                    .join("; ")
                : error.code?.startsWith("P")
                  ? "Unable to save. Check unique codes, linked records, and field values."
                  : error.message || "Operation failed",
          };
        }
      });
      queue = task;
      return task;
    });
    window = await createStoreWindow(service, false);
    try {
      if (fs.existsSync(driveConfig)) driveFolder = z.string().parse(JSON.parse(fs.readFileSync(driveConfig, "utf8")));
    } catch (error) {
      log(error);
      recoveryMessage = "Select the Google Drive folder again.";
      driveConfigError = recoveryWarning = true;
    }
    let checking = false;
    const autoBackup = () => {
      if (checking || closing) return;
      checking = true;
      queue = queue.then(async () => {
        try {
          if (!(await service.db.user.count())) return;
          const directory = (await service.settings()).backupDirectory || defaultBackups;
          const last = await service.db.backupLog.findFirst({
            where: { kind: { in: ["AUTO", "MANUAL"] }, path: { startsWith: path.join(directory, "paintpro-") } },
            orderBy: { id: "desc" },
          });
          const today = last && path.dirname(last.path) === directory &&
            /^paintpro-[\dTZ-]+-(auto|manual)\.db$/.test(path.basename(last.path)) &&
            new Date(last.createdAt).toLocaleDateString() === new Date().toLocaleDateString();
          const due = Date.now() >= (pendingCopy ? retryAt : nextCheck);
          if (!last || !today || !fs.existsSync(last.path) || (due && !(await matchesSnapshot(last)))) {
            await completeBackup(service, await backup(service, directory, undefined, "AUTO"));
          } else if (due) {
            await completeBackup(service, { path: last.path, hash: last.hash, size: last.size });
          }
        } catch (e) {
          recoveryWarning = true;
          nextCheck = 0;
          recoveryMessage = "Automatic backup failed. Check the local folder and available disk space.";
          log(e);
        } finally {
          checking = false;
        }
      });
    };
    autoBackup();
    backupTimer = setInterval(autoBackup, 60000);
  })
  .catch((error) => {
    log(error);
    dialog.showErrorBox("PaintPro could not start", String(error));
    app.exit(1);
  });
app.on("window-all-closed", () => app.quit());
app.on("before-quit", (event) => {
  if (readyToQuit || !locked) return;
  const main = [...sessions.values()].find(s => !s.cashierOnly)?.win;
  if (main) {
    event.preventDefault();
    void requestClose(main);
    return;
  }
  if (closing) return;
  event.preventDefault();
  closing = true;
  if (backupTimer) clearInterval(backupTimer);
  queue.finally(async () => {
    await service?.db.$disconnect();
    app.quit();
  });
});
process.on("uncaughtException", log);
process.on("unhandledRejection", log);
