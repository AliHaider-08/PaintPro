// Test-only bridge: never imported by the desktop application or packaged.
import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { initialize } from "../electron/database";
import { report } from "../electron/reports";
import { invoiceHtml, purchaseBillHtml } from "../electron/printing";
import { StoreService } from "../electron/service";
export { categorySizes, fixedSizes, packDefaults } from "../electron/category-sizes";
export async function startRendererFixture(root: string, directory: string) {
  await mkdir(directory, { recursive: true });
  const service = new StoreService(
    await initialize(
      path.join(directory, "renderer.db"),
      path.join(root, "prisma/migrations"),
    ),
  );
  await service.setup({
    name: "QA Administrator",
    username: "admin",
    password: "qa-password-123",
    shopName: "QA Paint Store",
    currency: "PKR",
  });
  await service.login({ username: "admin", password: "qa-password-123" });
  await service.saveMaster({entity:"category",values:{name:"QA Custom"}});
  const product = await service.saveMaster({
    entity: "product",
    values: { name: "QA Paint", sku: "QA-RENDER" },
  });
  const unit = await service.db.unit.findFirstOrThrow();
  const variant = await service.saveMaster({
    entity: "variant",
    values: {
      productId: product.id,
      unitId: unit.id,
      packageSize: "1 L",
      capacity: 1,
      cost: 100,
      retail: 150,
      wholesale: 130,
      openingStock: 10,
    },
  });
  const customer = await service.saveMaster({
    entity: "customer",
    values: { name: "QA Customer", creditLimit: 20000000, openingBalance: 12345478.90 },
  });
  await service.saveMaster({
    entity: "customerPrice",
    values: { customerId: customer.id, variantId: variant.id, price: 127 },
  });
  const supplier = await service.saveMaster({
    entity: "supplier",
    values: { name: "QA Supplier", openingBalance: 390420 },
  });
  const account = await service.db.cashAccount.findFirstOrThrow();
  await service.sale({
    customerId: customer.id,
    mode: "Retail",
    items: [{ variantId: variant.id, quantity: 2 }],
    payment: { amount: 100, accountId: account.id },
  });
  await service.purchase({
    supplierId: supplier.id,
    items: [{ variantId: variant.id, quantity: 2, price: 90 }],
    payment: { amount: 100, accountId: account.id },
  });
  await service.expense({
    category: "Rent",
    description: "QA incorrect expense",
    amount: 20,
    accountId: account.id,
  });
  const role = await service.db.role.findUniqueOrThrow({
    where: { name: "Cashier" },
  });
  await service.saveMaster({
    entity: "user",
    values: {
      name: "QA Cashier",
      username: "cashier",
      password: "qa-cashier-12345",adminPassword:"qa-password-123",
      roleId: role.id,
    },
  });
  const token = randomUUID();
  let queue = Promise.resolve<unknown>(undefined);
  const server = createServer((req, res) => {
    const respond = (status: number, value: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(value));
    };
    if (req.method === "POST" && req.url === "/bridge") {
      if (req.headers["x-test-token"] !== token) {
        respond(403, { ok: false, error: "Invalid test token" });
        return;
      }
      let body = "";
      req.on("data", (chunk) => {
        body += chunk;
        if (body.length > 8000000) req.destroy();
      });
      req.on("end", () => {
        queue = queue.then(async () => {
          try {
            const { action, payload } = JSON.parse(body);
            if (
              ![
                "status",
                "snapshot",
                "history",
                "report",
                "unlockPrivacy",
                "lockPrivacy",
                "login",
                "logout",
                "reverse",
                "payment",
                "loan",
                "purchase",
                "sale",
                "saveMaster",
                "invoice",
                "adjustment",
                "expense",
              ].includes(action)
            )
              throw Error("Unsupported test operation");
            respond(200, {
              ok: true,
              data:
                action === "report"
                  ? await report(service, payload)
                  : action === "invoice"
                    ? await (payload.kind === "purchase" ? purchaseBillHtml : invoiceHtml)(service, payload.id, payload.format)
                    : await service.execute(action, payload),
            });
          } catch (e: any) {
            respond(400, { ok: false, error: e.message });
          }
        });
      });
      return;
    }
    const location =
      req.url === "/"
        ? "/index.html"
        : decodeURIComponent((req.url || "").split("?")[0]);
    const file = path.resolve(root, "dist", "." + location);
    if (!file.startsWith(path.resolve(root, "dist") + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    readFile(file)
      .then((buffer) => {
        const ext = path.extname(file);
        res.writeHead(200, {
          "Content-Type":
            ext === ".html"
              ? "text/html"
              : ext === ".js"
                ? "text/javascript"
                : ext === ".css"
                  ? "text/css"
                  : "application/octet-stream",
        });
        res.end(buffer);
      })
      .catch(() => {
        res.writeHead(404);
        res.end();
      });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as { port: number }).port;
  return {
    url: "http://127.0.0.1:" + port,
    token,
    stop: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      );
      await queue;
      await service.db.$disconnect();
    },
  };
}
