import { app, BrowserWindow, ipcMain, dialog } from "electron";
import path from "node:path";
import fs from "node:fs";
import { initialize } from "./database";
import { StoreService } from "./service";
import { backup, restore } from "./backups";
import { invoiceHtml, reportHtml } from "./printing";
import { report } from "./reports";
import { z } from "zod";
import { excelWorkbook } from "./excel";
import bwipjs from "bwip-js";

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
async function outputHtml(
  html: string,
  format: string,
  operation: string,
  filename: string,
) {
  const thermal = format !== "A4";
  const paperWidth = thermal ? Number(format) : 210;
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
      "Math.ceil(document.body.getBoundingClientRect().height)",
    );
    const heightInches = Math.max(3, contentHeight / 96 + 0.15);
    if (operation === "pdf") {
      const out = await dialog.showSaveDialog(window, {
        defaultPath: filename + ".pdf",
        filters: [{ name: "PDF document", extensions: ["pdf"] }],
      });
      if (out.canceled || !out.filePath) return { cancelled: true };
      const buffer = await printWindow.webContents.printToPDF(
        format === "A4"
          ? { pageSize: "A4", printBackground: true }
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
          silent: false,
          printBackground: true,
          ...(format === "A4"
            ? { pageSize: "A4" as const }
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
async function dispatch(action: string, payload: unknown) {
  if (action === "report") return report(service, payload);
  if (action === "invoice") {
    const p = z
      .object({
        id: z.number().int().positive(),
        format: z.enum(["A4", "58", "80"]).default("A4"),
      })
      .parse(payload);
    return invoiceHtml(service, p.id, p.format);
  }
  if (action === "print") {
    const p = z
      .object({
        id: z.number().int().positive(),
        format: z.enum(["A4", "58", "80"]),
        operation: z.enum(["print", "pdf"]),
      })
      .parse(payload);
    return outputHtml(
      await invoiceHtml(service, p.id, p.format),
      p.format,
      p.operation,
      `Invoice-${p.id}`,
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
  if (action === "barcode") {
    service.need("catalog");
    const p = z.object({ code: z.string().min(1).max(100) }).parse(payload);
    const image = await bwipjs.toBuffer({
      bcid: "code128",
      text: p.code,
      scale: 3,
      height: 12,
      includetext: true,
    });
    return "data:image/png;base64," + image.toString("base64");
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
    await restore(service, result.filePaths[0], activeFile, defaultBackups);
    service.db = await initialize(activeFile, migrations);
    return { restored: true };
  }
  return service.execute(action, payload);
}
app.on("second-instance", () => {
  window?.show();
  window?.focus();
});
app
  .whenReady()
  .then(async () => {
    if (!locked) return;
    service = new StoreService(await initialize(activeFile, migrations));
    window = secureWindow({
      width: 1480,
      height: 960,
      minWidth: 1080,
      minHeight: 720,
      backgroundColor: "#F5F8F8",
      title: "PaintPro",
      autoHideMenuBar: true,
      icon: path.join(app.getAppPath(), "assets", "icon.ico"),
      webPreferences: { preload: path.join(__dirname, "preload.cjs") },
    });
    ipcMain.handle("paintpro:call", (event, action, payload) => {
      if (
        event.sender !== window.webContents ||
        event.senderFrame !== window.webContents.mainFrame
      )
        return { ok: false, error: "Untrusted request" };
      const task = queue.then(async () => {
        try {
          if (
            typeof action !== "string" ||
            Buffer.byteLength(JSON.stringify(payload ?? {})) > 8_000_000
          )
            throw new Error("Invalid request");
          return { ok: true, data: await dispatch(action, payload) };
        } catch (error: any) {
          log(error);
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
    if (process.env.PAINTPRO_DEV_URL)
      await window.loadURL(process.env.PAINTPRO_DEV_URL);
    else
      await window.loadFile(path.join(app.getAppPath(), "dist", "index.html"));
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
