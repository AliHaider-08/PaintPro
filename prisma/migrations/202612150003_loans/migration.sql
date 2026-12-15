CREATE TABLE "loan_entries" (
 "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
 "reference" TEXT NOT NULL UNIQUE,
 "customerId" INTEGER REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "supplierId" INTEGER REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "amount" INTEGER NOT NULL CHECK ("amount" != 0),
 "accountId" INTEGER NOT NULL REFERENCES "cash_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "method" TEXT NOT NULL,
 "note" TEXT NOT NULL DEFAULT '',
 "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK (("customerId" IS NULL) != ("supplierId" IS NULL))
);
CREATE INDEX "loan_entries_customerId_idx" ON "loan_entries"("customerId");
CREATE INDEX "loan_entries_supplierId_idx" ON "loan_entries"("supplierId");
