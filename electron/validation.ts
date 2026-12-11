import { z } from "zod";
export const id = z.coerce.number().int().positive();
export const text = z.string().trim().min(1).max(250);
export const note = z.string().trim().max(4000).default("");
export const amount = z.coerce
  .number()
  .finite()
  .min(0)
  .max(21474836.47)
  .refine(
    (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.0001,
    "Use at most two decimal places",
  );
export const quantity = z.coerce
  .number()
  .finite()
  .positive()
  .max(2147483.647)
  .refine(
    (v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 0.0001,
    "Use at most three decimal places",
  );
const bounded = (value: number) => {
  assert(
    Number.isSafeInteger(value) && Math.abs(value) <= 2147483647,
    "Value exceeds the supported transaction range",
  );
  return value;
};
export const m = (v: number) => bounded(Math.round(v * 100));
export const q = (v: number) => bounded(Math.round(v * 1000));
export const nonnegativeQuantity = z.coerce
  .number()
  .min(0)
  .max(2147483.647)
  .refine(
    (v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 0.0001,
    "Use at most three decimal places",
  );
export const lineTotal = (price: number, quantity: number) => {
  const numerator = BigInt(price) * BigInt(quantity) + 500n;
  return bounded(Number((numerator - (numerator < 0 ? 999n : 0n)) / 1000n));
};
export const sum = (rows: any[], key: string) =>
  rows.reduce((s, r) => s + (r[key] || 0), 0);
export const ref = (prefix: string) =>
  `${prefix}-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
export function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
export const paymentSchema = z.object({
  amount: amount.default(0),
  method: z.enum(["Cash", "Bank transfer", "Card"]).default("Cash"),
  accountId: id.optional(),
});
