# PaintPro operator guide

## Set up the store

1. Launch PaintPro. Create your own administrator username and a password of at least 15 characters. Keep this password in a safe place. Select **Create store**, then enter your username and password on the **Sign in** screen. Each subsequent launch opens **Sign in**. Remember me saves only your username.
2. In Settings, enter shop identity, currency, contact details, logo and receipt footer. Changing the currency code changes display; it does not convert existing financial amounts. Set the currency before recording transactions.
3. Add categories. Enter the product name and optional brand under Products, then add each packaging size separately.
4. Enter purchase cost, retail and wholesale prices, and minimum stock for each packaging variant.
5. Set actual package capacity in the unit's base measurement. A 20-liter Balti has capacity 20; a 16-liter Balti has capacity 16. Never use the word “Balti” as a capacity assumption.
6. Create suppliers and customers. Enter opening balances once. Select a registered customer for Udhaar or partial payments. Walk-in sales require full payment. Add staff with the appropriate roles.

## Buying multiple shades

Open **Purchases → New purchase → New product & pack**. Enter the product, brand and one colour. Copy the shade code exactly from the label, including leading zeros. The preview is an approximate screen colour. Leave colour and code blank for accessories.

Fill in the quantity, capacity, unit and per-pack prices for each size being bought. Leave other quantities blank. Click **Add to purchase** once, repeat for the next shade and receive the purchase when delivered. For restocking, search for the existing pack directly on the purchase.

Use **Reports → Colour-wise inventory** to see current counts by shade and pack. Existing products can be labelled under **Products → Edit**. Each product represents one shade across its packs. Earlier invoices keep their original descriptions.

## Category pack sizes

In **New purchase → New product & pack**, select a category and fill only the rows you need. Brush and roller widths are labels. A 2 inch brush counts as one piece. A 500 ml pack is recorded as 0.5 L and a 250 g pack as 0.25 kg. Check the actual label before purchase.

New purchases suggest 1 L for Quarter, 4 L for Gallon and 0.454 kg for Pound. If a pack differs, change the amount shown below the size rows before adding it. Saved packs keep their original measurements.

For suggested sizes, use **Add size** if your brand has another pack. Enter its label, unit and prices. Saved sizes appear when you choose the same product, brand and shade again. In Products, type a custom size or choose a suggestion. The fixed Paint, Paint Oil, Distemper and WetherSheet lists remain unchanged.


In Categories, open a category, then select **Add package** for an existing product. Paint and Paint Oil offer Balti, Gallon, Quarter and Pound. Distemper and WetherSheet offer Balti, Gallon and Quarter. Choose the unit and enter the actual capacity printed on the pack. Save each size separately with its own prices and stock. Purchases and Point of Sale use these same packs.

## Quantities and money

Quantities refer to the selected packaging variant. Enter whole numbers for pieces. For example, two 0.5 inch brushes count as 2 pieces. Measured quantities allow three decimal places. For a one-liter variant, 0.05 means 50 mL. For a 20-liter Balti variant, 0.05 means one liter of that Balti. Capacity is used when converting packages. Prices are per selected variant unit, in the configured currency, with two decimal places.

Opening inventory is valued using the purchase cost entered on its variant. Purchases include discounts and additional charges in landed cost and update weighted average cost. Completed sales preserve their own historical costs, so later price edits do not rewrite previous gross profit.

## Purchase and receive

Create a supplier, then use Purchases → New purchase. Choose **New product & pack** to select the category, enter a name, check the supplier’s brand and enter the packaging, quantity and per-pack prices. Leave the wholesale price blank to enter it during a Shop sale. **Add to purchase** saves the product and pack in the catalog. Stock increases only when you receive the purchase. Select products, quantities, costs, any discount and additional charges. Choose **Cash** to pay the full total now. The amount updates automatically. Choose **Udhaar** to leave the full amount due or enter a partial payment. Check the supplier balance shown for this purchase. For any immediate payment, select the payment method and account before clicking **Receive purchase**.

Choose **Purchase order** when the goods have not arrived. Orders do not change stock or supplier debt. Click **Receive** once the goods arrive. Orders cannot be received twice. Record payment for a previously ordered delivery through supplier Udhaar.

## Give a customer an estimate

1. Open **Point of Sale** and choose **Estimate** above the cart. The **Sale** tab keeps its own cart while you stay on this page.
2. Select an existing customer to use their saved rates, or enter a walk-in name without creating a customer. Add products, set quantities and apply a discount if permitted.
3. Choose **Preview estimate** or press **F9**. Check the total, then **Print** or **Save PDF** if the customer wants a copy.
4. Close the preview to edit the draft. Choose **New estimate** to clear it. Leaving POS discards the draft.

Estimates do not reserve stock, record sales, change cash or customer balances, or use invoice numbers. Keep a PDF if you need a copy later. To confirm a purchase, switch to **Sale** and enter the confirmed items.

## Sell at the counter

1. Press **F2** to open POS.
2. Search by product name, brand, colour or shade code. Click the correct size, or press Enter when only one result matches.
3. Select a customer for partial or credit sales. Walk-in sales must be fully paid.
4. Adjust quantities. Leave **Pricing** on **Normal** to use the selling price the admin set for each pack. For a shop buyer, follow the instructions below.
5. Authorized staff can enter a fixed currency discount. Select cash, bank transfer or card and the matching account. PaintPro records the payment; it does not connect to a card terminal or banking gateway.
6. Enter the amount received or click **Pay in full**. Press **F9** or click Complete sale.
7. After checkout, click **Print** in the invoice preview. PaintPro sends each page single-sided to the saved printer. New stores use the Windows default printer until you choose a printer. You can also select **Save PDF** or reprint a bill through **Sales History**.

Under **Settings → Billing & printing**, choose a printer, paper size (A4, A5, 58 mm or 80 mm) and copy count. To choose a printer each time, select **No saved printer** and turn off **Send sales directly to the Windows default printer**. Leave **Print automatically after each sale** off to wait for a click on **Print**. If the printer is offline, check the Windows print queue before retrying to avoid duplicate copies. To install a printer, choose **Add printer in Windows**, finish setup, then click **Refresh**.

The system rejects insufficient stock by default. Only managers and administrators can use an explicitly enabled stock override. If a transaction fails, its financial and inventory changes are rolled back together.

### Sell loose goods by amount or weight

Add **Chuna** or **Neel** in Point of Sale. For a product sold at Rs 100 per kg, type **120** in **Amount** to weigh out **1.2 kg**, or type **0.5** in **Weight (kg)** to charge **Rs 50**. You can enter weights to the nearest gram and amounts to two decimal places. The amount is for that item before any bill discount.

When you change the rate, the last field you edited stays fixed. For an amount that falls between whole grams, PaintPro keeps the requested amount, shows the approximate weight with **≈** and deducts the nearest gram when you complete the sale. The same calculator works in temporary estimates. Prepacked products still use pack quantities.

### Set a shop price for one sale

Admins and managers can select **Shop** beside the customer in **Point of Sale → Sale**. The normal price appears beside each item for comparison. Shop uses a lower price saved for the customer first, then the pack's wholesale price. If neither is below the normal price, enter the agreed price in the cart.

Edit the **Wholesale** unit price for each pack as needed. It must be positive and below the normal price. For example, if a pack costs Rs 100 and normally sells for Rs 120, enter Rs 115 to earn Rs 15 per pack before any discount. Choose **Normal** to restore Rs 120.

Choose the buyer before editing prices. Changing the buyer after an edit, choosing **Normal**, clearing the cart or completing the sale resets the rates. The invoice and any returns use the agreed prices. The sale appears in **Wholesale sales**. Saved product prices, customer rates and temporary estimates stay unchanged.

## Collect customer debt and pay suppliers

In **Udhaar & Loans**, choose **Customer Udhaar** or **Supplier Udhaar**. Click **Collect** or **Pay** beside the name. Choose the invoice or opening balance. Enter an amount no greater than the amount outstanding and select the account. Multiple payments can settle one invoice. Collections do not add sales revenue; supplier settlements do not create operating expenses.

Use **Lend to customer** or **Borrow from supplier** to record money separately from invoices. Lending sends money out and borrowing brings money in. For repayments, filter by **With cash loans** and click **Collect** for customers or **Pay** for suppliers. Check **Apply to** and the remaining loan before recording payment. If both bills and loans are outstanding, the unfiltered view requires you to choose which one to settle. Select **All balances** to find settled accounts.

Use the Statement action on a customer or supplier to see charges, payments, returns, refunds and the running balance.

## Mix manually

1. Add a color with its name, unique shade code and optional visual swatch.
2. Save a reusable formula. Identify base paint and tints, their packaging variants, material quantities, output quantity/unit and selling price per output unit.
3. Saving a formula does not consume stock.
4. Complete a mixing batch using the formula, a multiplier and the actual finished output quantity.
5. PaintPro deducts ingredients atomically and creates a unique saleable output product. The batch keeps the operator, date, ingredient cost and historical formula.
6. Sell the new batch from POS. Color Studio → Mixing batches shows the remaining quantity and formula snapshot.

Version 1 performs manual mixing only. Ingredient quantities are measured by the operator.

## Sales History

Only the administrator can select **Delete** on a sale and confirm **Delete sale**. This removes the entry from Sales History and recent sales. Select **Deleted sales** and **Restore** to bring it back. Deleting does not cancel a sale, remove customer debt, or alter inventory, cash or reports. Use **Return** for goods received back. Filter by **Fully returned** or **Partially returned**, then select **View** for the returned quantity on each item.

## Returns, refunds and exchanges

Admins and managers can choose **Return** in Point of Sale and search by invoice number, customer or product. Choose **Return items** on the matching sale. You can also choose **Return** directly in Sales History, including for a sale made by a cashier.

Enter the quantity for each product or choose **Return all remaining**. Review the return value, Udhaar reduction, refund and remaining due. Enter a reason and choose the refund account if money is due back. **Record return** updates stock and opens the revised invoice for printing. Hand the customer the displayed refund through the selected account. The software records this payout without moving money through a bank.

Use the original invoice in Purchases for supplier returns. Previously returned quantities cannot be returned again. Original prices and discounts determine the value.

Mark damaged customer returns so they do not become saleable stock. Undamaged returns restore stock. Purchase returns deduct stock and reduce supplier debt or record the supplier refund.

For an exchange, choose Exchange on the original sales invoice. Select returned items and replacement products. The return and replacement sale commit together. The return refund and replacement payment are separate cashbook entries; enter the actual replacement payment and use the correct account. If either part fails, neither is saved.

## Correct a mistaken payment or expense

Managers and administrators can use **Reverse** on Customer Payments, Supplier Payments, or Expenses. Select the original positive entry, enter a reason, and confirm. PaintPro keeps the original, creates an equal and opposite entry dated now, marks both entries in history, and adjusts the original account and any invoice/opening balance together. Sales revenue, inventory, and purchase totals stay unchanged. Expense reversals offset the expense in profit reports.

An entry can be reversed once. Reversal entries cannot be reversed. A payment already used to fund a refund cannot be reversed if doing so would leave the refunded amount without a payment. Walk-in sale payments must be corrected through the original invoice return workflow, because they have no customer debt account. Cashiers cannot reverse entries.

A reversal corrects recorded books; it does not initiate an actual bank/card refund. After reversing a mistaken entry, record the correct payment or expense if appropriate.

## Inventory control

**Total Stock Items** on the Inventory page shows the quantity on hand across the store and today's net change. When you search or filter, the matching quantity appears separately under the total.

**Inventory Value** on the Dashboard shows the current cost of all stock on hand. Click it to open Inventory. The value carries over each day. Receiving stock adds its cost, selling removes the cost of the quantity sold, and a customer return restores its cost. Estimates leave the value unchanged. For example, if 10 packs cost Rs 100 each and you sell 3 at Rs 150 each, the remaining 7 packs are worth Rs 700 at cost.

On the Inventory page, **Total Inventory Value** stays visible when you search or filter. **Filtered** shows the cost of the matching stock across all pages. These amounts are available to administrators and managers.

Inventory shows stock, minimum levels and valuation. Open a ledger to inspect its permanent movement history. In **Stock Adjustments**, enter positive quantities and give a reason. Choose **Record damage** to deduct damaged goods. For a manual correction, choose **Adjust quantity** and select **Add stock** or **Remove stock**. Use **Opening stock** for initial inventory.

Choose **Convert packs**, select the source pack, enter the number of packs to convert and select the output packaging. PaintPro calculates the output for the same product and measurement dimension. For example, one 4 L gallon yields four 1 L quarters. The output must be exact within three decimal places. Review both balances before selecting **Record change**. Cost moves with the converted material.

Completed transactions cannot be physically deleted. Correct a mistaken sale or purchase with a linked return and a new transaction. Correct inventory counts with an explanatory ledger entry.

## Expenses, accounts and closing

Record rent, electricity, salaries and other operating costs under Expenses. Select the account that paid them. Cashbook entries are created automatically for sales, payments, refunds, purchases and expenses. Transfer funds between accounts to record deposits or withdrawals between store accounts.

At the end of a day, choose Daily closing, select an account and enter the physically counted balance. PaintPro records expected balance, counted balance and variance. A closing is allowed once per account per calendar day. A variance is a record; it does not silently alter your cashbook.

## Reports

Choose a report and a valid date range, then Generate report. Export to PDF or Excel. Inventory valuation, low stock and outstanding credit display current balances. Transaction reports use local calendar dates. Customer/supplier ledgers and cashbook bring earlier movements forward into the opening balance for the requested period.

Gross profit is net sales after returns less historical cost of goods sold. Net profit also subtracts operating expenses and damaged stock losses. Credit collections and supplier settlements are cash movements, not fresh revenue or expenses.

## Backup and recovery

Save open forms and finish any cashier sale before closing the main window. After store setup, PaintPro offers three choices when you exit.

- **Back up and close** creates and verifies a fresh backup before closing both windows. If the backup or a configured folder copy fails, PaintPro stays open. Check Settings → Backup & restore and try again.
- **Close without backup** closes both windows without making a new exit backup. Saved records and existing backups are kept. This choice applies only to this exit. Daily automatic backups continue as usual.
- **Cancel** or **Esc** keeps the store open so you can finish your work.

Closing either way discards unsaved drafts. Closing just the cashier window leaves the main store running.

PaintPro makes a verified daily backup while running. Use Settings → Backup & restore for a manual backup, external/USB copy, backup directory and history. Managed retention applies to the automatic/manual files generated in that folder; separately chosen USB files and pre-restore safety backups are retained.

Keep an external copy and periodically practice restoring into a separate test installation. To restore, choose a backup from this application version or a supported earlier version and confirm the native warning dialog. A safety backup is created first. Older databases are migrated before the restore completes; if migration fails, the current store is reinstated. Newer or incompatible backups are rejected. You are signed out after a successful restoration.

Do not remove a USB drive during a backup. Do not manually replace or copy the active database while PaintPro is open. If the database cannot open or pass integrity checks, retain the files and application log for technical support.

## Roles and audit

- **Admin:** configuration, users and all operations.
- **Manager:** catalog, inventory, purchasing, sales, discounts, mixing, accounts, reports, returns and backups.
- **Cashier:** sales, customers and customer collections. Financial settings, supplier settlements, stock changes, discounts and profit views are restricted.

Passwords use salted scrypt hashes. Use a separate Windows account and operating-system disk protection when the computer contains sensitive records. Sign out from the sidebar when you leave the counter. Admins can review the latest operations under Settings → Audit log; older audit records remain in the database.

## Staff training and acceptance checklist

Practice on a separate test data directory before entering live records:

- Create products with two different brand names and different package capacities.
- Enter opening stock and receive a purchase, then inspect the ledger.
- Search for a product by name and complete a sale.
- Record a partial sale and two collections; reconcile the statement.
- Create a formula without changing stock, complete a batch and sell part of it.
- Return an item, process an exchange and inspect both stock and cashbook.
- Record an expense, transfer funds, close cash and review profit reports.
- Print actual A4 and thermal invoices on the store's configured devices.
- Save and restore a backup in a test installation, then restart offline.

Verify balances with the store owner or accountant before starting live use. Keep training records separate from business records.

Product developed by **Devzone System**.

## Privacy Account

On the admin dashboard, open **Privacy Account** and re-enter your admin sign-in password. Choose a date and Daily, Weekly (Monday to Sunday), Monthly or Yearly. Total sales are before returns. Net sales subtract sales returns. Gross profit subtracts the adjusted cost of goods sold. Net profit also deducts expenses and stock damage. Cash loans and repayment collections do not count as sales.

Choose **Lock now** to close. Switching windows, closing the panel or waiting two minutes locks it again. Gross profit and Net profit in Reports also require administrator verification. Exported files are ordinary files, so keep them private.

## Account security

Change the administrator password in **Settings → Users → Change admin password**. Verify the current password and enter the new password twice. Sign in again after saving. New passwords must be 15–128 characters. Choose a unique passphrase. Older passwords continue to work and their storage is upgraded on successful sign-in.

Creating or editing a cashier and restoring a backup require the current administrator password. A cashier whose account changes must sign in again. Five wrong passwords start a 30-second delay. Further failures increase the delay up to 15 minutes. Restarting the app does not remove it.

Each window signs out after 15 minutes without keyboard, pointer or wheel input. Locking Windows or putting it to sleep signs out all windows. Save any open work first. Unsaved carts and forms are cleared. Remember me stores only the username.

The database and backups contain business data and password hashes. Limit access to the Windows account and backup files. Store copies on protected drives. Backups restore the credentials from the time the backup was made.

## Local and Google Drive backups

Open Settings → Backup & restore. Choose a local folder on this PC. Back up now writes a checked store database and a recovery ZIP. Automatic backups run daily while PaintPro is open. Export .db saves only a database snapshot.

While PaintPro is running, it checks every minute for a missing daily backup and rechecks the latest managed snapshot and project ZIP every 15 minutes. Verification does not capture new transactions. Use Back up now after important changes and before closing the store. A damaged snapshot is preserved for investigation and PaintPro creates a replacement from the current store.

If the footer says “Backup needs attention”, open Settings → Backup & restore. Check free space and folder access. If local storage is unavailable, export a .db to a separate protected drive. PaintPro retries incomplete copies every five minutes while running. A conflicting file with different contents is left intact. Choose a new empty private folder if a conflict persists. A history entry records an earlier operation and does not guarantee that the file still exists.

After a restore, the local folder setting stays with this computer. The safety copy is in the default backups folder inside the PaintPro application data directory. Automatic cleanup only removes unchanged managed snapshots recorded by this store after the configured copies succeed. Keep track of space used by safety copies, older ZIPs and external copies separately.

To enable Google Drive later, sign in to Google Drive for desktop on this computer. Create a private PaintPro Backups folder under My Drive. Choose Drive folder in PaintPro, select that folder and confirm. This creates the first copy immediately. Check upload completion in Google Drive for desktop. The app verifies the folder copy only. A disconnected folder triggers retries for the latest backup while PaintPro is open. Disconnect stops future copies and leaves existing files in place.

Keep both folders private. The database contains business and account records. Files are not separately encrypted by PaintPro. Local retention applies to managed database snapshots. Review Drive storage and project ZIPs separately.

For recovery, make the .db available locally, use Restore from backup and confirm with the admin password. Sign in with the restored credentials. Check the backup destinations after restoring. Keep your installer and database backups. The client ZIP contains RECOVERY.txt with instructions. Internal developer builds also include the project source in that ZIP.
