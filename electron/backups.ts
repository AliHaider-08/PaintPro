import { StoreService } from "./service";
import { openDatabase, initialize, preserveDatabase } from "./database";
import {
  open,
  constants,
  stat,
  mkdir,
  readdir,
  copyFile,
  unlink,
  rename,
} from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
async function digest(file: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}
export async function matchesSnapshot(snapshot: Snapshot) {
  try {
    return (await stat(snapshot.path)).size === snapshot.size &&
      (await digest(snapshot.path)) === snapshot.hash;
  } catch (error: any) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}
export async function verifyBackup(file: string) {
  const handle = await open(file, "r");
  const header = Buffer.alloc(16);
  try {
    await handle.read(header);
  } finally {
    await handle.close();
  }
  if (header.toString() !== "SQLite format 3\0")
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
  if (!destination) await mkdir(directory, { recursive: true });
  const file =
    destination ||
    path.join(
      directory,
      `paintpro-${new Date().toISOString().replace(/[:.]/g, "-")}-${kind.toLowerCase()}.db`,
    );
  const pending = file + "." + crypto.randomUUID() + ".partial";
  let hash: string, size: number;
  try {
    await service.db.$executeRawUnsafe("VACUUM INTO ?", pending);
    await verifyBackup(pending);
    hash = await digest(pending);
    size = (await stat(pending)).size;
    if (destination) {
      await copyFile(pending, file, constants.COPYFILE_EXCL);
      if (!(await matchesSnapshot({ path: file, hash, size })))
        throw new Error("Export verification failed");
    } else {
      await rename(pending, file);
    }
  } finally {
    await unlink(pending).catch(() => {});
  }
  const recordedKind = destination ? "EXPORT" : kind;
  await service.transaction(async tx => {
    await tx.backupLog.create({ data: { path: file, hash, size, kind: recordedKind } });
    await service.audit(tx, "BACKUP", file, { hash, size, kind: recordedKind });
  });
  return { path: file, hash, size };
}

// Only prune unchanged snapshots recorded by this store after publication succeeds.
export async function pruneBackups(service: StoreService, snapshot: Snapshot) {
  const directory = path.dirname(snapshot.path);
  const retention = Number((await service.settings()).backupRetention || 30);
  if (!Number.isInteger(retention) || retention < 1 || retention > 365)
    throw new Error("Invalid backup retention");
  const rows = await service.db.backupLog.findMany({
    where: { kind: { in: ["AUTO", "MANUAL"] } },
    orderBy: { id: "desc" },
  });
  const present = new Set(await readdir(directory));
  if (present.size <= retention) return;
  let kept = 0;
  for (const row of rows) {
    if (path.dirname(row.path) !== directory ||
        !/^paintpro-[\dTZ-]+-(auto|manual)\.db$/.test(path.basename(row.path)) ||
        !present.delete(path.basename(row.path)) ||
        !(await matchesSnapshot(row))) continue;
    if (++kept > retention && row.path !== snapshot.path) await unlink(row.path);
  }
}
export async function restore(
  service: StoreService,
  file: string,
  activeFile: string,
  backupDir: string,
  migrationDir: string,
) {
  if (
    path.resolve(file).toLowerCase() === path.resolve(activeFile).toLowerCase()
  )
    throw new Error("Choose a backup file rather than the active database");
  const versions = (await verifyBackup(file)).sort();
  const current = (
    await service.db.$queryRawUnsafe<{ name: string }[]>(
      "SELECT name FROM _app_migrations ORDER BY name",
    )
  ).map((r) => r.name);
  if (
    !versions.length ||
    versions.length > current.length ||
    versions.some((name, i) => name !== current[i])
  )
    throw new Error(
      "Backup database version is newer than or incompatible with this application",
    );
  const originalHash = await digest(file);
  const log = await service.db.backupLog.findFirst({
    where: { path: file },
    orderBy: { id: "desc" },
  });
  if (log && log.hash !== originalHash)
    throw new Error("Backup checksum has changed");
  const localDirectory = (await service.settings()).backupDirectory || "";
  await backup(service, backupDir, undefined, "PRE_RESTORE");
  const staged = activeFile + ".restore-" + crypto.randomUUID(),
    previous = activeFile + ".previous";
  try {
    await copyFile(file, staged, constants.COPYFILE_EXCL);
    if ((await digest(staged)) !== originalHash) throw new Error("Restore copy verification failed");
    await verifyBackup(staged);
    const [checkpoint] = await service.db.$queryRawUnsafe<{ busy: number | bigint }[]>(
      "PRAGMA wal_checkpoint(TRUNCATE)",
    );
    if (Number(checkpoint.busy)) throw new Error("Database is busy. Retry restore later.");
  } catch (error) {
    await unlink(staged).catch(() => {});
    throw error;
  }
  await service.db.$disconnect();
  await rename(activeFile, previous);
  let installed = false;
  try {
    await rename(staged, activeFile);
    installed = true;
    service.db = await initialize(activeFile, migrationDir, {
      recoverInterruptedRestore: false,
    });
    // A restored store must not redirect automatic copies to another machine's folder.
    await service.db.setting.upsert({
      where: { key: "backupDirectory" },
      create: { key: "backupDirectory", value: localDirectory },
      update: { value: localDirectory },
    });
    await service.db.auditLog.create({
      data: {
        action: "RESTORE",
        reference: file,
        detail: JSON.stringify({ from: versions, to: current }),
      },
    });
    await unlink(previous);
    service.endSession();
  } catch (error) {
    await service.db.$disconnect();
    if (installed)
      await preserveDatabase(
        activeFile,
        activeFile + ".failed-restore-" + Date.now() + ".db",
      );
    await rename(previous, activeFile);
    service.db = await initialize(activeFile, migrationDir, {
      recoverInterruptedRestore: false,
    });
    throw error;
  }
}

export type Snapshot = { path: string; hash: string; size: number };

async function publish(source: string, file: string, hash: string) {
  try {
    if ((await digest(file)) === hash) return;
    throw new Error("An existing backup has a different checksum");
  } catch (error: any) {
    if (error.code !== "ENOENT") throw error;
  }
  const pending = file + "." + crypto.randomUUID() + ".partial";
  try {
    await copyFile(source, pending);
    if ((await digest(pending)) !== hash) throw new Error("Copy verification failed");
    await rename(pending, file);
  } finally {
    await unlink(pending).catch(() => {});
  }
}

// Drive for desktop handles transport. A verified folder copy is not a cloud receipt.
export async function publishRecovery(
  service: StoreService, snapshot: Snapshot, archive: string, drive = "",
  expectedArchiveHash?: string,
) {
  const local = path.dirname(snapshot.path);
  if (!(await matchesSnapshot(snapshot))) throw new Error("Local backup checksum mismatch");
  const projectHash = await digest(archive);
  if (expectedArchiveHash && projectHash !== expectedArchiveHash)
    throw new Error("Project ZIP does not match this build");
  const name = "paintpro-project-" + projectHash.slice(0, 16) + ".zip";
  await publish(archive, path.join(local, name), projectHash);
  if (!drive) return;
  const { realpath } = await import("node:fs/promises");
  if ((await realpath(local)).toLowerCase() === (await realpath(drive)).toLowerCase())
    throw new Error("Choose separate local and Drive folders");
  const file = path.join(drive, path.basename(snapshot.path));
  await publish(archive, path.join(drive, name), projectHash);
  await publish(snapshot.path, file, snapshot.hash);
  const existing = await service.db.backupLog.findFirst({
    where: { path: file, kind: "DRIVE", hash: snapshot.hash },
  });
  if (!existing) {
    await service.db.backupLog.create({ data: { ...snapshot, path: file, kind: "DRIVE" } });
    await service.audit(service.db, "BACKUP", file, { kind: "DRIVE", hash: snapshot.hash });
  }
}
