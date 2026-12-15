import type { StoreService, Row } from "./service";
import { z } from "zod";
import { id, text, ref, assert, sum } from "./validation";

/** Keep the original transaction and append a compensating ledger entry. */
export async function reverseFinancialEntry(
  service: StoreService,
  input: unknown,
) {
  service.need("accounts");
  const p = z
    .object({
      kind: z.enum(["customer", "supplier", "expense"]),
      id,
      reason: text,
    })
    .parse(input);
  return service.transaction(async (tx) => {
    const prior = await tx.financialReversal.findUnique({
      where: { kind_originalId: { kind: p.kind, originalId: p.id } },
    });
    assert(!prior, "This entry has already been reversed");
    const original: Row =
      p.kind === "expense"
        ? await tx.expense.findUniqueOrThrow({ where: { id: p.id } })
        : p.kind === "customer"
          ? await tx.salePayment.findUniqueOrThrow({ where: { id: p.id } })
          : await tx.purchasePayment.findUniqueOrThrow({ where: { id: p.id } });
    assert(
      original.amount > 0,
      "Reversal entries cannot themselves be reversed",
    );
    if (p.kind === "customer")
      assert(
        original.customerId,
        "Walk-in payments cannot be reversed. Return the original sale to correct it.",
      );
    const invoiceId =
      p.kind === "customer" ? original.saleId : original.purchaseId;
    if (p.kind !== "expense" && invoiceId) {
      const invoice =
        p.kind === "customer"
          ? await tx.sale.findUniqueOrThrow({
              where: { id: invoiceId },
              include: { payments: true, returns: true },
            })
          : await tx.purchase.findUniqueOrThrow({
              where: { id: invoiceId },
              include: { payments: true, returns: true },
            });
      const available =
        sum(invoice.payments, "amount") - sum(invoice.returns, "refund");
      assert(
        available >= original.amount,
        "This payment has already funded a refund and cannot be reversed",
      );
    }
    const reference = ref("REV");
    const data = { amount: -original.amount, accountId: original.accountId };
    const entry =
      p.kind === "expense"
        ? await tx.expense.create({
            data: {
              ...data,
              category: original.category,
              description: "Reversal of EXP-" + original.id + ": " + p.reason,
              userId: service.user!.id,
            },
          })
        : p.kind === "customer"
          ? await tx.salePayment.create({
              data: {
                ...data,
                saleId: original.saleId,
                customerId: original.customerId,
                method: original.method,
                reference,
              },
            })
          : await tx.purchasePayment.create({
              data: {
                ...data,
                purchaseId: original.purchaseId,
                supplierId: original.supplierId,
                method: original.method,
                reference,
              },
            });
    const reversal = await tx.financialReversal.create({
      data: {
        kind: p.kind,
        originalId: original.id,
        reversalId: entry.id,
        reference,
        reason: p.reason,
        userId: service.user!.id,
      },
    });
    await service.cash(
      tx,
      original.accountId,
      p.kind === "customer" ? -original.amount : original.amount,
      "REVERSAL",
      reference,
      p.reason,
    );
    await service.audit(tx, "FINANCIAL_REVERSAL", reference, {
      kind: p.kind,
      originalId: original.id,
      reversalId: entry.id,
      amount: original.amount,
      reason: p.reason,
    });
    return reversal;
  });
}
