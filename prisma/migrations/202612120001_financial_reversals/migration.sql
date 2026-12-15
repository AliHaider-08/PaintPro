CREATE TABLE "financial_reversals" (
  "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  "kind" TEXT NOT NULL CHECK ("kind" IN ('customer','supplier','expense')),
  "originalId" INTEGER NOT NULL CHECK ("originalId" > 0),
  "reversalId" INTEGER NOT NULL CHECK ("reversalId" > 0 AND "reversalId" <> "originalId"),
  "reference" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "userId" INTEGER NOT NULL,
  "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financial_reversals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "financial_reversals_reference_key" ON "financial_reversals"("reference");
CREATE UNIQUE INDEX "financial_reversals_kind_originalId_key" ON "financial_reversals"("kind","originalId");
CREATE UNIQUE INDEX "financial_reversals_kind_reversalId_key" ON "financial_reversals"("kind","reversalId");
