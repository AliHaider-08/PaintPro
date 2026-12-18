import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "../generated/prisma";

export const newPassword = z
  .string()
  .max(128)
  .refine(
    (v) => Array.from(v.trim()).length >= 15,
    "Use at least 15 characters. Try several unrelated words.",
  )
  .refine(
    (v) =>
      !/^(?:password|admin|paintpro|qwerty|letmein|1234567890|devzone|adnan)[\d\s!@#$%^&*._-]*$/i.test(
        v.trim(),
      ) &&
      !/^(.{1,5})\1+$/su.test(v.trim()) &&
      new Set(v.toLowerCase()).size >= 5,
    "This password is too predictable. Choose a different passphrase.",
  );

const version = "scrypt-64m-v1";
function derive(value: string, salt: string, legacy = false) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      value,
      salt,
      64,
      legacy
        ? { N: 16384, r: 8, p: 1 }
        : { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 },
      (err, key) => (err ? reject(err) : resolve(key)),
    ),
  );
}
export async function hashPassword(value: string) {
  const salt = randomBytes(16).toString("hex");
  return [version, salt, (await derive(value, salt)).toString("hex")].join(":");
}
export function isLegacy(hash: string) {
  return /^[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash);
}
export async function verifyPassword(value: string, stored = "") {
  const legacy = isLegacy(stored);
  const [tag, salt, key] = (legacy ? "legacy:" + stored : stored).split(":");
  const valid =
    (legacy || tag === version) &&
    /^[a-f0-9]{32}$/.test(salt) &&
    /^[a-f0-9]{128}$/.test(key);
  const derived = await derive(value, valid ? salt : "0".repeat(32), legacy);
  return valid && timingSafeEqual(derived, Buffer.from(key, "hex"));
}

// All store windows use the same serialized IPC queue and persisted counters.
export async function checkCredential(
  db: PrismaClient,
  scope: string,
  secret: string,
  account: { active: boolean; passwordHash: string; id: number } | null,
  message: string,
) {
  const prior = await db.authLimit.findUnique({ where: { scope } });
  const now = Date.now();
  if (prior && prior.blockedUntil.getTime() > now) {
    throw new Error(
      "Too many attempts. Try again in " +
        Math.ceil((prior.blockedUntil.getTime() - now) / 1000) +
        " seconds.",
    );
  }
  const ok = await verifyPassword(secret, account?.passwordHash);
  if (!account?.active || !ok) {
    const failures =
      (prior && now - prior.updatedAt.getTime() < 15 * 60000
        ? prior.failures
        : 0) + 1;
    const wait = failures < 5 ? 0 : Math.min(900, 30 * 2 ** (failures - 5));
    const updatedAt = new Date();
    const data = {
      failures,
      updatedAt,
      blockedUntil: new Date(updatedAt.getTime() + wait * 1000),
    };
    await db.authLimit.upsert({
      where: { scope },
      update: data,
      create: { scope, ...data },
    });
    if (wait)
      await db.auditLog.create({
        data: {
          action: "AUTH_LOCKOUT",
          reference: String(account?.id ?? "unknown"),
          detail: JSON.stringify({ seconds: wait }),
        },
      });
    throw new Error(message);
  }
  if (prior) await db.authLimit.deleteMany({ where: { scope } });
}
