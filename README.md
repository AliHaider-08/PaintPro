# PaintPro 1.0.31

Offline paint store management and POS for Windows 10/11 x64, developed by **Devzone System**.

## Run from source

Install Node.js 22.14 or newer (Node 22 LTS is recommended), then:

```powershell
npm ci
npm run dev
```

For the compiled desktop app:

```powershell
npm run build
npm start
```

The React interface must run inside Electron. Opening the Vite URL in a normal browser does not grant access to business data.

## Windows distribution

For a client handoff, build the single Windows installer with the following command.

```powershell
npm run dist:client
```

Send only `release/PaintPro Setup 1.0.33.exe`. The client recovery ZIP contains restore instructions only. Retain the installer separately from the store's database backups. A new computer starts at account setup. For upgrades, make a verified database backup before installing.

For an internal developer build, the following command includes a copy of the project source in the recovery ZIP. Keep that build and its backups private.

```powershell
npm run dist
```

Both commands write to the same output directory. Copy the client installer to its delivery location before building another variant. The unpacked application is `release/win-unpacked/PaintPro.exe`. The build includes the SQLite query engine and migration files. Installation and operation require no external server. Internet is required only when installing build dependencies or downloading packaging tools for the first time.

The generated installer is unsigned. Apply your organization's Windows code-signing certificate before commercial distribution. Signing credentials are deliberately not included in the source.

## First use

Launch PaintPro and create an administrator account, shop name, and currency. No default password, customer, product, brand, or transaction is supplied. The application creates editable measurement units and cash, bank, and card accounts.

Use **Settings → Quick guide** for the in-app introduction, and [the operator guide](docs/USER-GUIDE.md) for detailed workflows and a staff training checklist.

## Implemented modules

- Database-driven dashboard, sales trends, stock alerts, and outstanding balances.
- Products, brands, categories, images, name and brand search, packaging variants, configurable units and capacities, and customer prices.
- Stock balances and permanent movement ledgers, opening stock, damage, adjustments, and capacity-checked package conversions.
- Retail and wholesale POS, discounts with permission checks, partial and credit sales for registered customers, cash/bank/card payment accounts, invoice previews and reprints.
- Purchases, purchase orders, receiving, weighted average landed costs, suppliers, balances, and settlements.
- Manual mixing colors, reusable recipes, completed batches, ingredient deductions, historical formulas and costs, saleable batch output and remaining quantities.
- Customers, suppliers, statements, opening balances, invoice allocations, multiple collections and payments.
- Invoice-linked partial sales/purchase returns, refunds, damaged returns, and atomic return/replacement exchanges.
- Operating expenses, account cashbooks, internal transfers, daily closings and counted variances.
- Manager/admin corrections for collections, supplier payments, and expenses through permanent reversal entries, reason capture, duplicate/refund safeguards, and atomic cashbook adjustments.
- Eighteen report types with date filters, PDF and Excel export. Current inventory and outstanding reports explicitly show current balances.
- A4 invoices and 58/80 mm thermal receipts, PDF output, saved Windows printers, copy counts, test pages, and the native printer selection dialog.
- Admin, manager, cashier roles; salted scrypt password hashes; validated, sender-checked IPC; renderer isolation; audit logs.
- Automatic daily backups while running, manual and USB backups, configurable directory and retention, SHA-256 checksums, SQLite integrity verification, pre-restore safety backups, and interrupted-restore recovery.

## Data location and recovery

Production data is stored under Electron's Windows user-data directory, normally `%APPDATA%/PaintPro` (development may use `%APPDATA%/paintpro`). The active database is `paintpro.db`; logs are in `paintpro.log`; the default backup folder is `backups`. The database is never placed in the installation directory. Do not copy the active SQLite file while the app is running; use the in-app backup action, which uses SQLite `VACUUM INTO`.

The `PAINTPRO_DATA_DIR` environment variable selects a separate data directory for automated tests or an explicitly managed deployment. Test fixtures are isolated under `test-results/` and are never bundled into the application.

Startup applies versioned SQL migrations transactionally and verifies database integrity. Restore accepts the current schema and supported earlier migration versions. It creates a safety backup, stages and verifies the replacement, applies missing migrations, and commits the swap only after the upgraded database opens successfully. A failed migration rolls back to the previous database. A crash during the swap recovers the previous database on the next launch. Backups from newer or divergent migration histories are rejected.

Backups contain business and credential data. Store them with appropriate Windows file permissions. The database and backup files are not encrypted.

After building, run `node scripts/backup-e2e.mjs` to exercise automatic backup replacement, an unavailable sync folder, verified folder copies, restore through Settings and restart in an isolated Electron store. This uses a simulated Drive folder and does not test cloud upload.

## Verification

```powershell
npm test
npm run build
npm run test:e2e
npm run test:renderer
node scripts/e2e.mjs --packaged
npm audit --omit=dev
```

Service tests use actual SQLite databases. Desktop tests launch Electron, create records through the UI, receive a purchase, find a product by name, make a partial sale, visit all 13 pages, export Excel and PDFs, verify PDF page widths, create backups, perform an offline sale, restart, and verify persistence and renderer isolation. The packaged test performs the same workflow against the compiled Windows executable. Screenshots and exported test files are placed in `test-results/desktop-*`.

`test:renderer` checks the correction forms and cashier restrictions in an installed Chrome/Edge browser against isolated, real SQLite test records. Set `PAINTPRO_BROWSER_PATH` to choose another Chromium executable. This test-only HTTP bridge is not shipped with PaintPro and does not replace Electron IPC or packaged-app testing.

Real printer output, printer driver margins/cutters, USB hardware compatibility, code signing, large-store load testing, and a business acceptance run on the destination machine remain deployment checks. Automated PDF rendering checks do not certify a physical printer.

## Architecture

The renderer uses React, TypeScript, Tailwind CSS, and the specified PaintPro palette. It has no Node.js or database access. A sandboxed preload exposes a fixed IPC command allowlist. The main process validates requests with Zod, checks the requesting frame and role, serializes operations, and executes the Prisma/SQLite services.

`electron/service.ts` owns the transactional business operations. Database initialization, validation, reporting, printing, Excel generation, and backup lifecycle are separate modules. `prisma/schema.prisma` defines the normalized records and constraints; `prisma/migrations` contains the deployable SQL. Monetary values are stored in integer minor units, quantities in thousandths, and invoice lines preserve their transaction-time prices and costs. Completed transactions are retained; corrections use linked returns, stock ledger entries, or audited financial reversals. `electron/financial-corrections.ts` implements reversal validation and the compensating ledger transaction.

The production dependency audit is clean after the pinned transitive patches. The build toolchain currently has upstream moderate advisories in optional Electron Builder packaging dependencies; these are not included in the shipped application. Keep the lockfile under review when updating the toolchain.
