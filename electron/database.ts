import { PrismaClient } from "../generated/prisma";
import { readdir, readFile, mkdir, access, rename } from "node:fs/promises";
import path from "node:path";
export const openDatabase = (file: string) =>
  new PrismaClient({
    datasources: { db: { url: `file:${file.replaceAll("\\", "/")}` } },
  });
const exists = async (file: string) => {
  try {
    await access(file);
    return true;
  } catch (e: any) {
    if (e.code === "ENOENT") return false;
    throw e;
  }
};
export async function preserveDatabase(file: string, destination: string) {
  if (await exists(file)) await rename(file, destination);
  for (const suffix of ["-wal", "-shm"])
    if (await exists(file + suffix))
      await rename(file + suffix, destination + suffix);
}
export async function initialize(
  file: string,
  migrationDir: string,
  options: { recoverInterruptedRestore?: boolean } = {},
) {
  await mkdir(path.dirname(file), { recursive: true });
  if (
    options.recoverInterruptedRestore !== false &&
    (await exists(file + ".previous"))
  ) {
    await preserveDatabase(
      file,
      file + ".interrupted-restore-" + Date.now() + ".db",
    );
    await rename(file + ".previous", file);
  }
  const db = openDatabase(file);
  try {
    await db.$executeRawUnsafe("PRAGMA foreign_keys = ON");
    await db.$queryRawUnsafe("PRAGMA busy_timeout = 10000");
    await db.$queryRawUnsafe("PRAGMA journal_mode = WAL");
    await db.$executeRawUnsafe(
      "CREATE TABLE IF NOT EXISTS _app_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
    );
    const applied = await db.$queryRawUnsafe<{ name: string }[]>(
      "SELECT name FROM _app_migrations ORDER BY name",
    );
    const names = (await readdir(migrationDir, { withFileTypes: true }))
      .filter((e) => e.isDirectory())
      .map((e) => e.name)
      .sort();
    if (applied.some((r, i) => r.name !== names[i]))
      throw new Error(
        "Database migration history is newer than or incompatible with this application",
      );
    for (const name of names.slice(applied.length)) {
      const sql = await readFile(
        path.join(migrationDir, name, "migration.sql"),
        "utf8",
      );
      await db.$transaction(
        async (tx) => {
          for (const statement of sql
            .split(";")
            .map((s) => s.trim())
            .filter(Boolean))
            await tx.$executeRawUnsafe(statement);
          await tx.$executeRawUnsafe(
            "INSERT INTO _app_migrations (name,applied_at) VALUES (?,?)",
            name,
            new Date().toISOString(),
          );
        },
        { timeout: 30000 },
      );
    }
    const check = await db.$queryRawUnsafe<any[]>("PRAGMA quick_check");
    if (check[0]?.quick_check !== "ok")
      throw new Error("Database integrity check failed");
    if ((await db.$queryRawUnsafe<any[]>("PRAGMA foreign_key_check")).length)
      throw new Error("Database contains invalid references");
    return db;
  } catch (error) {
    await db.$disconnect();
    throw error;
  }
}
