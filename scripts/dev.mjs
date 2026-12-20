import { archiveHash } from "./project-backup.mjs";
import { spawn } from "node:child_process";
import { build } from "esbuild";
import { createServer } from "vite";
await build({
  define: { PAINTPRO_ARCHIVE_HASH: JSON.stringify(archiveHash) },
  entryPoints: ["electron/main.ts", "electron/preload.ts"],
  outdir: "dist-electron",
  outExtension: { ".js": ".cjs" },
  bundle: true,
  platform: "node",
  external: ["electron", "../generated/prisma"],
});
const server = await createServer();
await server.listen();
const { default: electron } = await import("electron");
const env = { ...process.env, PAINTPRO_DEV_URL: "http://127.0.0.1:5173" };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(electron, ["."], { stdio: "inherit", env });
child.on("exit", async (code) => {
  await server.close();
  process.exit(code ?? 0);
});
