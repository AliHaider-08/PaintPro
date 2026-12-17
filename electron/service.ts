import { orderedCategories } from "./store-categories";
import { categorySizes } from "./category-sizes";
import { returnValues } from "./return-values";
import { PrismaClient, Prisma } from "../generated/prisma";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  id,
  text,
  note,
  amount,
  quantity,
  nonnegativeQuantity,
  m,
  q,
  lineTotal,
  sum,
  ref,
  assert,
  paymentSchema,
} from "./validation";
import { reverseFinancialEntry } from "./financial-corrections";
type Tx = Prisma.TransactionClient;
export type Row = Record<string, any>;
export const billingSchema = z.object({
  printerName: z.string().max(512).default(""),
  paperSize: z.enum(["A4", "A5", "58", "80"]).default("A5"),
  autoPrint: z.enum(["true", "false"]).default("false"),
  printCopies: z.coerce.number().int().min(1).max(5).default(1),
});
const imageData = z
  .string()
  .max(3000000)
  .refine(
    (v) =>
      v === "" ||
      /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
    "Choose a PNG, JPEG or WebP image",
  );
const password = z
  .string()
  .min(10, "Use a password of at least 10 characters")
  .max(128);
const hash = (value: string) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(value, salt, 64).toString("hex")}`;
};
const verify = (value: string, stored: string) => {
  const [salt, key] = stored.split(":");
  const actual = scryptSync(value, salt, 64);
  return timingSafeEqual(actual, Buffer.from(key, "hex"));
};
const permissions: Record<string, string[]> = {
  Admin: ["*"],
  Manager: [
    "catalog",
    "inventory",
    "purchase",
    "sale",
    "discount",
    "mixing",
    "parties",
    "payment",
    "expense",
    "accounts",
    "reports",
    "profit",
    "returns",
    "backup",
  ],
  Cashier: ["sale"],
};
const variantInclude = {
  product: {
    include: {
      brand: true,
      category: { select: { id: true, name: true, description: true } },
    },
  },
  unit: true,
  stock: true,
  outputBatch: true,
};
const saleLinesSchema = z.object({
  customerId: id.optional(),
  mode: z.enum(["Retail", "Wholesale"]),
  items: z
    .array(z.object({ variantId: id, quantity }))
    .min(1)
    .max(200),
});
const saleSchema = saleLinesSchema.extend({
  discount: amount.default(0),
  payment: paymentSchema,
  expectedSubtotal: z.number().int().nonnegative().optional(),
});
const salesInclude = {
  customer: true,
  items: { include: { returnItems: true } },
  payments: true,
  returns: true,
};
const purchasesInclude = {
  supplier: true,
  items: { include: { returnItems: true } },
  payments: true,
  returns: true,
};

export class StoreService {
  user: Row | null = null;
  private failures = new Map<string, { count: number; until: number }>();
  constructor(public db: PrismaClient) {}
  need(action: string) {
    assert(this.user, "Please sign in");
    assert(
      this.user.permissions.includes("*") ||
        this.user.permissions.includes(action),
      "You do not have permission for this operation",
    );
  }
  can(action: string) {
    return (
      !!this.user &&
      (this.user.permissions.includes("*") ||
        this.user.permissions.includes(action))
    );
  }
  async audit(tx: Tx, action: string, reference: string, detail: unknown = {}) {
    await tx.auditLog.create({
      data: {
        userId: this.user?.id,
        action,
        reference,
        detail: JSON.stringify(detail),
      },
    });
  }
  async transaction<T>(work: (tx: Tx) => Promise<T>) {
    return this.db.$transaction(work, { timeout: 20000 });
  }
  async settings() {
    return Object.fromEntries(
      (await this.db.setting.findMany()).map((r) => [r.key, r.value]),
    );
  }
  async status() {
    const lastBackup = this.can("backup")
      ? await this.db.backupLog.findFirst({
          orderBy: { id: "desc" },
          select: { id: true },
        })
      : null;
    return {
      setup: (await this.db.user.count()) === 0,
      user: this.user,
      lastBackupId: lastBackup?.id,
    };
  }
  async setup(data: unknown) {
    const p = z
      .object({
        name: text,
        username: text,
        password,
        shopName: text,
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/)
          .default("PKR"),
      })
      .parse(data);
    assert((await this.db.user.count()) === 0, "Setup is already complete");
    await this.transaction(async (tx) => {
      for (const [name, actions] of Object.entries(permissions))
        await tx.role.create({
          data: {
            name,
            permissions: { create: actions.map((action) => ({ action })) },
          },
        });
      const role = await tx.role.findUniqueOrThrow({
        where: { name: "Admin" },
      });
      await tx.user.create({
        data: {
          name: p.name,
          username: p.username.toLowerCase(),
          passwordHash: hash(p.password),
          roleId: role.id,
        },
      });
      for (const [key, value] of Object.entries({
        shopName: p.shopName,
        currency: p.currency,
        address: "Shuja Adda, Swabi",
        paperSize: "A5",
        phone: "",
        logo: "",
        receiptFooter: "Thank you for your business.",
        allowNegativeStock: "false",
        backupRetention: "30",
        backupDirectory: "",
      }))
        await tx.setting.create({ data: { key, value } });
      for (const [name, symbol, dimension] of [
        ["Liter", "L", "volume"],
        ["Bucket", "bucket", "volume"],
        ["Piece", "pc", "count"],
        ["Kilogram", "kg", "mass"],
      ])
        await tx.unit.create({ data: { name, symbol, dimension } });
      for (const name of ["Cash", "Bank", "Card"])
        await tx.cashAccount.create({ data: { name, type: name } });
      await tx.auditLog.create({
        data: {
          action: "SETUP",
          reference: "SYSTEM",
          detail: "First administrator created",
        },
      });
    });
    return true;
  }
  async login(data: unknown, cashierOnly = false) {
    const p = z
      .object({ username: text, password: z.string().max(128) })
      .parse(data);
    const key = p.username.toLowerCase();
    const fail = this.failures.get(key);
    assert(
      !fail || fail.count < 5 || Date.now() > fail.until,
      "Too many attempts. Try again in 30 seconds.",
    );
    const user = await this.db.user.findUnique({
      where: { username: key },
      include: { role: { include: { permissions: true } } },
    });
    if (!user?.active || !verify(p.password, user.passwordHash)) {
      this.failures.set(key, {
        count: (fail?.count || 0) + 1,
        until: Date.now() + 30000,
      });
      throw new Error("Invalid username or password");
    }
    assert(
      !cashierOnly || user.role.name === "Cashier",
      "Sign in with a cashier account in this window.",
    );
    this.failures.delete(key);
    this.user = {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role.name,
      // Older databases also granted cashiers party and payment access.
      permissions:
        user.role.name === "Cashier"
          ? [...permissions.Cashier]
          : user.role.permissions.map((p) => p.action),
    };
    await this.audit(this.db, "LOGIN", String(user.id));
    return this.user;
  }
  async logout() {
    if (this.user) await this.audit(this.db, "LOGOUT", String(this.user.id));
    this.user = null;
    return true;
  }
  async move(
    tx: Tx,
    variantId: number,
    delta: number,
    cost: number,
    type: string,
    reference: string,
    reason = "",
  ) {
    assert(
      Number.isSafeInteger(delta) && delta !== 0,
      "Quantity must be nonzero",
    );
    const balance = await tx.stockBalance.findUnique({ where: { variantId } });
    const next = (balance?.quantity || 0) + delta;
    const allow =
      (await tx.setting.findUnique({ where: { key: "allowNegativeStock" } }))
        ?.value === "true";
    assert(
      next >= 0 || (allow && this.can("inventory")),
      "Insufficient stock. The transaction was not saved.",
    );
    await tx.stockBalance.upsert({
      where: { variantId },
      create: { variantId, quantity: next },
      update: { quantity: next },
    });
    await tx.stockMovement.create({
      data: {
        variantId,
        quantity: delta,
        cost,
        type,
        reference,
        reason,
        userId: this.user!.id,
      },
    });
  }
  async cash(
    tx: Tx,
    accountId: number,
    value: number,
    type: string,
    reference: string,
    description: string,
  ) {
    assert(
      await tx.cashAccount.findUnique({ where: { id: accountId } }),
      "Choose a valid payment account",
    );
    if (value)
      await tx.cashTransaction.create({
        data: { accountId, amount: value, type, reference, description },
      });
  }
  private withinTransaction(tx: Tx) {
    const child = new StoreService(tx as PrismaClient);
    child.user = this.user;
    child.transaction = async (work) => work(tx);
    return child;
  }
  private async createPurchaseProduct(values: Row): Promise<{ id: number }> {
    this.need("purchase");
    const entry = z
      .object({
        categoryId: id,
        name: text,
        brandName: z.string().trim().max(250).default(""),
        packageSize: text,
        unitId: id,
        capacity: quantity,
        quantity,
        cost: amount,
        retail: amount,
        wholesale: amount.optional(),
      })
      .parse(values);
    return this.transaction(async (tx) => {
      const store = this.withinTransaction(tx);
      const {
        categoryId,
        name,
        brandName,
        packageSize,
        unitId,
        capacity,
        cost,
        retail,
        wholesale,
      } = entry;
      const product = await store.saveMaster({
        entity: "product",
        values: { categoryId, name, brandName },
      });
      // Only receiving the purchase posts stock, including for pending orders.
      return store.saveMaster({
        entity: "variant",
        values: {
          productId: product.id,
          packageSize,
          unitId,
          capacity,
          cost,
          retail,
          wholesale: wholesale ?? retail,
        },
      });
    });
  }
  async saveMaster(data: unknown) {
    const { entity, values } = z
      .object({
        entity: z.enum([
          "brand",
          "category",
          "unit",
          "customer",
          "supplier",
          "color",
          "cashAccount",
          "product",
          "purchaseProduct",
          "variant",
          "user",
          "customerPrice",
        ]),
        values: z.record(z.string(), z.unknown()),
      })
      .parse(data);
    this.need(
      entity === "user"
        ? "users"
        : entity === "customer" || entity === "supplier"
          ? "parties"
          : entity === "cashAccount"
            ? "accounts"
            : "catalog",
    );
    if (entity === "purchaseProduct") return this.createPurchaseProduct(values);
    if (entity === "supplier") this.need("purchase");
    const recordId = values.id ? id.parse(values.id) : undefined;
    let parsed: Row;
    const contact = {
      name: text,
      phone: z.string().max(80).default(""),
      address: note,
      openingBalance: amount.default(0),
    };
    switch (entity) {
      case "category":
        parsed = z
          .object({
            name: text,
            description: note,
            image: imageData.optional(),
          })
          .parse(values);
        break;
      case "brand":
        parsed = z.object({ name: text, description: note }).parse(values);
        break;
      case "unit":
        parsed = z
          .object({
            name: text,
            symbol: text,
            dimension: z.enum(["volume", "mass", "count"]),
          })
          .parse(values);
        break;
      case "customer":
        parsed = z
          .object({
            ...contact,
            type: z
              .enum(["Retail", "Wholesale", "Contractor", "Painter"])
              .default("Retail"),
            creditLimit: amount.default(0),
          })
          .parse(values);
        parsed.creditLimit = m(parsed.creditLimit);
        parsed.openingBalance = m(parsed.openingBalance);
        break;
      case "supplier":
        parsed = z
          .object({
            ...contact,
            brandName: z.string().trim().max(250).optional(),
          })
          .parse(values);
        parsed.openingBalance = m(parsed.openingBalance);
        break;
      case "cashAccount":
        parsed = z
          .object({
            name: text,
            type: z.enum(["Cash", "Bank", "Card"]),
            openingBalance: amount.default(0),
          })
          .parse(values);
        parsed.openingBalance = m(parsed.openingBalance);
        break;
      case "color":
        parsed = z
          .object({
            name: text,
            code: text,
            hex: z.string().regex(/^#[0-9a-fA-F]{6}$/),
          })
          .parse(values);
        break;
      case "product":
        parsed = z
          .object({
            name: text,
            sku: text.optional(),
            brandId: id.nullable().optional(),
            brandName: z.string().trim().max(250).optional(),
            categoryId: id.nullable().optional(),
            description: note,
            image: imageData.optional(),
            active: z.boolean().default(true),
          })
          .parse(values);
        break;
      case "variant":
        parsed = z
          .object({
            productId: id,
            packageSize: text,
            unitId: id,
            capacity: quantity.default(1),
            cost: amount,
            retail: amount,
            wholesale: amount,
            minimum: nonnegativeQuantity.default(0),
            openingStock: nonnegativeQuantity.default(0),
            active: z.boolean().default(true),
          })
          .parse(values);
        for (const k of ["cost", "retail", "wholesale"])
          parsed[k] = m(parsed[k]);
        parsed.capacity = q(parsed.capacity);
        parsed.minimum = q(parsed.minimum);
        break;
      case "customerPrice":
        parsed = z
          .object({ customerId: id, variantId: id, price: amount })
          .parse(values);
        parsed.price = m(parsed.price);
        break;
      case "user":
        this.need("users");
        parsed = z
          .object({
            name: text,
            username: text,
            roleId: id,
            active: z.boolean().default(true),
            password: password.optional().or(z.literal("")),
          })
          .parse(values);
        parsed.username = parsed.username.toLowerCase();
        if (parsed.password) parsed.passwordHash = hash(parsed.password);
        delete parsed.password;
        assert(recordId || parsed.passwordHash, "A password is required");
        break;
      default:
        throw new Error("Unknown entity");
    }
    return this.transaction(async (tx) => {
      if (entity === "customer" && !this.can("catalog")) {
        const old = recordId
          ? await tx.customer.findUniqueOrThrow({ where: { id: recordId } })
          : null;
        assert(
          parsed.creditLimit === (old?.creditLimit || 0) &&
            parsed.openingBalance === (old?.openingBalance || 0),
          "A manager must change credit limits and opening balances",
        );
      }
      if (
        (entity === "product" || entity === "supplier") &&
        parsed.brandName !== undefined
      ) {
        const name = parsed.brandName;
        delete parsed.brandName;
        parsed.brandId = name
          ? (
              await tx.brand.upsert({
                where: { name },
                create: { name },
                update: {},
              })
            ).id
          : null;
      }
      const model = entity === "variant" ? "productVariant" : entity;
      const delegate = (tx as any)[model];
      if (
        recordId &&
        ["customer", "supplier", "cashAccount"].includes(entity)
      ) {
        const old = await delegate.findUniqueOrThrow({
          where: { id: recordId },
        });
        assert(
          old.openingBalance === parsed.openingBalance,
          "Opening balances cannot be changed after creation. Record a payment or adjustment.",
        );
      }
      if (entity === "user" && recordId === this.user!.id)
        assert(
          parsed.active &&
            parsed.roleId ===
              (await tx.user.findUniqueOrThrow({ where: { id: recordId } }))
                .roleId,
          "You cannot disable or change your own role",
        );
      let openingStock = 0;
      if (entity === "variant") {
        const product = await tx.product.findUniqueOrThrow({
          where: { id: parsed.productId },
          select: { category: { select: { name: true } } },
        });
        const sizes = categorySizes(product.category?.name);
        if (sizes.length) {
          const size = sizes.find(
            (label) => label.toLowerCase() === parsed.packageSize.toLowerCase(),
          );
          if (size) parsed.packageSize = size;
          else {
            const existing = recordId
              ? await tx.productVariant.findUnique({ where: { id: recordId } })
              : null;
            assert(
              existing?.productId === parsed.productId &&
                existing?.packageSize === parsed.packageSize,
              "Choose a package size from " + sizes.join(", "),
            );
          }
        }
        openingStock = parsed.openingStock;
        delete parsed.openingStock;
      }
      if (entity === "product" && !parsed.sku && !recordId)
        parsed.sku = ref("ITEM");
      const result = recordId
        ? await delegate.update({ where: { id: recordId }, data: parsed })
        : await delegate.create({ data: parsed });
      if (entity === "variant") {
        if (!recordId && openingStock)
          await this.move(
            tx,
            result.id,
            q(openingStock),
            parsed.cost,
            "OPENING",
            ref("OPEN"),
          );
      }
      await this.audit(
        tx,
        recordId ? "UPDATE" : "CREATE",
        `${entity}:${result.id}`,
        entity === "category"
          ? { name: parsed.name, description: parsed.description }
          : entity === "user"
            ? { name: parsed.name, roleId: parsed.roleId }
            : parsed,
      );
      return { id: result.id };
    });
  }
  async sale(data: unknown) {
    this.need("sale");
    const p = saleSchema.parse(data);
    if (p.discount) this.need("discount");
    return this.transaction(async (tx) => {
      const { customer, items } = await this.saleLines(tx, p);
      assert(
        p.expectedSubtotal === undefined ||
          p.expectedSubtotal === sum(items, "total"),
        "Prices changed. Review the cart before completing this sale.",
      );
      return this.postSale(tx, p, customer, items);
    });
  }
  private async saleLines(tx: Tx, p: z.infer<typeof saleLinesSchema>) {
    assert(
      new Set(p.items.map((i) => i.variantId)).size === p.items.length,
      "Combine duplicate product lines",
    );

    const customer = p.customerId
      ? await tx.customer.findUniqueOrThrow({
          where: { id: p.customerId },
          include: { prices: true },
        })
      : null;
    const items: Row[] = [];
    for (const line of p.items) {
      const v = await tx.productVariant.findUniqueOrThrow({
        where: { id: line.variantId },
        include: variantInclude,
      });
      assert(v.active && v.product.active, "A selected product is inactive");
      const price =
        customer?.prices.find((x) => x.variantId === v.id)?.price ??
        (p.mode === "Wholesale" ? v.wholesale : v.retail);
      items.push({
        variantId: v.id,
        description: `${v.product.name} · ${v.packageSize}`,
        quantity: q(line.quantity),
        price,
        cost: v.cost,
        total: lineTotal(price, q(line.quantity)),
      });
    }

    return { customer, items };
  }
  private async postSale(
    tx: Tx,
    p: {
      mode: string;
      discount: number;
      payment: z.infer<typeof paymentSchema>;
    },
    customer: { id: number; creditLimit: number } | null,
    items: Row[],
  ) {
    const subtotal = sum(items, "total"),
      discount = m(p.discount),
      total = subtotal - discount,
      paid = m(p.payment.amount),
      cogs = items.reduce((s, i) => s + lineTotal(i.cost, i.quantity), 0);
    assert(
      total >= 0 && paid <= total,
      "Discount or payment exceeds the sale total",
    );
    assert(
      customer || paid === total,
      "Select a customer for a credit or partial sale",
    );
    if (total > paid && customer) {
      const outstanding = await this.partyBalance(tx, "customer", customer.id);
      assert(
        outstanding + total - paid <= customer.creditLimit,
        "This sale exceeds the customer credit limit",
      );
    }
    const sale = await tx.sale.create({
      data: {
        number: ref("INV"),
        customerId: customer?.id,
        mode: p.mode,
        subtotal,
        discount,
        total,
        cogs,
        userId: this.user!.id,
        items: { create: items as any },
      },
    });
    for (const i of items)
      await this.move(
        tx,
        i.variantId,
        -i.quantity,
        i.cost,
        "SALE",
        sale.number,
      );
    if (paid) {
      assert(p.payment.accountId, "Choose a payment account");
      await tx.salePayment.create({
        data: {
          saleId: sale.id,
          customerId: customer?.id,
          amount: paid,
          method: p.payment.method,
          accountId: p.payment.accountId,
          reference: sale.number,
        },
      });
      await this.cash(
        tx,
        p.payment.accountId,
        paid,
        "SALE",
        sale.number,
        "Sale payment",
      );
    }
    await this.audit(tx, "SALE", sale.number, { total, paid, cogs });
    return { id: sale.id, number: sale.number };
  }
  async purchase(data: unknown) {
    this.need("purchase");
    const p = z
      .object({
        supplierId: id,
        status: z.enum(["ORDERED", "RECEIVED"]).default("RECEIVED"),
        discount: amount.default(0),
        charges: amount.default(0),
        payment: paymentSchema,
        items: z
          .array(z.object({ variantId: id, quantity, price: amount }))
          .min(1)
          .max(200),
      })
      .parse(data);
    assert(
      new Set(p.items.map((i) => i.variantId)).size === p.items.length,
      "Combine duplicate product lines",
    );
    return this.transaction(async (tx) => {
      const items: Row[] = [];
      for (const line of p.items) {
        const v = await tx.productVariant.findUniqueOrThrow({
          where: { id: line.variantId },
          include: { product: true },
        });
        assert(v.active && v.product.active, "A selected product is inactive");
        items.push({
          variantId: v.id,
          description: `${v.product.name} · ${v.packageSize}`,
          quantity: q(line.quantity),
          price: m(line.price),
          landedCost: 0,
          total: lineTotal(m(line.price), q(line.quantity)),
        });
      }
      const subtotal = sum(items, "total"),
        total = subtotal - m(p.discount) + m(p.charges),
        paid = m(p.payment.amount);
      assert(
        total >= 0 && paid <= total,
        "Discount or payment exceeds purchase total",
      );
      assert(
        p.status === "RECEIVED" || paid === 0,
        "Receive the order before recording payment",
      );
      let allocated = 0;
      items.forEach((i, index) => {
        const share =
          index === items.length - 1
            ? total - allocated
            : Math.round(
                total * (subtotal ? i.total / subtotal : 1 / items.length),
              );
        allocated += share;
        i.landedCost = Math.round((share * 1000) / i.quantity);
      });
      const row = await tx.purchase.create({
        data: {
          number: ref(p.status === "ORDERED" ? "PO" : "PUR"),
          supplierId: p.supplierId,
          status: p.status,
          subtotal,
          discount: m(p.discount),
          charges: m(p.charges),
          total,
          userId: this.user!.id,
          receivedAt: p.status === "RECEIVED" ? new Date() : null,
          items: { create: items as any },
        },
      });
      if (p.status === "RECEIVED")
        await this.receiveItems(tx, row.number, items);
      if (paid) {
        assert(p.payment.accountId, "Choose a payment account");
        await tx.purchasePayment.create({
          data: {
            purchaseId: row.id,
            supplierId: p.supplierId,
            amount: paid,
            method: p.payment.method,
            accountId: p.payment.accountId,
            reference: row.number,
          },
        });
        await this.cash(
          tx,
          p.payment.accountId,
          -paid,
          "PURCHASE",
          row.number,
          "Purchase payment",
        );
      }
      await this.audit(tx, "PURCHASE", row.number, {
        total,
        paid,
        status: p.status,
      });
      return { id: row.id, number: row.number };
    });
  }
  async receiveItems(tx: Tx, reference: string, items: Row[]) {
    for (const i of items) {
      const old = await tx.productVariant.findUniqueOrThrow({
        where: { id: i.variantId },
        include: { stock: true },
      });
      const oldQty = Math.max(0, old.stock?.quantity || 0);
      const cost = Math.round(
        (oldQty * old.cost + i.quantity * i.landedCost) / (oldQty + i.quantity),
      );
      await this.move(
        tx,
        i.variantId,
        i.quantity,
        i.landedCost,
        "PURCHASE",
        reference,
      );
      await tx.productVariant.update({
        where: { id: i.variantId },
        data: { cost },
      });
    }
  }
  async receive(data: unknown) {
    this.need("purchase");
    const p = z.object({ id }).parse(data);
    return this.transaction(async (tx) => {
      const row = await tx.purchase.findUniqueOrThrow({
        where: { id: p.id },
        include: { items: true },
      });
      assert(row.status === "ORDERED", "This order has already been received");
      await this.receiveItems(tx, row.number, row.items);
      await tx.purchase.update({
        where: { id: p.id },
        data: { status: "RECEIVED", receivedAt: new Date() },
      });
      await this.audit(tx, "RECEIVE_ORDER", row.number);
      return true;
    });
  }
  async partyBalance(tx: Tx, kind: "customer" | "supplier", partyId: number) {
    if (kind === "customer") {
      const p = await tx.customer.findUniqueOrThrow({
        where: { id: partyId },
        include: {
          sales: { include: { returns: true } },
          payments: true,
          loans: true,
        },
      });
      return (
        sum(p.loans, "amount") +
        p.openingBalance +
        p.sales.reduce(
          (s, i) =>
            s + i.total - sum(i.returns, "total") + sum(i.returns, "refund"),
          0,
        ) -
        sum(p.payments, "amount")
      );
    }
    const p = await tx.supplier.findUniqueOrThrow({
      where: { id: partyId },
      include: {
        loans: true,
        purchases: {
          where: { status: "RECEIVED" },
          include: { returns: true },
        },
        payments: true,
      },
    });
    return (
      sum(p.loans, "amount") +
      p.openingBalance +
      p.purchases.reduce(
        (s, i) =>
          s + i.total - sum(i.returns, "total") + sum(i.returns, "refund"),
        0,
      ) -
      sum(p.payments, "amount")
    );
  }
  async loan(data: unknown) {
    this.need("payment");
    const p = paymentSchema
      .extend({
        kind: z.enum(["customer", "supplier"]),
        partyId: id,
        repayment: z.boolean(),
        accountId: id,
        note,
      })
      .parse(data);
    const customer = p.kind === "customer";
    if (!customer) this.need("purchase");
    if (!p.repayment) this.need("accounts");
    assert(m(p.amount) > 0, "Enter at least 0.01");
    return this.transaction(async (tx) => {
      const party = customer
        ? await tx.customer.findUniqueOrThrow({ where: { id: p.partyId } })
        : await tx.supplier.findUniqueOrThrow({ where: { id: p.partyId } });
      const link = customer
        ? { customerId: p.partyId }
        : { supplierId: p.partyId };
      const amount = m(p.amount) * (p.repayment ? -1 : 1);
      if (p.repayment) {
        const outstanding = await tx.loanEntry.aggregate({
          where: link,
          _sum: { amount: true },
        });
        assert(
          (outstanding._sum.amount ?? 0) >= -amount,
          "Repayment exceeds the outstanding cash loan",
        );
      }
      const reference = ref(p.repayment ? "REPAY" : "LOAN");
      const entry = await tx.loanEntry.create({
        data: {
          ...link,
          amount,
          reference,
          accountId: p.accountId,
          method: p.method,
          note: p.note,
        },
      });
      await this.cash(
        tx,
        p.accountId,
        customer ? -amount : amount,
        p.repayment ? "LOAN_REPAYMENT" : "LOAN",
        reference,
        [party.name, p.note].filter(Boolean).join(" · "),
      );
      await this.audit(
        tx,
        p.repayment ? "LOAN_REPAYMENT" : "LOAN",
        reference,
        entry,
      );
      return { id: entry.id };
    });
  }
  async payment(data: unknown) {
    this.need("payment");
    const p = z
      .object({
        kind: z.enum(["customer", "supplier"]),
        partyId: id,
        invoiceId: id.optional(),
        ...paymentSchema.shape,
      })
      .parse(data);
    if (p.kind === "supplier") this.need("purchase");
    assert(m(p.amount) > 0, "Payment must be greater than zero");
    return this.transaction(async (tx) => {
      const value = m(p.amount),
        customer = p.kind === "customer";
      assert(p.accountId, "Choose a payment account");
      let owing = 0;
      if (p.invoiceId) {
        const invoice: Row = customer
          ? await tx.sale.findUniqueOrThrow({
              where: { id: p.invoiceId },
              include: { payments: true, returns: true },
            })
          : await tx.purchase.findUniqueOrThrow({
              where: { id: p.invoiceId },
              include: { payments: true, returns: true },
            });
        assert(
          (customer ? invoice.customerId : invoice.supplierId) === p.partyId,
          "Invoice does not belong to selected party",
        );
        assert(
          customer || invoice.status === "RECEIVED",
          "Purchase order has not been received",
        );
        owing =
          invoice.total -
          sum(invoice.returns, "total") -
          sum(invoice.payments, "amount") +
          sum(invoice.returns, "refund");
      } else {
        const party = customer
          ? await tx.customer.findUniqueOrThrow({
              where: { id: p.partyId },
              include: { payments: { where: { saleId: null } } },
            })
          : await tx.supplier.findUniqueOrThrow({
              where: { id: p.partyId },
              include: { payments: { where: { purchaseId: null } } },
            });
        owing = party.openingBalance - sum(party.payments, "amount");
      }
      assert(
        value <= owing,
        "Payment exceeds the outstanding amount for this invoice or opening balance",
      );
      const reference = ref(customer ? "COL" : "PAY");
      if (customer)
        await tx.salePayment.create({
          data: {
            saleId: p.invoiceId,
            customerId: p.partyId,
            amount: value,
            method: p.method,
            accountId: p.accountId,
            reference,
          },
        });
      else
        await tx.purchasePayment.create({
          data: {
            purchaseId: p.invoiceId,
            supplierId: p.partyId,
            amount: value,
            method: p.method,
            accountId: p.accountId,
            reference,
          },
        });
      await this.cash(
        tx,
        p.accountId,
        customer ? value : -value,
        customer ? "COLLECTION" : "SUPPLIER_PAYMENT",
        reference,
        p.invoiceId ? `Invoice ${p.invoiceId}` : "Opening balance settlement",
      );
      await this.audit(tx, "PAYMENT", reference, { ...p, amount: value });
      return true;
    });
  }
  async adjustment(data: unknown) {
    this.need("inventory");
    const p = z
      .object({
        variantId: id,
        quantity: z.coerce.number().finite().min(-1e8).max(1e8),
        reason: text,
        kind: z
          .enum(["ADJUSTMENT", "DAMAGE", "OPENING", "CONVERSION"])
          .default("ADJUSTMENT"),
        targetVariantId: id.optional(),
        targetQuantity: quantity.optional(),
      })
      .parse(data);
    return this.transaction(async (tx) => {
      const v = await tx.productVariant.findUniqueOrThrow({
        where: { id: p.variantId },
        include: { unit: true },
      });
      const reference = ref("ADJ");
      const delta = q(p.quantity);
      assert(
        p.kind !== "DAMAGE" || delta < 0,
        "Damaged quantities must be negative",
      );
      assert(
        p.kind !== "OPENING" || delta > 0,
        "Opening stock must be positive",
      );
      if (p.kind === "CONVERSION") {
        assert(
          p.targetVariantId && p.targetQuantity && delta < 0,
          "Select an output package and enter a negative input quantity",
        );
        const target = await tx.productVariant.findUniqueOrThrow({
          where: { id: p.targetVariantId },
          include: { unit: true, stock: true },
        });
        assert(
          target.id !== v.id &&
            target.productId === v.productId &&
            target.unit.dimension === v.unit.dimension,
          "Convert packaging of the same product and measurement dimension",
        );
        assert(
          Math.abs(
            -delta * v.capacity - q(p.targetQuantity) * target.capacity,
          ) <= 1,
          "Input and output capacities must match",
        );
        const targetCost = Math.round((v.cost * v.capacity) / target.capacity);
        const existing = Math.max(0, target.stock?.quantity || 0),
          out = q(p.targetQuantity);
        const transferredCost = lineTotal(v.cost, -delta);
        const unitCost = Math.round((transferredCost * 1000) / out);
        await this.move(
          tx,
          target.id,
          out,
          unitCost,
          "CONVERSION",
          reference,
          p.reason,
        );
        await tx.productVariant.update({
          where: { id: target.id },
          data: {
            cost: Math.round(
              (existing * target.cost + out * unitCost) / (existing + out),
            ),
          },
        });
        void targetCost;
      }
      await tx.stockAdjustment.create({
        data: { reference, reason: p.reason, userId: this.user!.id },
      });
      await this.move(tx, v.id, delta, v.cost, p.kind, reference, p.reason);
      await this.audit(tx, p.kind, reference, p);
      return true;
    });
  }
  async recipe(data: unknown) {
    this.need("mixing");
    const p = z
      .object({
        name: text,
        colorId: id,
        outputName: text,
        outputQuantity: quantity,
        unitId: id,
        sellingPrice: amount,
        notes: note,
        materials: z
          .array(
            z.object({
              variantId: id,
              quantity,
              kind: z.enum(["BASE", "TINT"]),
            }),
          )
          .min(1)
          .max(50),
      })
      .parse(data);
    assert(
      p.materials.some((i) => i.kind === "BASE"),
      "Select at least one base paint",
    );
    assert(
      new Set(p.materials.map((i) => i.variantId)).size === p.materials.length,
      "Combine duplicate materials",
    );
    return this.transaction(async (tx) => {
      const { materials, ...rest } = p;
      const row = await tx.mixingRecipe.create({
        data: {
          ...rest,
          outputQuantity: q(p.outputQuantity),
          sellingPrice: m(p.sellingPrice),
          materials: {
            create: materials.map((i) => ({ ...i, quantity: q(i.quantity) })),
          },
        },
      });
      await this.audit(tx, "SAVE_RECIPE", String(row.id));
      return row;
    });
  }
  async batch(data: unknown) {
    this.need("mixing");
    const p = z
      .object({
        recipeId: id,
        multiplier: quantity.default(1),
        actualOutput: quantity,
        notes: note,
      })
      .parse(data);
    return this.transaction(async (tx) => {
      const recipe = await tx.mixingRecipe.findUniqueOrThrow({
        where: { id: p.recipeId },
        include: {
          color: true,
          materials: { include: { variant: { include: { product: true } } } },
        },
      });
      const reference = ref("MIX");
      const materials = recipe.materials.map((i) => ({
        variantId: i.variantId,
        quantity: Math.round(i.quantity * p.multiplier),
        kind: i.kind,
        cost: i.variant.cost,
      }));
      const cost = materials.reduce(
          (s, i) => s + lineTotal(i.cost, i.quantity),
          0,
        ),
        output = q(p.actualOutput),
        unitCost = Math.round((cost * 1000) / output);
      const product = await tx.product.create({
        data: {
          name: `${recipe.outputName} · ${recipe.color.code}`,
          sku: reference,
          description: recipe.notes,
          variants: {
            create: {
              packageSize: `${reference}`,
              unitId: recipe.unitId,
              cost: unitCost,
              retail: recipe.sellingPrice,
              wholesale: recipe.sellingPrice,
            },
          },
        },
        include: { variants: true },
      });
      for (const i of materials)
        await this.move(
          tx,
          i.variantId,
          -i.quantity,
          i.cost,
          "MIX_INPUT",
          reference,
        );
      const row = await tx.mixingBatch.create({
        data: {
          reference,
          recipeId: recipe.id,
          outputVariantId: product.variants[0].id,
          quantity: output,
          cost,
          operator: this.user!.name,
          notes: p.notes,
          formula: JSON.stringify(recipe),
          materials: { create: materials },
        },
      });
      await this.move(
        tx,
        row.outputVariantId,
        output,
        unitCost,
        "MIX_OUTPUT",
        reference,
      );
      await this.audit(tx, "COMPLETE_BATCH", reference, { cost, output });
      return row;
    });
  }
  private async changeSaleHistory(data: unknown, remove: boolean) {
    this.need("sale");
    assert(
      this.user?.role === "Admin",
      "Only an administrator can delete or restore sales",
    );
    const p = z.object({ id, number: text }).parse(data);
    return this.transaction(async (tx) => {
      const updated = await tx.sale.updateMany({
        where: {
          id: p.id,
          number: p.number,
          deletedAt: remove ? null : { not: null },
        },
        data: { deletedAt: remove ? new Date() : null },
      });
      assert(
        updated.count === 1,
        "This invoice has changed. Refresh Sales History.",
      );
      await this.audit(tx, remove ? "DELETE_SALE" : "RESTORE_SALE", p.number, {
        saleId: p.id,
      });
      return true;
    });
  }
  async returnInvoice(data: unknown) {
    this.need("returns");
    const p = z
      .object({
        type: z.enum(["SALE", "PURCHASE"]),
        invoiceId: id,
        expectedReturns: z.number().int().nonnegative().optional(),
        expectedRefund: z.number().int().nonnegative().optional(),
        reason: text,
        accountId: id,
        items: z
          .array(
            z.object({
              itemId: id,
              quantity,
              damaged: z.boolean().default(false),
            }),
          )
          .min(1),
      })
      .parse(data);
    assert(
      new Set(p.items.map((i) => i.itemId)).size === p.items.length,
      "Combine duplicate return lines",
    );
    return this.transaction(async (tx) => {
      const isSale = p.type === "SALE";
      const invoice: Row = isSale
        ? await tx.sale.findUniqueOrThrow({
            where: { id: p.invoiceId },
            include: salesInclude,
          })
        : await tx.purchase.findUniqueOrThrow({
            where: { id: p.invoiceId },
            include: purchasesInclude,
          });
      assert(
        isSale || invoice.status === "RECEIVED",
        "Only received purchases can be returned",
      );
      assert(
        p.expectedReturns === undefined ||
          p.expectedReturns === invoice.returns.length,
        "Invoice updated. Reopen the return to check the remaining quantities.",
      );
      const credits = isSale
        ? returnValues(
            invoice,
            new Map(p.items.map((i) => [i.itemId, q(i.quantity)])),
          )
        : null;
      const items: Row[] = [];
      let total = 0,
        cogs = 0;
      for (const line of p.items) {
        const original = invoice.items.find((i: Row) => i.id === line.itemId);
        assert(original, "Return item is not on the original invoice");
        const qty = q(line.quantity),
          returned = sum(original.returnItems, "quantity");
        assert(
          qty + returned <= original.quantity,
          "Return quantity exceeds the remaining original quantity",
        );
        const netLine = isSale
          ? 0
          : Math.round((original.landedCost * original.quantity) / 1000);
        const value = credits
          ? credits.get(original.id)!
          : qty + returned === original.quantity
            ? netLine - sum(original.returnItems, "total")
            : Math.round((netLine * qty) / original.quantity);
        let cost = lineTotal(isSale ? original.cost : original.landedCost, qty);
        if (!isSale) {
          const v = await tx.productVariant.findUniqueOrThrow({
            where: { id: original.variantId },
            include: { stock: true },
          });
          const stock = v.stock?.quantity || 0,
            remaining = stock - qty;
          assert(remaining >= 0, "Insufficient stock for purchase return");
          const remainingValue = stock * v.cost - qty * original.landedCost;
          const nextCost =
            remaining > 0 && remainingValue >= 0
              ? Math.round(remainingValue / remaining)
              : v.cost;
          cost = lineTotal(v.cost, stock) - lineTotal(nextCost, remaining);
        }
        total += value;
        cogs += cost;
        items.push({
          [isSale ? "saleItemId" : "purchaseItemId"]: original.id,
          quantity: qty,
          total: value,
          cost,
          damaged: line.damaged,
        });
      }
      const allFinal = invoice.items.every(
        (i: Row) =>
          sum(i.returnItems, "quantity") +
            p.items
              .filter((x) => x.itemId === i.id)
              .reduce((s, x) => s + q(x.quantity), 0) ===
          i.quantity,
      );
      if (allFinal && !isSale) {
        const difference =
          invoice.total - sum(invoice.returns, "total") - total;
        items[items.length - 1].total += difference;
        total += difference;
      }
      const net = invoice.total - sum(invoice.returns, "total"),
        netPaid =
          sum(invoice.payments, "amount") - sum(invoice.returns, "refund");
      const refund = Math.max(0, netPaid - (net - total));
      assert(
        p.expectedRefund === undefined || p.expectedRefund === refund,
        "Payment changed. Reopen the return to check the refund.",
      );
      const number = ref(isSale ? "SR" : "PR");
      const row = await tx.return.create({
        data: {
          number,
          type: p.type,
          saleId: isSale ? p.invoiceId : undefined,
          purchaseId: isSale ? undefined : p.invoiceId,
          total,
          cogs,
          refund,
          reason: p.reason,
          userId: this.user!.id,
          items: { create: items as any },
        },
      });
      for (const item of items) {
        const original = invoice.items.find(
          (i: Row) => i.id === (isSale ? item.saleItemId : item.purchaseItemId),
        );
        const variant = await tx.productVariant.findUniqueOrThrow({
          where: { id: original.variantId },
          include: { stock: true },
        });
        if (!isSale) {
          const remaining = (variant.stock?.quantity || 0) - item.quantity;
          const remainingValue =
            (variant.stock?.quantity || 0) * variant.cost -
            item.quantity * original.landedCost;
          if (remaining > 0 && remainingValue >= 0)
            await tx.productVariant.update({
              where: { id: variant.id },
              data: { cost: Math.round(remainingValue / remaining) },
            });
        }
        if (isSale && !item.damaged) {
          const oldQty = Math.max(0, variant.stock?.quantity || 0);
          await tx.productVariant.update({
            where: { id: variant.id },
            data: {
              cost: Math.round(
                (oldQty * variant.cost + item.quantity * original.cost) /
                  (oldQty + item.quantity),
              ),
            },
          });
        }
        await this.move(
          tx,
          original.variantId,
          isSale ? item.quantity : -item.quantity,
          isSale ? original.cost : original.landedCost,
          isSale ? "SALE_RETURN" : "PURCHASE_RETURN",
          number,
          p.reason,
        );
        if (isSale && item.damaged)
          await this.move(
            tx,
            original.variantId,
            -item.quantity,
            original.cost,
            "DAMAGE",
            number,
            p.reason,
          );
      }
      await this.cash(
        tx,
        p.accountId,
        isSale ? -refund : refund,
        isSale ? "CUSTOMER_REFUND" : "SUPPLIER_REFUND",
        number,
        p.reason,
      );
      await this.audit(tx, "RETURN", number, { total, refund });
      return row;
    });
  }
  reverse(data: unknown) {
    return reverseFinancialEntry(this, data);
  }
  async expense(data: unknown) {
    this.need("expense");
    const p = z
      .object({
        category: text,
        description: text,
        amount: amount,
        accountId: id,
      })
      .parse(data);
    assert(p.amount > 0, "Expense must be positive");
    return this.transaction(async (tx) => {
      const row = await tx.expense.create({
        data: { ...p, amount: m(p.amount), userId: this.user!.id },
      });
      await this.cash(
        tx,
        p.accountId,
        -m(p.amount),
        "EXPENSE",
        `EXP-${row.id}`,
        p.description,
      );
      await this.audit(tx, "EXPENSE", String(row.id), p);
      return row;
    });
  }
  async exchange(data: unknown) {
    this.need("returns");
    this.need("sale");
    const p = z.object({ return: z.unknown(), sale: z.unknown() }).parse(data);
    return this.transaction(async (tx) => {
      const child = this.withinTransaction(tx);
      const returned = await child.returnInvoice(p.return);
      assert(returned.type === "SALE", "Only sales may be exchanged");
      const sale = await child.sale(p.sale);
      await this.audit(tx, "EXCHANGE", sale.number, {
        returnNumber: returned.number,
      });
      return { return: returned, sale };
    });
  }
  async transfer(data: unknown) {
    this.need("accounts");
    const p = z
      .object({ fromId: id, toId: id, amount: amount, description: text })
      .parse(data);
    assert(
      p.fromId !== p.toId && p.amount > 0,
      "Choose distinct accounts and a positive amount",
    );
    return this.transaction(async (tx) => {
      const reference = ref("TRF");
      await this.cash(
        tx,
        p.fromId,
        -m(p.amount),
        "TRANSFER",
        reference,
        p.description,
      );
      await this.cash(
        tx,
        p.toId,
        m(p.amount),
        "TRANSFER",
        reference,
        p.description,
      );
      await this.audit(tx, "TRANSFER", reference, p);
      return true;
    });
  }
  async closing(data: unknown) {
    this.need("accounts");
    const p = z.object({ accountId: id, counted: amount }).parse(data);
    return this.transaction(async (tx) => {
      const account = await tx.cashAccount.findUniqueOrThrow({
        where: { id: p.accountId },
        include: { transactions: true },
      });
      const expected =
          account.openingBalance + sum(account.transactions, "amount"),
        counted = m(p.counted),
        date = new Date().toLocaleDateString("en-CA");
      const row = await tx.dailyClosing.create({
        data: {
          date,
          accountId: p.accountId,
          expected,
          counted,
          variance: counted - expected,
          userId: this.user!.id,
        },
      });
      await this.audit(tx, "CLOSING", String(row.id), row);
      return row;
    });
  }
  async saveBilling(data: unknown) {
    this.need("settings");
    const values = billingSchema.parse(data);
    return this.writeSettings(values);
  }
  async saveSettings(data: unknown) {
    this.need("settings");
    const p = z
      .object({
        shopName: text,
        currency: z.string().regex(/^[A-Z]{3}$/),
        address: note,
        phone: z.string().max(80),
        receiptFooter: note,
        logo: z
          .string()
          .max(3000000)
          .refine(
            (v) =>
              !v ||
              /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v),
          ),
        allowNegativeStock: z.boolean(),
        backupRetention: z.coerce.number().int().min(1).max(365),
      })
      .parse(data);
    return this.writeSettings(p);
  }
  private async writeSettings(values: Row) {
    return this.transaction(async (tx) => {
      for (const [key, value] of Object.entries(values))
        await tx.setting.upsert({
          where: { key },
          create: { key, value: String(value) },
          update: { value: String(value) },
        });
      await this.audit(tx, "SETTINGS", "SYSTEM");
      return true;
    });
  }
  private async cashierSnapshot() {
    const [settings, categories, variants, customers, accounts, prices] =
      await Promise.all([
        this.settings(),
        this.db.category.findMany({
          orderBy: { name: "asc" },
          select: { id: true, name: true, image: true },
        }),
        this.db.productVariant.findMany({
          where: { active: true, product: { active: true } },
          select: {
            id: true,
            active: true,
            packageSize: true,
            retail: true,
            wholesale: true,
            unit: { select: { symbol: true } },
            stock: { select: { quantity: true } },
            product: {
              select: {
                name: true,
                active: true,
                image: true,
                categoryId: true,
                brand: { select: { name: true } },
              },
            },
          },
        }),
        this.db.customer.findMany({
          select: { id: true, name: true, type: true, phone: true },
          orderBy: { name: "asc" },
        }),
        this.db.cashAccount.findMany({
          select: { id: true, name: true, type: true },
        }),
        this.db.customerPrice.findMany(),
      ]);
    const { shopName, currency, paperSize, printerName, printCopies } =
      settings;
    return {
      user: this.user,
      settings: {
        shopName,
        currency,
        paperSize,
        printerName,
        printCopies,
        autoPrint: settings.autoPrint,
      },
      categories: orderedCategories(categories),
      variants: variants.map((v) => ({ ...v, cost: 0 })),
      customers: customers.map((c) => ({
        ...c,
        phone: c.phone ? "…" + c.phone.slice(-4) + " · #" + c.id : "",
        balance: undefined,
        loanBalance: undefined,
        loans: [],
      })),
      accounts: accounts.map((a) => ({ ...a, balance: undefined })),
      prices,
      sales: [],
      purchases: [],
      suppliers: [],
      users: [],
      roles: [],
      movements: [],
      returns: [],
      audits: [],
      backups: [],
      expenses: [],
      adjustments: [],
      closings: [],
      reversals: [],
      brands: [],
      colors: [],
      units: [],
      recipes: [],
      batches: [],
      products: [],
    };
  }
  async snapshot() {
    assert(this.user, "Please sign in");
    if (this.user.role === "Cashier") return this.cashierSnapshot();
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const [
      newCustomers,
      settings,
      brands,
      categories,
      units,
      variants,
      customers,
      suppliers,
      sales,
      purchases,
      colors,
      recipes,
      batches,
      expenses,
      accounts,
      movements,
      adjustments,
      returns,
      users,
      roles,
      audits,
      backups,
      closings,
      prices,
      reversals,
    ] = await Promise.all([
      this.db.auditLog.count({
        where: {
          action: "CREATE",
          reference: { startsWith: "customer:" },
          createdAt: { gte: midnight },
        },
      }),
      this.settings(),
      this.db.brand.findMany(),
      this.db.category.findMany({
        orderBy: { name: "asc" },
        include: { _count: { select: { products: true } } },
      }),
      this.db.unit.findMany(),
      this.db.productVariant.findMany({ include: variantInclude }),
      this.db.customer.findMany({ include: { payments: true, loans: true } }),
      this.can("purchase")
        ? this.db.supplier.findMany({
            include: { payments: true, loans: true, brand: true },
          })
        : [],
      this.db.sale.findMany({ orderBy: { id: "desc" }, include: salesInclude }),
      this.can("purchase")
        ? this.db.purchase.findMany({
            orderBy: { id: "desc" },
            include: purchasesInclude,
          })
        : [],
      this.db.color.findMany(),
      this.can("mixing")
        ? this.db.mixingRecipe.findMany({
            include: { color: true, materials: true },
          })
        : [],
      this.can("mixing")
        ? this.db.mixingBatch.findMany({
            include: {
              outputVariant: { include: { stock: true } },
              recipe: { include: { color: true } },
            },
          })
        : [],
      this.can("expense")
        ? this.db.expense.findMany({ orderBy: { id: "desc" } })
        : [],
      this.db.cashAccount.findMany({
        include: this.can("accounts") ? { transactions: true } : undefined,
      }),
      this.can("inventory")
        ? this.db.stockMovement.findMany({
            orderBy: { id: "desc" },
            include: { variant: { include: { product: true } } },
          })
        : [],
      this.can("inventory")
        ? this.db.stockAdjustment.findMany({ orderBy: { id: "desc" } })
        : [],
      this.can("returns")
        ? this.db.return.findMany({
            orderBy: { id: "desc" },
            include: { items: true },
          })
        : [],
      this.can("users")
        ? this.db.user.findMany({
            select: {
              id: true,
              name: true,
              username: true,
              active: true,
              roleId: true,
              role: true,
            },
          })
        : [],
      this.can("users") ? this.db.role.findMany() : [],
      this.can("settings")
        ? this.db.auditLog.findMany({
            take: 250,
            orderBy: { id: "desc" },
            include: { user: { select: { name: true } } },
          })
        : [],
      this.can("backup")
        ? this.db.backupLog.findMany({ orderBy: { id: "desc" } })
        : [],
      this.can("accounts")
        ? this.db.dailyClosing.findMany({ orderBy: { id: "desc" } })
        : [],
      this.db.customerPrice.findMany(),
      this.db.financialReversal.findMany({
        where: this.can("accounts") ? {} : { kind: "customer" },
        orderBy: { id: "desc" },
        include: { user: { select: { name: true } } },
      }),
    ]);
    const owing = (invoice: Row) =>
      invoice.total -
      sum(invoice.returns, "total") -
      sum(invoice.payments, "amount") +
      sum(invoice.returns, "refund");
    const customerRows = customers.map((c) => ({
      ...c,
      loanBalance: sum(c.loans, "amount"),
      balance:
        sum(c.loans, "amount") +
        c.openingBalance -
        sum(
          c.payments.filter((p) => !p.saleId),
          "amount",
        ) +
        sales
          .filter((s) => s.customerId === c.id)
          .reduce((s, i) => s + owing(i), 0),
    }));
    const supplierRows = suppliers.map((c) => ({
      ...c,
      loanBalance: sum(c.loans, "amount"),
      balance:
        sum(c.loans, "amount") +
        c.openingBalance -
        sum(
          c.payments.filter((p) => !p.purchaseId),
          "amount",
        ) +
        purchases
          .filter((s) => s.supplierId === c.id && s.status === "RECEIVED")
          .reduce((s, i) => s + owing(i), 0),
    }));
    const productRows = await this.db.product.findMany({
      include: {
        brand: true,
        category: { select: { id: true, name: true, description: true } },
      },
    });
    if (!this.can("profit")) {
      for (const v of variants) {
        v.cost = 0;
        v.outputBatch = null;
      }
      for (const s of sales) {
        s.cogs = 0;
        for (const i of s.items) {
          i.cost = 0;
          for (const r of i.returnItems) r.cost = 0;
        }
        for (const r of s.returns) r.cogs = 0;
      }
      for (const a of accounts) a.openingBalance = 0;
    }
    return {
      newCustomers,
      settings,
      brands,
      categories: orderedCategories(categories),
      units,
      products: productRows,
      variants,
      customers: customerRows,
      suppliers: supplierRows,
      sales: sales.map((s) => ({ ...s, outstanding: owing(s) })),
      purchases: purchases.map((s) => ({ ...s, outstanding: owing(s) })),
      colors,
      recipes,
      batches,
      expenses,
      accounts: accounts.map((a: any) => ({
        ...a,
        balance: a.openingBalance + sum(a.transactions || [], "amount"),
      })),
      movements,
      adjustments,
      returns,
      users,
      roles,
      audits,
      backups,
      closings,
      prices,
      reversals,
      user: this.user,
    };
  }
  async execute(action: string, payload: unknown) {
    switch (action) {
      case "status":
        return this.status();
      case "setup":
        return this.setup(payload);
      case "login":
        return this.login(payload);
      case "logout":
        return this.logout();
      case "snapshot":
        return this.snapshot();
      case "saveMaster":
        return this.saveMaster(payload);
      case "sale":
        return this.sale(payload);
      case "purchase":
        return this.purchase(payload);
      case "receive":
        return this.receive(payload);
      case "loan":
        return this.loan(payload);
      case "payment":
        return this.payment(payload);
      case "adjustment":
        return this.adjustment(payload);
      case "recipe":
        return this.recipe(payload);
      case "batch":
        return this.batch(payload);
      case "deleteSale":
      case "restoreSale":
        return this.changeSaleHistory(payload, action === "deleteSale");
      case "return":
        return this.returnInvoice(payload);
      case "exchange":
        return this.exchange(payload);
      case "expense":
        return this.expense(payload);
      case "reverse":
        return this.reverse(payload);
      case "transfer":
        return this.transfer(payload);
      case "closing":
        return this.closing(payload);
      case "settings":
        return this.saveSettings(payload);
      default:
        throw new Error("Unknown operation");
    }
  }
}
