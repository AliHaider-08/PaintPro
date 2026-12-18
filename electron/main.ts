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
import { backup, restore } from "./backups";
import { invoiceHtml, reportHtml, documentHtml } from "./printing";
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
const migrations = app.isPackaged
  ? path.join(process.resourcesPath, "migrations")
  : path.join(app.getAppPath(), "prisma", "migrations");
const log = (error: unknown) => {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.appendFileSync(
    path.join(dataDir, "paintpro.log"),
    `${new Date().toISOString()} ${String(error)}\n`,
  );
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
    if (thermal)
      await printWindow.webContents.insertCSS(
        `body{width:${(paperWidth / 25.4) * 96}px}`,
      );
    const contentHeight = await printWindow.webContents.executeJavaScript(
      "document.fonts.ready.then(() => Math.ceil(document.body.getBoundingClientRect().height))",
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
          ? { pageSize: format, printBackground: true }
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
          silent: Boolean(options.printerName),
          deviceName: options.printerName,
          copies: options.printCopies,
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
  if (action === "invoice") {
    const p = z
      .object({
        id: z.number().int().positive(),
        format: z.enum(["A4", "A5", "58", "80"]).default("A4"),
      })
      .parse(payload);
    return invoiceHtml(service, p.id, p.format);
  }
  if (action === "print") {
    const p = z
      .object({
        id: z.number().int().positive(),
        format: z.enum(["A4", "A5", "58", "80"]),
        operation: z.enum(["print", "pdf"]),
      })
      .parse(payload);
    const html = await invoiceHtml(service, p.id, p.format);
    const { number } = await service.db.sale.findUniqueOrThrow({where:{id:p.id},select:{number:true}});
    const options = billingSchema.parse(await service.settings());
    if (p.operation === "print")
      await checkPrinter(window, options.printerName);
    return outputHtml(
      window,
      html,
      p.format,
      p.operation,
      `Invoice-${number.replace(/[^a-zA-Z0-9_-]/g, "_")}`,
      options,
    );
  }
  if (action === "export") {
    service.need("reports");
    const p = z
      .object({ format: z.enum(["xlsx", "pdf"]), report: z.unknown() })
      .parse(payload);
    const data = await report(service, p.report);
    if (p.format === "pdf")
      return outputHtml(
        window,
        reportHtml(data, await service.settings()),
        "A4",
        "pdf",
        data.name,
      );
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
    });
  }
  if (action === "backupDirectory") {
    service.need("settings");
    const result = await dialog.showOpenDialog(window, {
      properties: ["openDirectory", "createDirectory"],
    });
    if (result.canceled) return { cancelled: true };
    const value = result.filePaths[0];
    await service.db.setting.upsert({
      where: { key: "backupDirectory" },
      create: { key: "backupDirectory", value },
      update: { value },
    });
    return { path: value };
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
    return backup(
      service,
      (await service.settings()).backupDirectory || defaultBackups,
      destination,
    );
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
    const autoBackup = () => {
      queue = queue.then(async () => {
        try {
          if (!(await service.db.user.count())) return;
          const last = await service.db.backupLog.findFirst({
            where: { kind: "AUTO" },
            orderBy: { id: "desc" },
          });
          if (
            last &&
            new Date(last.createdAt).toLocaleDateString() ===
              new Date().toLocaleDateString()
          )
            return;
          await backup(
            service,
            (await service.settings()).backupDirectory || defaultBackups,
            undefined,
            "AUTO",
          );
        } catch (e) {
          log(e);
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
