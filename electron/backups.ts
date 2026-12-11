import { StoreService } from "./service";
import { openDatabase } from "./database";
import {
  readFile,
  stat,
  mkdir,
  copyFile,
  unlink,
  readdir,
  rename,
} from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
export async function verifyBackup(file: string) {
  const header = (await readFile(file)).subarray(0, 16).toString();
  if (header !== "SQLite format 3\0")
    throw new Error("This file is not a SQLite backup");
  const db = openDatabase(file);
  try {
    const checks = await db.$queryRawUnsafe<any[]>("PRAGMA integrity_check");
    if (checks.some((r) => r.integrity_check !== "ok"))
      throw new Error("Backup integrity verification failed");
    const foreign = await db.$queryRawUnsafe<any[]>("PRAGMA foreign_key_check");
    if (foreign.length) throw new Error("Backup contains invalid references");
    await db.user.count();
    await db.stockMovement.count();
    const migrations = await db.$queryRawUnsafe<{ name: string }[]>(
      "SELECT name FROM _app_migrations",
    );
    return migrations.map((m) => m.name);
  } finally {
    await db.$disconnect();
  }
}
export async function backup(
  service: StoreService,
  directory: string,
  destination?: string,
  kind = "MANUAL",
) {
  await mkdir(directory, { recursive: true });
  const file =
    destination ||
    path.join(
      directory,
      `paintpro-${new Date().toISOString().replace(/[:.]/g, "-")}-${kind.toLowerCase()}.db`,
    );
  await service.db.$executeRawUnsafe("VACUUM INTO ?", file);
  await verifyBackup(file);
  const hash = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
  const size = (await stat(file)).size;
  await service.db.backupLog.create({ data: { path: file, hash, size, kind } });
  await service.audit(service.db, "BACKUP", file, { hash, size, kind });
  if (!destination) {
    const retention = Number((await service.settings()).backupRetention || 30);
    const files = (await readdir(directory))
      .filter((n) => /^paintpro-[\dTZ-]+-(auto|manual)\.db$/.test(n))
      .sort()
      .reverse();
    for (const name of files.slice(retention))
      await unlink(path.join(directory, name));
  }
  return { path: file, hash, size };
}
export async function restore(
  service: StoreService,
  file: string,
  activeFile: string,
  backupDir: string,
) {
  if (
    path.resolve(file).toLowerCase() === path.resolve(activeFile).toLowerCase()
  )
    throw new Error("Choose a backup file rather than the active database");
  const migrations = await verifyBackup(file);
  const current = await service.db.$queryRawUnsafe<{ name: string }[]>(
    "SELECT name FROM _app_migrations",
  );
  if (
    current.some((m) => !migrations.includes(m.name)) ||
    migrations.some((m) => !current.some((c) => c.name === m))
  )
    throw new Error("Backup database version differs from this application");
  const originalHash = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
  const log = await service.db.backupLog.findFirst({
    where: { path: file },
    orderBy: { id: "desc" },
  });
  if (log && log.hash !== originalHash)
    throw new Error("Backup checksum has changed");
  await backup(service, backupDir, undefined, "PRE_RESTORE");
  const staged = activeFile + ".restore-" + crypto.randomUUID(),
    previous = activeFile + ".previous";
  await copyFile(file, staged);
  await verifyBackup(staged);
  await service.db.$queryRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)");
  await service.db.$disconnect();
  for (const suffix of ["-wal", "-shm"])
    await unlink(activeFile + suffix).catch((e: any) => {
      if (e.code !== "ENOENT") throw e;
    });
  await rename(activeFile, previous);
  try {
    await rename(staged, activeFile);
  } catch (error) {
    await rename(previous, activeFile);
    throw error;
  }
  service.user = null;
  await unlink(previous).catch(() => {});
}
