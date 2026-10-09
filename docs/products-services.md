# Products & Services

Products & Services is organization-scoped sales master data. It gives a business one reusable catalogue for manual entry, bulk import, and the future invoice item selector. It is deliberately separate from the ledger, tax, discounts, and inventory.

## Master model

Each record contains only:

- system-generated ID and organization ownership;
- name;
- type: `product` or `service`;
- optional description;
- one `defaultSellingPrice`, carried as exact decimal text by TypeScript and stored as PostgreSQL `numeric(20,4)`;
- active/inactive status; and
- created/updated timestamps.

There is no product code, quantity, discount, tax, account, cost, or stock field. A Product type identifies something the business sells; it does not enable inventory.

`defaultSellingPrice` is the normal starting price for a future invoice selection. It is not a price list, final invoice price, tax-inclusive decision, discount, or inventory cost.

## Lifecycle and invoice history

Unused records can be permanently deleted after a destructive confirmation. The API checks historical references inside the organization transaction and refuses deletion with `PRODUCT_SERVICE_IN_USE` as soon as any retained invoice line references the record. The database foreign key uses `ON DELETE RESTRICT`; no document or line can be cascaded away. Used records can instead be deactivated, remain available through the Inactive filter, and stay safe for historical references.

Invoice lines store a nullable, organization-scoped catalogue ID alongside their own description and unit-price snapshots. Catalogue edits and deactivation do not update those snapshots, so renaming an item or changing its price cannot rewrite an old invoice. Existing lines created before this reference was introduced remain valid with a null catalogue ID.

## API and organization isolation

The API provides organization-scoped list, detail, create, update, delete, and import operations under `/api/v1/products-services`. Every request passes authentication, organization resolution, and permission checks before route validation. Reads require `products_services.view`; writes, deletion, and imports require `products_services.manage`.

Names are unique within an organization after trimming and case normalization. The same name may exist in another organization. Every repository query includes the active organization, and a foreign record ID returns Not Found.

## Bulk import

The desktop accepts `.csv` and `.xlsx` through a fixed, zero-argument main-process file chooser. Renderer code never receives or supplies a filesystem path. Files are limited to 5 MB, 50 columns, and 500 data rows. Formula and spreadsheet-error cells are rejected; formulas are never evaluated.

The downloadable CSV template and the mapping screen use one shared column definition:

1. Name (required)
2. Type (required; Product or Service)
3. Description (optional)
4. Default Selling Price (required)
5. Status (optional; defaults to Active)

Import proceeds through file selection, column mapping, local preview, confirmation, server validation, and a created/skipped/failed summary. Invalid rows include friendly row messages. Exact normalized-name duplicates already in the organization, or repeated within the file, are skipped and never overwrite an existing record. Manual and imported records use the same table and business validation.

One audit event records the organization, actor, timestamp, row count, and created/skipped/failed counts. File contents and row values are excluded from audit metadata.

## Invoice reference integration

Invoice creation accepts an optional `productServiceId` for an invoice line, validates that it names an active record in the same organization, and stores the reference without replacing the line’s transaction-specific snapshots. The active-list response supplies the selector fields: ID, name, type, description, default selling price, and active status. A catalogue picker in the invoice editor remains a separate UI enhancement.

The following remain deferred:

- inventory, stock movement, valuation, and cost of goods sold;
- discount accounting and discount permissions;
- product tax defaults or tax classifications;
- product-specific revenue-account mapping; and
- advanced, tiered, customer-specific, promotional, regional, or multi-currency pricing.
