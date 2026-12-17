import { contextBridge, ipcRenderer } from "electron";
const actions = new Set([
  "status",
  "openCashier",
  "setup",
  "login",
  "logout",
  "snapshot",
  "saveMaster",
  "sale",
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
