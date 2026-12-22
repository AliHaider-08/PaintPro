import { contextBridge, ipcRenderer } from "electron";
const actions = new Set([
  "status",
  "openCashier",
  "setup",
  "login",
  "changePassword",
  "unlockPrivacy",
  "lockPrivacy",
  "logout",
  "snapshot",
  "history",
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
  "report",
  "export",
  "invoice",
  "estimate",
  "print",
  "backup",
  "restore",
  "backupDirectory",
  "printers",
  "printerSetup",
  "billing",
  "testPrint",
]);
contextBridge.exposeInMainWorld(
  "paintpro",
  Object.freeze({
    onSessionExpired: (callback: () => void) => {
      const listener = () => callback();
      ipcRenderer.on("paintpro:expired", listener);
      return () => {ipcRenderer.removeListener("paintpro:expired", listener);};
    },
    onStoreChange: (callback: () => void) => {
      const listener = () => callback();
      ipcRenderer.on("paintpro:changed", listener);
      return () => {
        ipcRenderer.removeListener("paintpro:changed", listener);
      };
    },
    call: async (action: string, payload: unknown = {}) => {
      if (!actions.has(action)) throw new Error("Unknown operation");
      const result = await ipcRenderer.invoke("paintpro:call", action, payload);
      if (!result.ok) throw new Error(result.error);
      return result.data;
    },
  }),
);

if (process.isMainFrame) {
  let last = 0;
  const activity = (event: Event) => {
    if (!event.isTrusted || Date.now() - last < 1000) return;
    last = Date.now();
    ipcRenderer.send("paintpro:activity");
  };
  for (const event of ["keydown", "pointerdown", "wheel", "touchstart"])
    window.addEventListener(event, activity, { capture: true, passive: true });
}
