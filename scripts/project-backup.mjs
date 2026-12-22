import { mkdir, readdir, readFile, writeFile, rename, unlink } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { zipSync, unzipSync, strToU8 } from "fflate";

// Bundle only rebuildable project inputs. Never include a live store or .env.
const files = {};
async function collect(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = dir + "/" + entry.name;
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) await collect(name);
    else if (/\.(tsx?|mjs|css|sql|prisma|woff2|txt|png|jpe?g|svg|ico|md|ps1)$/i.test(name))
      files[name] = await readFile(name);
  }
}
if (process.argv.includes("--client")) {
  // A client needs restore instructions and their installer, not the developer project.
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  files["RECOVERY.txt"] = strToU8([
    "PaintPro " + version + " for 64-bit Windows",
    "",
    "Keep the installer and a recent verified .db backup in a secure location.",
    "This guide contains no store data. Your .db file contains business and login records.",
    "",
    "To recover on a new PC, install this version of PaintPro or a newer compatible version.",
    "Complete first-time setup and sign in as administrator.",
    "Open Settings > Backup & restore and select Restore from backup.",
    "Select your .db backup and confirm with the current administrator password.",
    "After the app restarts, sign in with the account from the restored backup.",
    "Check the store name, balances and backup folder before recording new sales.",
  ].join("\r\n"));
} else {
for (const dir of ["electron","src","prisma","scripts","assets","tests","docs"]) await collect(dir);
for (const file of ["package.json","package-lock.json","index.html","tsconfig.json","vite.config.ts","vitest.config.ts","README.md",".gitignore"])
  files[file] = await readFile(file);
files["RECOVERY.txt"] = strToU8([
  "Keep this project ZIP together with your PaintPro .db snapshots.",
  "For normal recovery, install the same or a newer compatible PaintPro release.",
  "Open Settings > Backup & restore, confirm your admin password and select the .db.",
  "On a fresh computer complete temporary admin setup first. Sign in with the restored credentials afterward.",
  "Check both backup folders after recovery. Keep these files private.",
  "Developer rebuild on Windows with Node.js 22 and npm: extract to a new directory,",
  "create .env containing DATABASE_URL=file:./paintpro.db then run npm ci, npm run build and npm start.",
  "To package a Windows installer run npm run dist. Dependencies require network access."
].join("\r\n"));
}
await mkdir(".data", {recursive:true});
const archive = ".data/paintpro-project.zip";
const pending = archive + "." + randomUUID() + ".partial";
const bytes = zipSync(files,{level:6,mtime:new Date(2020,0,1)});
export const archiveHash = createHash("sha256").update(bytes).digest("hex");
try {
  await writeFile(pending, bytes, {flag:"wx", flush:true});
  const saved = await readFile(pending);
  if (!saved.equals(bytes)) throw new Error("Project ZIP write failed verification");
  const restored = unzipSync(saved);
  for (const [name, original] of Object.entries(files)) {
    if (!restored[name] || !Buffer.from(original).equals(restored[name]))
      throw new Error("Project ZIP verification failed for " + name);
  }
  await rename(pending, ".data/paintpro-project-" + archiveHash + ".zip");
  if (!process.argv.includes("--keep-running-archive")) {
    await writeFile(pending, bytes, { flag:"wx", flush:true });
    await rename(pending, archive);
  }
} finally {
  await unlink(pending).catch(() => {});
}
