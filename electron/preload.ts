import { contextBridge, ipcRenderer } from "electron";
const actions = new Set([
  "status",
  "setup",
  "login",
  "logout",
  "snapshot",
  "saveMaster",
  "sale",
  "purchase",
  "receive",
  "payment",
  "adjustment",
  "recipe",
  "batch",
  "return",
  "exchange",
  "expense",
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
  "barcode",
]);
contextBridge.exposeInMainWorld(
  "paintpro",
  Object.freeze({
    call: async (action: string, payload: unknown = {}) => {
      if (!actions.has(action)) throw new Error("Unknown operation");
      const result = await ipcRenderer.invoke("paintpro:call", action, payload);
      if (!result.ok) throw new Error(result.error);
      return result.data;
    },
  }),
);
