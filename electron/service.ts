import { normal, sameShade, productName } from "./shades";
import { orderedCategories } from "./store-categories";
import { pricedByPiece, pricedByKg, soldByKg, compatiblePackUnits, convertedQuantity, fixedSizes } from "./category-sizes";
import {
  returnValues,
  catalogPrice,
  isWholesalePrice,
  gramsForAmount,
  kgLabel,
  invoiceLineValues,
  prorate,
  stockValue,
  issueCost,
  lineAmount,
} from "./return-values";
import { PrismaClient, Prisma } from "../generated/prisma";
import { randomBytes } from "node:crypto";
import {
  newPassword as password,
  hashPassword,
  isLegacy,
  checkCredential,
} from "./auth";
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
import { dashboardActivity, groupDue, invoiceDue, partyTotals } from "./workspace";
import { invoiceIndex, salesPage } from "./invoice-index";
const shadeFields = {
  colour: z.string().trim().max(80).default(""),
  shadeCode: z.string().trim().max(40).default(""),
  swatch: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .or(z.literal(""))
    .default(""),
};
type Tx = Prisma.TransactionClient;
export type Row = Record<string, any>;
export const billingSchema = z.object({
  printerName: z.string().max(512).default(""),
  salesPrinterFallback: z.enum(["default", "dialog"]).default("dialog"),
  paperSize: z.enum(["A4", "A5", "58", "80"]).default("A4"),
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
    .array(z.object({
      variantId: id,
      quantity,
      unitPriceCents: z.number().int().positive().max(2147483647).optional(),
      kgAmountCents: z.number().int().positive().max(2147483647).optional(),
    }))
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
    const settings = Object.fromEntries(
      (await this.db.setting.findMany()).map((r) => [r.key, r.value]),
    );
    // Older stores saved an empty printer name when choosing the Windows dialog.
    settings.salesPrinterFallback ??= settings.printerName === "" ? "dialog" : "default";
    return settings;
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
    assert((await this.db.user.count()) === 0, "Setup is already complete");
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
    const passwordHash = await hashPassword(p.password);
    await this.transaction(async (tx) => {
      assert((await tx.user.count()) === 0, "Setup is already complete");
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
          passwordHash,
          roleId: role.id,
        },
      });
      for (const [key, value] of Object.entries({
        shopName: p.shopName,
        currency: p.currency,
        address: "Bin IQBAL Plaza Near Faisal Bank Shewa Adda Swabi",
        paperSize: "A4",
        phone: "03146954300 / 03285819705",
        logo: "",
        receiptFooter: "Thank you for your business.",
        allowNegativeStock: "false",
        backupRetention: "30",
        backupDirectory: "",
      }))
        await tx.setting.create({ data: { key, value } });
      for (const [name, symbol, dimension] of [
        ["Liter", "L", "volume"],
        ["Balti", "balti", "volume"],
        ["Piece", "pc", "count"],
        ["Kilogram", "kg", "mass"],
        ["Feet", "ft", "length"],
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
  private privacy?: { token: string; expires: number; userId: number };
  lockPrivacy() {
    this.privacy = undefined;
  }
  requirePrivacy(token: unknown) {
    assert(
      this.user?.role === "Admin" &&
        this.privacy &&
        this.privacy.userId === this.user.id &&
        this.privacy.token === token &&
        Date.now() < this.privacy.expires,
      "Unlock Privacy Account with your admin password.",
    );
  }
  async confirmAdmin(value: unknown) {
    this.need("users");
    assert(
      this.user?.role === "Admin",
      "Only administrators can confirm this action.",
    );
    const secret = z
      .string()
      .min(1, "Enter your current admin password.")
      .max(128)
      .parse(value);
    const user = await this.db.user.findUnique({
      where: { id: this.user.id },
      include: { role: true },
    });
    assert(user?.active && user.role.name === "Admin", "Please sign in again.");
    await checkCredential(
      this.db,
      "admin:" + user.id,
      secret,
      user,
      "Incorrect admin password.",
    );
    return user.id;
  }
  async changePassword(data: unknown) {
    const p = z
      .object({ currentPassword: z.string().max(128), newPassword: password })
      .parse(data);
    const userId = await this.confirmAdmin(p.currentPassword);
    assert(p.newPassword !== p.currentPassword, "Choose a different password.");
    const passwordHash = await hashPassword(p.newPassword);
    await this.transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await this.audit(tx, "PASSWORD_CHANGED", String(userId));
    });
    this.endSession();
    return true;
  }
  endSession() {
    this.user = null;
    this.lockPrivacy();
  }
  async unlockPrivacy(data: unknown) {
    this.need("profit");
    assert(
      this.user?.role === "Admin",
      "Only administrators can unlock Privacy Account.",
    );
    this.lockPrivacy();
    const userId = await this.confirmAdmin(
      z.object({ password: z.string() }).parse(data).password,
    );
    const token = randomBytes(32).toString("hex");
    const expires = Date.now() + 120000;
    this.privacy = { token, expires, userId };
    return { token, expires };
  }
  async login(data: unknown, cashierOnly = false) {
    this.lockPrivacy();
    const p = z
      .object({ username: text, password: z.string().max(128) })
      .parse(data);
    const key = p.username.toLowerCase();
    const user = await this.db.user.findUnique({
      where: { username: key },
      include: { role: { include: { permissions: true } } },
    });
    await checkCredential(
      this.db,
      "login:" + (user?.id ?? "unknown"),
      p.password,
      user,
      "Invalid username or password",
    );
    assert(user?.active, "Invalid username or password");
    assert(
      !cashierOnly || user.role.name === "Cashier",
      "Sign in with a cashier account in this window.",
    );
    if (isLegacy(user.passwordHash)) {
      await this.db.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(p.password) },
      });
    }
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
    try {
      await this.audit(this.db, "LOGIN", String(user.id));
    } catch (e) {
      this.endSession();
      throw e;
    }
    return this.user;
  }
  async logout() {
    const previous = this.user;
    this.endSession();
    if (previous)
      await this.db.auditLog.create({
        data: {
          userId: previous.id,
          action: "LOGOUT",
          reference: String(previous.id),
          detail: "{}",
        },
      });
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
    exactCost?: number,
  ) {
    assert(
      Number.isSafeInteger(delta) && delta !== 0,
      "Quantity must be nonzero",
    );
    const variant = await tx.productVariant.findUniqueOrThrow({
      where: { id: variantId },
      include: { stock: true },
    });
    if (delta % 1000 !== 0) {
      const { unit, product } = await tx.productVariant.findUniqueOrThrow({
        where: { id: variantId },
        select: {
          unit: { select: { symbol: true } },
          product: { select: { name: true, category: { select: { name: true } } } },
        },
      });
      assert(!pricedByPiece(product.category?.name, variant.packageSize, unit.symbol),
        "Enter whole pieces for " + product.name + ".");
    }
    const balance = variant.stock;
    const next = (balance?.quantity || 0) + delta;
    const allow =
      (await tx.setting.findUnique({ where: { key: "allowNegativeStock" } }))
        ?.value === "true";
    assert(
      next >= 0 || (allow && this.can("inventory")),
      "Insufficient stock. The transaction was not saved.",
    );
    const totalCost =
      exactCost ??
      (delta < 0 ? issueCost(variant, -delta) : lineTotal(cost, delta));
    // Store the difference from rounded unit cost, so all issues combined
    // consume exactly the amount originally received.
    let remainder = 0;
    if (next > 0) {
      const value =
        (balance?.quantity ?? 0) < 0
          ? prorate(totalCost, next, delta)
          : stockValue(variant) + Math.sign(delta) * totalCost;
      const unit =
        delta < 0 && type !== "PURCHASE_RETURN"
          ? variant.cost
          : prorate(value, 1000, next);
      if (unit !== variant.cost)
        await tx.productVariant.update({
          where: { id: variantId },
          data: { cost: unit },
        });
      remainder = value - lineAmount(unit, next);
    }
    await tx.stockBalance.upsert({
      where: { variantId },
      create: { variantId, quantity: next, remainder },
      update: { quantity: next, remainder },
    });
    await tx.stockMovement.create({
      data: {
        variantId,
        quantity: delta,
        totalCost,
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
  private async createPurchaseProduct(
    values: Row,
  ): Promise<{ id: number; lines: Row[] }> {
    this.need("purchase");
    const entry = z
      .object({
        categoryId: id,
        name: text,
        brandName: z.string().trim().max(250).default(""),
        ...shadeFields,
      })
      .parse(values);
    const packs = z
      .array(
        z.object({
          packageSize: text,
          unitId: id,
          capacity: quantity,
          quantity,
          cost: amount,
          retail: amount,
          wholesale: amount.optional(),
        }),
      )
      .min(1)
      .max(12)
      .parse(values.packs ?? [values]);
    assert(
      new Set(packs.map((p) => normal(p.packageSize))).size === packs.length,
      "Enter each size only once.",
    );
    return this.transaction(async (tx) => {
      const store = this.withinTransaction(tx);
      const matches = (
        await tx.product.findMany({
          where: { categoryId: entry.categoryId },
          include: { brand: true, variants: true },
        })
      ).filter(
        (p) =>
          normal(p.name) === normal(entry.name) &&
          normal(p.brand?.name) === normal(entry.brandName) &&
          sameShade(p, entry),
      );
      assert(
        matches.length <= 1,
        "Multiple matches. Select the existing pack in the purchase.",
      );
      const prior = matches[0];
      if (prior) {
        assert(prior.active, "Activate this product in Products first.");
        assert(
          normal(prior.colour) === normal(entry.colour) &&
            normal(prior.shadeCode) === normal(entry.shadeCode),
          "This shade is already listed as " +
            productName(prior) +
            ". Use the same details or edit it in Products.",
        );
      }
      const productId =
        prior?.id ??
        (await store.saveMaster({ entity: "product", values: entry })).id;
      const lines: Row[] = [];
      for (const pack of packs) {
        if (q(pack.quantity) % 1000) {
          const unit = await tx.unit.findUniqueOrThrow({where:{id:pack.unitId}});
          assert(unit.symbol !== "pc", "Enter whole pieces for " + entry.name + ".");
        }
        const existing = prior?.variants.find(
          (v) => normal(v.packageSize) === normal(pack.packageSize),
        );
        if (existing) {
          assert(
            existing.active &&
              existing.capacity === q(pack.capacity) &&
              existing.unitId === pack.unitId &&
              existing.retail === m(pack.retail) &&
              (pack.wholesale === undefined ||
                existing.wholesale === m(pack.wholesale)),
            pack.packageSize +
              " already exists with different settings. Choose the existing pack or edit it in Products.",
          );
        }
        const variantId =
          existing?.id ??
          (
            await store.saveMaster({
              entity: "variant",
              values: {
                ...pack,
                productId,
                wholesale: pack.wholesale ?? 0,
              },
            })
          ).id;
        lines.push({ variantId, quantity: pack.quantity, price: pack.cost });
      }
      return { id: lines[0].variantId, lines };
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
            dimension: z.enum(["volume", "mass", "count", "length"]),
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
          })
          .parse(values);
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
            ...shadeFields,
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
        await this.confirmAdmin(values.adminPassword);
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
        if (parsed.password)
          parsed.passwordHash = await hashPassword(parsed.password);
        delete parsed.password;
        assert(recordId || parsed.passwordHash, "A password is required");
        break;
      default:
        throw new Error("Unknown entity");
    }
    return this.transaction(async (tx) => {
      if (entity === "category" || entity === "brand") {
        const rows = entity === "category"
          ? await tx.category.findMany({ select: { id: true, name: true } })
          : await tx.brand.findMany({ select: { id: true, name: true } });
        assert(!rows.some(r => r.id !== recordId && normal(r.name) === normal(parsed.name)),
          "This " + entity + " already exists. Use the existing record.");
      }
      if (entity === "customer" && !this.can("catalog")) {
        const old = recordId
          ? await tx.customer.findUniqueOrThrow({ where: { id: recordId } })
          : null;
        assert(
          parsed.openingBalance === (old?.openingBalance || 0),
          "A manager must change opening balances",
        );
      }
      if (
        (entity === "product" || entity === "supplier") &&
        parsed.brandName !== undefined
      ) {
        const name =
          (await tx.brand.findMany()).find(
            (b) => normal(b.name) === normal(parsed.brandName),
          )?.name ?? parsed.brandName;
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
      if (entity === "product") {
        const similar = await tx.product.findMany({
          where: {
            categoryId: parsed.categoryId ?? null,
            brandId: parsed.brandId ?? null,
          },
        });
        assert(
          !similar.some(
            (p) =>
              p.id !== recordId &&
              normal(p.name) === normal(parsed.name) &&
              sameShade(p, parsed),
          ),
          "This product and shade already exist. Add a pack to the existing product.",
        );
      }
      if (entity === "variant") {
        const siblings = await tx.productVariant.findMany({
          where: { productId: parsed.productId },
        });
        assert(
          !siblings.some(
            (v) =>
              v.id !== recordId &&
              normal(v.packageSize) === normal(parsed.packageSize),
          ),
          "This pack already exists for the product. Select it or edit its details.",
        );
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
      if (entity === "user") {
        const cashier = await tx.role.findUniqueOrThrow({
          where: { name: "Cashier" },
        });
        assert(
          parsed.roleId === cashier.id &&
            (!recordId ||
              (await tx.user.findUniqueOrThrow({ where: { id: recordId } }))
                .roleId === cashier.id),
          "Only cashier accounts can be managed here.",
        );
        if (recordId && parsed.passwordHash)
          await tx.authLimit.deleteMany({
            where: { scope: "login:" + recordId },
          });
      }
      let openingStock = 0;
      if (entity === "variant") {
        const product = await tx.product.findUniqueOrThrow({
          where: { id: parsed.productId },
          select: { category: { select: { name: true } } },
        });
        const sizes = fixedSizes(product.category?.name);
        if (sizes.length) {
          const size = sizes.find(
            (label) => label.toLowerCase() === parsed.packageSize.toLowerCase(),
          );
          if (size && pricedByPiece(product.category?.name, size)) {
            const unit = await tx.unit.findUniqueOrThrow({where:{id:parsed.unitId}});
            assert(unit.symbol === "pc" && parsed.capacity === 1000, product.category?.name + " is sold by the piece.");
          }
          if (size === "1 kg" && pricedByKg(product.category?.name)) {
            const unit = await tx.unit.findUniqueOrThrow({where:{id:parsed.unitId}});
            assert(unit.symbol === "kg" && parsed.capacity === 1000, "This category must be priced per kilogram.");
          }
          if (size === "1 ft" && normal(product.category?.name) === "patta regmal") {
            const unit = await tx.unit.findUniqueOrThrow({where:{id:parsed.unitId}});
            assert(unit.symbol === "ft" && parsed.capacity === 1000, "Patta Regmal must be priced per foot.");
          }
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
        if (recordId) {
          const before = await tx.productVariant.findUniqueOrThrow({
            where: { id: recordId },
            include: { stock: true },
          });
          assert(before.productId === parsed.productId,
            "A pack cannot be moved to another product. Add a new pack instead.");
          assert(!parsed.openingStock, "Use Stock Adjustments to change existing stock.");
          if (before.stock?.quantity) {
            assert(before.cost === parsed.cost,
              "Stock cost is calculated from purchases. Reopen this pack to see its current cost.");
            assert(before.unitId === parsed.unitId && before.capacity === parsed.capacity,
              "A stocked pack cannot change units or capacity. Add a new pack instead.");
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
  // A quotation only reads the catalogue. It never calls postSale or allocates an invoice number.
  async estimate(data: unknown) {
    this.need("sale");
    const p = saleLinesSchema.extend({
      mode: z.literal("Retail").default("Retail"),
      name: z.string().trim().max(120).default(""),
      discount: amount.default(0),
      prices: z.array(z.number().int().nonnegative()).max(200),
    }).strict().parse(data);
    if (p.discount) this.need("discount");
    return this.transaction(async tx => {
      const { customer, items } = await this.saleLines(tx, p, "estimate");
      assert(items.length === p.prices.length && items.every((item,i)=>item.price===p.prices[i]),
        "Prices changed. Close the estimate and review the new rates.");
      const subtotal = sum(items, "total");
      const discount = m(p.discount);
      assert(discount <= subtotal, "Discount exceeds the estimate total.");
      return {
        customer: customer?.name || p.name || "Walk-in customer",
        items: items.map(({description,quantity,price,total})=>({description,quantity,price,total})),
        subtotal, discount, total: subtotal - discount,
      };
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
  private async saleLines(tx: Tx, p: z.infer<typeof saleLinesSchema>, purpose: "sale" | "estimate" = "sale") {
    if (p.mode === "Wholesale") this.need("discount");
    else assert(
      p.items.every((line) => line.unitPriceCents === undefined),
      "Custom prices are only available for shop sales.",
    );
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
      const quoting = purpose === "estimate";
      const savedPrice = customer?.prices.find((x) => x.variantId === v.id)?.price;
      const price = line.unitPriceCents ?? catalogPrice(v, quoting ? "Estimate" : p.mode, savedPrice);
      assert(
        price !== null && (p.mode !== "Wholesale" || isWholesalePrice(price, v.retail)),
        `Enter a wholesale price below the normal price for ${v.product.name} · ${v.packageSize}.`,
      );
      const units = q(line.quantity);
      const perKg = soldByKg(v.product.category?.name, v.packageSize, v.unit.symbol);
      if (line.kgAmountCents !== undefined) {
        assert(perKg, "Amount entry is only available for products sold by kilogram.");
        assert(gramsForAmount(line.kgAmountCents, price) === units,
          "The rate or weight changed. Review the kilogram amount before continuing.");
      }
      const total = line.kgAmountCents ?? lineTotal(price, units);
      if (perKg) assert(price > 0 && total > 0, "Enter a positive rate and amount for this weight.");
      if (pricedByPiece(v.product.category?.name, v.packageSize, v.unit.symbol))
        assert(units % 1000 === 0, "Enter whole pieces for " + v.product.name + ".");
      items.push({
        variantId: v.id,
        description: [productName(v.product), quoting && v.product.brand?.name,
          perKg ? kgLabel(units, price, line.kgAmountCents) : v.packageSize].filter(Boolean).join(" · "),
        quantity: units,
        price,
        ...(quoting ? {} : {cost:v.cost, totalCost:issueCost(v,units)}),
        total,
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
    customer: { id: number } | null,
    items: Row[],
  ) {
    const subtotal = sum(items, "total"),
      discount = m(p.discount),
      total = subtotal - discount,
      paid = m(p.payment.amount),
      cogs = sum(items, "totalCost");
    assert(
      total >= 0 && paid <= total,
      "Discount or payment exceeds the sale total",
    );
    assert(
      customer || paid === total,
      "Select a customer for a credit or partial sale",
    );
    // Keep legacy invoice references intact. Include hidden and returned sales.
    const [sequence] = await tx.$queryRaw<{last:bigint}[]>`
      SELECT COALESCE(MAX(CAST(number AS INTEGER)), 0) AS last FROM sales
      WHERE number <> '' AND number NOT GLOB '*[^0-9]*'
    `;
    const sale = await tx.sale.create({
      data: {
        number: (BigInt(sequence.last) + 1n).toString().padStart(2, "0"),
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
        "",
        i.totalCost,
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
        terms: z.enum(["Cash", "Udhaar"]).optional(),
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
          include: { product: { include: { category: { select: { name: true } } } }, unit: { select: { symbol: true } } },
        });
        assert(v.active && v.product.active, "A selected product is inactive");
        if (pricedByPiece(v.product.category?.name, v.packageSize, v.unit.symbol))
          assert(q(line.quantity) % 1000 === 0, "Enter whole pieces for " + v.product.name + ".");
        items.push({
          variantId: v.id,
          description: `${productName(v.product)} · ${v.packageSize}`,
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
      if (p.terms) {
        assert(p.status === "RECEIVED", "Choose payment when receiving the purchase.");
        assert(p.terms === "Cash" ? paid === total : paid < total,
          "Cash requires full payment. Udhaar requires a remaining supplier balance.");
      }
      const shares = invoiceLineValues(
        items.map((i, id) => ({ id, total: i.total, quantity: i.quantity })),
        total,
        subtotal,
      );
      items.forEach((i, index) => {
        i.landedCost = Math.round((shares.get(index)! * 1000) / i.quantity);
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
        include: { items: true },
      });
      if (p.status === "RECEIVED") await this.receiveItems(tx, row);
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
  async receiveItems(tx: Tx, purchase: Row) {
    const shares = invoiceLineValues(
      purchase.items,
      purchase.total,
      purchase.subtotal,
    );
    for (const i of purchase.items)
      await this.move(
        tx,
        i.variantId,
        i.quantity,
        i.landedCost,
        "PURCHASE",
        purchase.number,
        "",
        shares.get(i.id)!,
      );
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
      await this.receiveItems(tx, row);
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
        quantity: z.coerce.number().finite().refine(
          value => quantity.safeParse(Math.abs(value)).success,
          "Enter a nonzero quantity with up to three decimal places",
        ),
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
        include: { unit: true, stock: true },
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
            compatiblePackUnits(target.unit, v.unit),
          "Convert packaging of the same product and measurement dimension",
        );
        assert(
          convertedQuantity(-delta, v.capacity, target.capacity) === q(p.targetQuantity),
          "Input and output capacities must match",
        );
        const out = q(p.targetQuantity);
        const transferredCost = issueCost(v, -delta);
        await this.move(
          tx,
          target.id,
          out,
          Math.round((transferredCost * 1000) / out),
          "CONVERSION",
          reference,
          p.reason,
          transferredCost,
        );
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
          materials: {
            include: { variant: { include: { product: true, stock: true } } },
          },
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
          (s, i, index) =>
            s + issueCost(recipe.materials[index].variant, i.quantity),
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
        "",
        cost,
      );
      await this.audit(tx, "COMPLETE_BATCH", reference, { cost, output });
      return row;
    });
  }
  private async deleteStock(data: unknown) {
    this.need("inventory");
    assert(this.user?.role === "Admin", "Only an administrator can delete stock.");
    const {variantId, expectedQuantity} = z.object({
      variantId: id, expectedQuantity: z.number().int().nonnegative(),
    }).parse(data);
    return this.transaction(async tx => {
      const pack = await tx.productVariant.findUniqueOrThrow({
        where: {id: variantId}, include: {stock:true, product:true},
      });
      assert(pack.stock && pack.stock.quantity === expectedQuantity,
        "Stock changed. Refresh Inventory and check the quantity before deleting.");
      const reference = ref("ADJ");
      if (expectedQuantity > 0) {
        const reason = "Stock deleted from Inventory";
        await tx.stockAdjustment.create({data:{reference,reason,userId:this.user!.id}});
        await this.move(tx, variantId, -expectedQuantity, pack.cost, "ADJUSTMENT", reference, reason);
      }
      await tx.stockBalance.delete({where:{variantId}});
      await this.audit(tx, "DELETE_STOCK", reference, {
        variantId, quantity:expectedQuantity, product:pack.product.name, pack:pack.packageSize,
      });
      return true;
    });
  }
  private async deleteCatalogItem(data: unknown) {
    this.need("catalog");
    assert(this.user?.role === "Admin", "Only an administrator can delete catalog items.");
    const { entity, id: itemId, name } = z.object({
      entity: z.enum(["category", "product"]), id, name: text,
    }).parse(data);
    return this.transaction(async (tx) => {
      const where = { id: itemId, name };
      if (entity === "category") {
        const category = await tx.category.findFirst({
          where, select: { _count: { select: { products: true } } },
        });
        assert(category, "Category changed. Refresh Categories.");
        assert(!category._count.products, "Move all products to another category before deleting this one.");
        await tx.category.delete({ where: { id: itemId } });
      } else {
        const product = await tx.product.findFirst({
          where, select: { variants: { select: {
            stock: true, _count: true, outputBatch: { select: { id: true } },
          } } },
        });
        assert(product, "Product changed. Refresh Products.");
        for (const pack of product.variants) {
          assert(!pack.stock?.quantity && !pack.stock?.remainder, "This product still has stock. Check Inventory before deleting it.");
          const { barcodes, ...links } = pack._count;
          assert(!pack.outputBatch && !Object.values(links).some(Boolean),
            "This product has linked records. To archive it, choose Edit and uncheck Active product.");
        }
        const productId = itemId;
        await tx.stockBalance.deleteMany({ where: { variant: { productId } } });
        await tx.barcode.deleteMany({ where: { variant: { productId } } });
        await tx.productVariant.deleteMany({ where: { productId } });
        await tx.product.delete({ where: { id: itemId } });
      }
      await this.audit(tx, entity === "category" ? "DELETE_CATEGORY" : "DELETE_PRODUCT", name, { id: itemId });
      return true;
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
      const credits = returnValues(
        invoice,
        new Map(p.items.map((i) => [i.itemId, q(i.quantity)])),
      );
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
        const value = credits.get(original.id)!;
        let cost: number;
        if (isSale) {
          const originalCost =
            original.totalCost ?? lineTotal(original.cost, original.quantity);
          cost = Math.max(
            0,
            prorate(originalCost, returned + qty, original.quantity) -
              sum(original.returnItems, "cost"),
          );
        } else {
          const v = await tx.productVariant.findUniqueOrThrow({
            where: { id: original.variantId },
            include: { stock: true },
          });
          const stock = v.stock?.quantity || 0;
          assert(stock >= qty, "Insufficient stock for purchase return");
          const carryingValue = stockValue(v);
          cost =
            stock === qty
              ? carryingValue
              : value > carryingValue
                ? issueCost(v, qty)
                : value;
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
        await this.move(
          tx,
          original.variantId,
          isSale ? item.quantity : -item.quantity,
          isSale ? original.cost : original.landedCost,
          isSale ? "SALE_RETURN" : "PURCHASE_RETURN",
          number,
          p.reason,
          item.cost,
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
            item.cost,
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
                colour: true,
                shadeCode: true,
                swatch: true,
                active: true,
                image: true,
                categoryId: true,
                category: { select: { name: true } },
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
        salesPrinterFallback: settings.salesPrinterFallback,
        printCopies,
        autoPrint: settings.autoPrint,
      },
      categories: orderedCategories(categories),
      variants: variants.map((v) => ({
        ...v,
        cost: 0,
        stock: v.stock && { ...v.stock, remainder: 0 },
      })),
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
  async snapshot(compact = false) {
    // Keep invoices, payments and stock on the same database revision across windows.
    return this.transaction(tx => this.withinTransaction(tx).readSnapshot(compact));
  }
  private async readSnapshot(compact: boolean) {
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
      this.db.customer.findMany({ include: { payments: compact ? {where:{saleId:null}} : true, loans: true } }),
      this.can("purchase")
        ? this.db.supplier.findMany({
            include: { payments: compact ? {where:{purchaseId:null}} : true, loans: true, brand: true },
          })
        : [],
      this.db.sale.findMany({ orderBy: { id: "desc" }, include: salesInclude,
        ...(compact ? { where: {deletedAt:null}, take:5 } : {}) }),
      !compact && this.can("purchase")
        ? this.db.purchase.findMany({
            orderBy: { id: "desc" },
            include: purchasesInclude,
          })
        : [],
      this.db.color.findMany(),
      !compact && this.can("mixing")
        ? this.db.mixingRecipe.findMany({
            include: { color: true, materials: true },
          })
        : [],
      !compact && this.can("mixing")
        ? this.db.mixingBatch.findMany({
            include: {
              outputVariant: { include: { stock: true } },
              recipe: { include: { color: true } },
            },
          })
        : [],
      !compact && this.can("expense")
        ? this.db.expense.findMany({ orderBy: { id: "desc" } })
        : [],
      this.db.cashAccount.findMany({
        include: !compact && this.can("accounts") ? { transactions: true } : undefined,
      }),
      !compact && this.can("inventory")
        ? this.db.stockMovement.findMany({
            orderBy: { id: "desc" },
            include: { variant: { include: { product: true } } },
          })
        : [],
      !compact && this.can("inventory")
        ? this.db.stockAdjustment.findMany({ orderBy: { id: "desc" } })
        : [],
      !compact && this.can("returns")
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
      !compact && this.can("accounts")
        ? this.db.dailyClosing.findMany({ orderBy: { id: "desc" } })
        : [],
      this.db.customerPrice.findMany(),
      compact ? [] : this.db.financialReversal.findMany({
        where: this.can("accounts") ? {} : { kind: "customer" },
        orderBy: { id: "desc" },
        include: { user: { select: { name: true } } },
      }),
    ]);
    const saleRows = sales.map(s => Object.assign(s, {outstanding:invoiceDue(s)}));
    const purchaseRows = purchases.map(s => Object.assign(s, {outstanding:invoiceDue(s)}));
    const customerDue = compact ? await partyTotals(this.db,true) : groupDue(saleRows,true);
    const supplierDue = compact && this.can("purchase") ? await partyTotals(this.db,false) : groupDue(purchaseRows,false);
    const customerRows = customers.map((c) => ({
      ...c,
      loanBalance: sum(c.loans, "amount"),
      balance: sum(c.loans,"amount") + c.openingBalance + (customerDue.get(c.id) ?? 0)
        - (compact ? 0 : sum(c.payments.filter(p => !p.saleId),"amount")),
    }));
    const supplierRows = suppliers.map((c) => ({
      ...c,
      loanBalance: sum(c.loans, "amount"),
      balance: sum(c.loans,"amount") + c.openingBalance + (supplierDue.get(c.id) ?? 0)
        - (compact ? 0 : sum(c.payments.filter(p => !p.purchaseId),"amount")),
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
        if (v.stock) v.stock.remainder = 0;
        v.outputBatch = null;
      }
      for (const s of sales) {
        s.cogs = 0;
        for (const i of s.items) {
          i.cost = 0;
          i.totalCost = 0;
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
      sales: saleRows,
      purchases: purchaseRows,
      ...(compact ? {
        activity: await dashboardActivity(this.db, midnight, action => this.can(action)),
        movedVariants: this.can("inventory") ? (await this.db.stockMovement.groupBy({by:["variantId"]})).map(m=>m.variantId) : [],
      } : {}),
      colors,
      recipes,
      batches,
      expenses,
      accounts: accounts.map((a: any) => ({
        ...a,
        balance: compact ? undefined : a.openingBalance + sum(a.transactions || [], "amount"),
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
  async history(input: unknown) {
    const p = z.object({
      kind:z.enum(["sale","salesPage","purchase","customer","supplier","adjustments","ledger"]),
      page:z.number().int().nonnegative().default(0),
      id:id.optional(),
    }).parse(input);
    // Cashier access is intentionally limited to the POS catalog.
    assert(this.user && this.user.role !== "Cashier", "You do not have permission for this operation");
    if (p.kind === "ledger" || p.kind === "adjustments") {
      this.need("inventory");
      return this.transaction(async tx => {
        const adjustments = p.kind === "adjustments" ? await tx.stockAdjustment.findMany({orderBy:{id:"desc"}}) : [];
        const movements = await tx.stockMovement.findMany({
          where:p.kind === "ledger" ? {variantId:id.parse(p.id)} : {reference:{in:adjustments.map(a=>a.reference)}},
          orderBy:{id:"desc"},
          select:{id:true,variantId:true,quantity:true,reference:true,type:true,reason:true,userId:true,createdAt:true,
            variant:{select:{packageSize:true,product:{select:{name:true,shadeCode:true,colour:true}}}}},
        });
        return {adjustments,movements};
      });
    }
    const customer = p.kind === "sale" || p.kind === "customer" || p.kind === "salesPage";
    this.need(customer ? "sale" : "purchase");
    this.need("profit");
    if (p.kind === "salesPage") return this.transaction(tx=>salesPage(tx,p.page));
    const partyId = p.kind === "customer" || p.kind === "supplier" ? id.parse(p.id) : undefined;
    return this.transaction(async tx => {
      if (!partyId && !p.id) {
        const index = await invoiceIndex(tx,customer);
        return customer ? {sales:index} : {purchases:index};
      }
      const billId = partyId ? undefined : p.id;
      const bills = customer
        ? await tx.sale.findMany({where:{id:billId,customerId:partyId},orderBy:{id:"desc"},include:salesInclude})
        : await tx.purchase.findMany({where:{id:billId,supplierId:partyId},orderBy:{id:"desc"},include:purchasesInclude});
      const invoices = bills.map(b=>({...b,outstanding:invoiceDue(b)}));
      if (billId) {
        assert(invoices.length === 1,"Invoice no longer available");
        return {selectedInvoice:invoices[0]};
      }
      const party = !partyId ? undefined : customer
        ? await tx.customer.findUniqueOrThrow({where:{id:partyId},include:{payments:true,loans:true}})
        : await tx.supplier.findUniqueOrThrow({where:{id:partyId},include:{payments:true,loans:true}});
      return {
        ...(customer ? {sales:invoices} : {purchases:invoices}),
        ...(party ? {party,returns:invoices.flatMap(i=>i.returns).sort((a,b)=>b.id-a.id)} : {}),
      };
    });
  }
  async execute(action: string, payload: unknown) {
    switch (action) {
      case "changePassword":
        return this.changePassword(payload);
      case "unlockPrivacy":
        return this.unlockPrivacy(payload);
      case "lockPrivacy":
        return this.lockPrivacy();
      case "status":
        return this.status();
      case "setup":
        return this.setup(payload);
      case "login":
        return this.login(payload);
      case "logout":
        return this.logout();
      case "snapshot":
        return this.snapshot((payload as Row)?.view === "workspace");
      case "history":
        return this.history(payload);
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
      case "deleteStock":
        return this.deleteStock(payload);
      case "deleteCatalogItem":
        return this.deleteCatalogItem(payload);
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
