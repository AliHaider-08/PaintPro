import { PrismaClient } from "../generated/prisma";
import { readdir, readFile, mkdir, access, rename } from "node:fs/promises";
import path from "node:path";
export const openDatabase = (file: string) =>
  new PrismaClient({
    datasources: { db: { url: `file:${file.replaceAll("\\", "/")}` } },
  });
export async function initialize(file: string, migrationDir: string) {
  await mkdir(path.dirname(file), { recursive: true });
  const exists = async (p: string) => {
    try {
      await access(p);
      return true;
    } catch {
      return false;
    }
  };
  if (await exists(file + ".previous")) {
    if (!(await exists(file))) await rename(file + ".previous", file);
    else
      await rename(
        file + ".previous",
        file + ".recovered-" + Date.now() + ".db",
      );
  }
  const db = openDatabase(file);
  await db.$executeRawUnsafe("PRAGMA foreign_keys = ON");
  await db.$queryRawUnsafe("PRAGMA busy_timeout = 10000");
  await db.$queryRawUnsafe("PRAGMA journal_mode = WAL");
  await db.$executeRawUnsafe(
    "CREATE TABLE IF NOT EXISTS _app_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)",
  );
  const applied = await db.$queryRawUnsafe<{ name: string }[]>(
    "SELECT name FROM _app_migrations",
  );
  for (const name of (await readdir(migrationDir)).sort()) {
    if (applied.some((r) => r.name === name) || name === "migration_lock.toml")
      continue;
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
  return db;
}
