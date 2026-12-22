import { archiveHash } from "./project-backup.mjs";
import { build } from "esbuild";
await build({
  define: { PAINTPRO_ARCHIVE_HASH: JSON.stringify(archiveHash) },
  entryPoints: ["electron/main.ts", "electron/preload.ts"],
  outdir: "dist-electron",
  outExtension: { ".js": ".cjs" },
  bundle: true,
  minify: process.argv.includes("--client"),
  platform: "node",
  target: "node22",
  external: ["electron", "../generated/prisma"],
});
