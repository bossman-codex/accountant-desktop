// Real Electron default-first acceptance against the live API and accountant DB.
// The organization is created directly because public organization creation is
// intentionally unavailable after guarded installation bootstrap. Everything
// else travels through the frozen typed Electron bridge and the real API.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { launch } = require("./lab-tour-electron.cjs");

const apiRoot = path.resolve(__dirname, "../../accountant-api/api");
const { Pool } = require(path.join(apiRoot, "node_modules/pg"));
const argon2 = require(path.join(apiRoot, "node_modules/argon2"));
const { seedStarterChart } = require(
  path.join(apiRoot, "dist/src/modules/accounts/starter-chart.js"),
);
const API = "http://127.0.0.1:3000/api/v1";
const runId = randomUUID();
const companyName = `Default first ${runId.slice(0, 8)}`;
const email = `default-chart-${runId}@example.test`;
const password = "Fictional default chart verification password!";
const profile = fs.mkdtempSync(
  path.join(os.tmpdir(), "accountant-default-chart-"),
);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(app, expression, label, tries = 180) {
  for (let index = 0; index < tries; index += 1) {
    if (await app.evaluate(expression)) return;
    await pause(100);
  }
  throw new Error(
    `Timed out waiting for ${label}\n${(await app.evaluate("document.body.innerText")).slice(0, 1600)}`,
  );
}

async function setField(app, labelText, value, scope = "document") {
  const found = await app.evaluate(`(() => {
    const root = ${scope === "document" ? "document" : `document.querySelector(${JSON.stringify(scope)})`};
    const label = [...root.querySelectorAll('label')].find((item) => item.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
    if (!label?.control) return false;
    label.control.focus();
    return true;
  })()`);
  assert(found, `field not found: ${labelText}`);
  await app.selectAll();
  await app.key("Backspace");
  await app.typeText(value);
}

async function select(app, labelText, value) {
  const changed = await app.evaluate(`(() => {
    const root = document.querySelector('[role=dialog]') ?? document;
    const label = [...root.querySelectorAll('label')].find((item) => item.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
    const control = label?.control;
    if (!control) return false;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(control, ${JSON.stringify(value)});
    control.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  assert(changed, `select not found: ${labelText}`);
}

async function prepare(pool) {
  const userId = randomUUID();
  const organizationId = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "INSERT INTO users(id,email,first_name,last_name,password_hash,password_changed_at) VALUES($1,$2,'Default','Owner',$3,now())",
      [userId, email, await argon2.hash(password)],
    );
    await client.query(
      "INSERT INTO organizations(id,name,country_code,currency_code) VALUES($1,$2,'NG','NGN')",
      [organizationId, companyName],
    );
    await client.query(
      "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'owner')",
      [organizationId, userId],
    );
    await client.query(
      "INSERT INTO organization_privacy_settings(organization_id) VALUES($1)",
      [organizationId],
    );
    const seeded = await seedStarterChart(client, organizationId);
    assert.equal(seeded.status, "created");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  return { userId, organizationId };
}

async function deleteOrganization(pool, organizationId, userId) {
  if (!organizationId) return;
  const tables = [
    "payment_allocations",
    "payments",
    "expenses",
    "invoice_lines",
    "bill_lines",
    "invoices",
    "bills",
    "journal_lines",
    "journal_entries",
    "bank_accounts",
    "customers",
    "suppliers",
    "accounting_periods",
    "organization_accounting_settings",
    "organization_chart_seed_versions",
    "accounts",
    "organization_privacy_settings",
    "organization_invitations",
    "organization_members",
    "audit_logs",
  ];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Posted accounting data is deliberately immutable. Verification cleanup is
    // the one controlled exception: triggers are disabled only in this local
    // transaction and every delete is scoped to the generated organization/user.
    await client.query("SET LOCAL session_replication_role = replica");
    for (const table of tables)
      await client.query(`DELETE FROM ${table} WHERE organization_id=$1`, [
        organizationId,
      ]);
    await client.query("DELETE FROM organizations WHERE id=$1", [
      organizationId,
    ]);
    if (userId) {
      await client.query("DELETE FROM auth_sessions WHERE user_id=$1", [
        userId,
      ]);
      await client.query("DELETE FROM audit_logs WHERE user_id=$1", [userId]);
      await client.query("DELETE FROM users WHERE id=$1", [userId]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function cleanupStale(pool) {
  const rows = (
    await pool.query(
      `SELECT o.id AS organization_id,u.id AS user_id
       FROM organizations o
       LEFT JOIN organization_members m ON m.organization_id=o.id
       LEFT JOIN users u ON u.id=m.user_id AND u.email LIKE 'default-chart-%@example.test'
       WHERE o.name LIKE 'Default first %'`,
    )
  ).rows;
  for (const row of rows)
    await deleteOrganization(pool, row.organization_id, row.user_id);
}

async function openChart(app) {
  await app.evaluate("location.hash='#/accounts'");
  await waitFor(
    app,
    "!!document.querySelector('table[role=grid]') && !document.querySelector('.loading')",
    "starter chart",
  );
}

async function assertTab(app, tab, names) {
  await app.click("[role=tab]", tab);
  await waitFor(app, "!document.querySelector('.loading')", `${tab} accounts`);
  const text = await app.text("table[role=grid]");
  for (const name of names)
    assert(text.includes(name), `${tab} should include ${name}`);
}

async function createCustom(app, tab, name, type) {
  await app.click("[role=tab]", tab);
  await app.click("button", "New account");
  await waitFor(
    app,
    "!!document.querySelector('[role=dialog]')",
    `new ${tab} account`,
  );
  const expectedClass = tab === "Revenue" ? "revenue" : "expense";
  assert.equal(
    await app.evaluate(
      "[...document.querySelectorAll('[role=dialog] label')].find((label) => label.textContent.replace('*','').trim()==='Category')?.control?.value",
    ),
    expectedClass,
  );
  await setField(app, "Account name", name, "[role=dialog]");
  await select(app, "Type", type);
  await app.click("[role=dialog] button[type=submit]");
  await waitFor(
    app,
    `document.querySelector('main h1')?.textContent === ${JSON.stringify(name)}`,
    `${name} detail`,
  );
  await openChart(app);
  await app.click("[role=tab]", tab);
  await waitFor(
    app,
    `document.body.innerText.includes(${JSON.stringify(name)})`,
    `${name} in ${tab}`,
  );
}

async function transactThroughBridge(app) {
  return app.evaluate(`(async () => {
    const unwrap = (result, label) => {
      if (!result?.ok) throw new Error(label + ': ' + JSON.stringify(result?.error));
      return result.data;
    };
    const one = (result, label) => {
      const batch = unwrap(result, label);
      const row = batch.results?.[0];
      if (!row?.ok) throw new Error(label + ': ' + JSON.stringify(row?.error));
      return row.data;
    };
    const accounts = unwrap(await window.accountant.accounts.list({limit:500,isActive:true}), 'accounts').items;
    const named = (name) => {
      const account = accounts.find((item) => item.name === name);
      if (!account) throw new Error('Missing starter account ' + name);
      return account;
    };
    const settings = unwrap(await window.accountant.accountingSettings.get(), 'settings');
    if (settings.accountsReceivableAccountId !== named('Accounts Receivable').id) throw new Error('AR default mismatch');
    if (settings.accountsPayableAccountId !== named('Accounts Payable').id) throw new Error('AP default mismatch');
    if (settings.defaultSalesRevenueAccountId !== named('Sales Revenue').id) throw new Error('Sales default mismatch');

    unwrap(await window.accountant.periods.create({name:'2026',startDate:'2026-01-01',endDate:'2026-12-31'}), 'period');
    const bank = unwrap(await window.accountant.bankAccounts.create({accountName:'Operating bank',bankName:'Fictional Bank',accountNumber:'0001234567',ledgerAccountId:named('Main Bank').id}), 'bank');
    const customer = unwrap(await window.accountant.customers.create({name:'Electron Default Customer'}), 'customer');
    const invoice = one(await window.accountant.ledger.documents.createBatch({kind:'invoice',documents:[{
      partyId:customer.id,documentDate:'2026-04-01',dueDate:'2026-04-30',
      lines:[{description:'Business service',quantity:'1',unitPrice:'100.00'}]
    }]}), 'invoice');
    one(await window.accountant.ledger.documents.postBatch({kind:'invoice',ids:[invoice.id]}), 'issue invoice');
    unwrap(await window.accountant.ledger.payments.record({kind:'customer_receipt',partyId:customer.id,paymentDate:'2026-04-02',bankAccountId:bank.id,paymentMethod:'bank_transfer',allocations:[{documentId:invoice.id,amount:'100.00'}]}), 'receipt');

    const supplier = unwrap(await window.accountant.suppliers.create({name:'Electron Default Supplier'}), 'supplier');
    const bill = one(await window.accountant.ledger.documents.createBatch({kind:'bill',documents:[{
      partyId:supplier.id,documentDate:'2026-04-03',dueDate:'2026-04-30',
      lines:[{description:'April rent',quantity:'1',unitPrice:'40.00',accountId:named('Rent').id}]
    }]}), 'bill');
    one(await window.accountant.ledger.documents.postBatch({kind:'bill',ids:[bill.id]}), 'record bill');
    unwrap(await window.accountant.ledger.payments.record({kind:'supplier_payment',partyId:supplier.id,paymentDate:'2026-04-04',bankAccountId:bank.id,paymentMethod:'bank_transfer',allocations:[{documentId:bill.id,amount:'40.00'}]}), 'supplier payment');
    unwrap(await window.accountant.ledger.expenses.record({expenseDate:'2026-04-05',expenseAccountId:named('Utilities').id,bankAccountId:bank.id,amount:'10.00',description:'April utilities',paymentMethod:'bank_transfer'}), 'expense');

    const pl = unwrap(await window.accountant.ledger.report({report:'profit-loss',fromDate:'2026-01-01',toDate:'2026-12-31'}), 'profit loss').data;
    const bs = unwrap(await window.accountant.ledger.report({report:'balance-sheet',asOfDate:'2026-12-31'}), 'balance sheet').data;
    const tb = unwrap(await window.accountant.ledger.report({report:'trial-balance',asOfDate:'2026-12-31',includeZeroBalances:true}), 'trial balance').data;
    const gl = unwrap(await window.accountant.ledger.report({report:'general-ledger',fromDate:'2026-01-01',toDate:'2026-12-31',limit:500}), 'general ledger').data;
    return {
      accountCount: accounts.length,
      invoiceId: invoice.id,
      billId: bill.id,
      profitLoss: pl.totals,
      balanceSheetDifference: bs.totals.difference,
      unclosedEarnings: bs.unclosedRevenueExpenseBalance,
      trialBalanced: tb.totals.isBalanced,
      ledgerRows: gl.rows.length
    };
  })()`);
}

async function launchSignedIn(first) {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const app = await launch("1440x900");
  await waitFor(app, "document.readyState === 'complete'", "desktop ready");
  if (first) {
    await setField(app, "Email", email);
    await setField(app, "Password", password);
    await app.key("Enter");
  }
  await waitFor(
    app,
    "!!document.querySelector('nav[aria-label=Primary]')",
    first ? "signed in" : "restored session",
  );
  return app;
}

(async () => {
  assert(process.env.DATABASE_URL, "DATABASE_URL is required");
  assert.equal(
    (await fetch(`${API}/health`)).status,
    200,
    "live API must be healthy",
  );
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let context;
  let app;
  try {
    await cleanupStale(pool);
    context = await prepare(pool);
    app = await launchSignedIn(true);
    await openChart(app);
    assert.equal(
      await app.evaluate(
        "document.body.innerText.includes('Your Chart of Accounts is empty')",
      ),
      false,
    );
    assert.equal(
      await app.evaluate("document.body.innerText.includes('1000')"),
      false,
    );
    await assertTab(app, "Assets", [
      "Cash",
      "Main Bank",
      "Accounts Receivable",
      "Inventory",
      "Prepaid Expenses",
      "Property & Equipment",
      "Accumulated Depreciation",
    ]);
    await assertTab(app, "Liabilities", [
      "Accounts Payable",
      "Tax Payable",
      "Accrued Expenses",
      "Loans Payable",
    ]);
    await assertTab(app, "Equity", [
      "Owner's Capital",
      "Retained Earnings",
      "Current Period Earnings",
    ]);
    await assertTab(app, "Revenue", [
      "Sales Revenue",
      "Service Revenue",
      "Other Income",
    ]);
    await assertTab(app, "Expenses", [
      "Cost of Goods Sold",
      "Rent",
      "Utilities",
      "Advertising & Marketing",
      "Professional Fees",
      "Transport",
      "Bank Charges",
      "Software Subscriptions",
      "Insurance",
    ]);
    await createCustom(
      app,
      "Revenue",
      `Consulting Revenue ${runId.slice(0, 4)}`,
      "service_revenue",
    );
    await createCustom(
      app,
      "Expenses",
      `Hosting ${runId.slice(0, 4)}`,
      "operating_expense",
    );
    const result = await transactThroughBridge(app);
    assert.equal(result.accountCount, 29);
    assert.deepEqual(result.profitLoss, {
      revenue: "100.0000",
      expense: "50.0000",
      netProfit: "50.0000",
    });
    assert.equal(result.unclosedEarnings, "50.0000");
    assert.equal(result.trialBalanced, true);
    assert(result.ledgerRows >= 10);
    assert.deepEqual(app.problems(), []);
    await app.shot("default-chart-first-use");
    await app.close();
    app = await launchSignedIn(false);
    await openChart(app);
    await assertTab(app, "Revenue", [
      "Sales Revenue",
      "Service Revenue",
      "Other Income",
      `Consulting Revenue ${runId.slice(0, 4)}`,
    ]);
    assert.deepEqual(app.problems(), []);
    fs.mkdirSync(".artifacts", { recursive: true });
    fs.writeFileSync(
      ".artifacts/default-chart-first-use.json",
      JSON.stringify(result, null, 2),
    );
    console.log(
      "Default-first Electron acceptance passed against API :3000 and database accountant; restart persistence confirmed.",
    );
  } finally {
    if (app) await app.close().catch(() => {});
    await deleteOrganization(pool, context?.organizationId, context?.userId);
    await pool.end();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
