// Read-only accounting-data verification of the existing owner organization in
// the real Electron build. The script creates only a temporary identity and
// membership, then removes its session, audit rows, membership and user.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { launch } = require("./lab-tour-electron.cjs");

const apiModules = path.resolve(
  __dirname,
  "../../accountant-api/api/node_modules",
);
const { Pool } = require(path.join(apiModules, "pg"));
const argon2 = require(path.join(apiModules, "argon2"));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const API = "http://127.0.0.1:3000/api/v1";
const ORGANIZATION_ID = "b554728d-4e81-47c6-bc1c-915b187fc018";
const ORGANIZATION_NAME = "Uzo accountings";
const runId = randomUUID();
const email = `existing-chart-${runId}@example.test`;
const password = "Fictional existing chart verification password!";
const profile = fs.mkdtempSync(
  path.join(os.tmpdir(), "accountant-existing-chart-"),
);

function displayMoney(value) {
  const negative = value.startsWith("-") && !/^-?0+(?:\.0+)?$/.test(value);
  const [whole = "0", fraction = ""] = (
    negative ? value.slice(1) : value
  ).split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const text = `${grouped}.${fraction.slice(0, 2).padEnd(2, "0")}`;
  return negative ? `(${text})` : text;
}

const expected = {
  asset: [
    "Cash",
    "Main Bank",
    "Accounts Receivable",
    "Inventory",
    "Prepaid Expenses",
    "Property & Equipment",
    "Accumulated Depreciation",
  ],
  liability: [
    "Accounts Payable",
    "Tax Payable",
    "Accrued Expenses",
    "Loans Payable",
  ],
  equity: ["Owner's Capital", "Retained Earnings", "Current Period Earnings"],
  revenue: ["Sales Revenue", "Service Revenue", "Other Income"],
  expense: [
    "Cost of Goods Sold",
    "Salaries & Wages",
    "Rent",
    "Utilities",
    "Advertising & Marketing",
    "Professional Fees",
    "Transport",
    "Bank Charges",
    "Software Subscriptions",
    "Insurance",
  ],
};

async function waitFor(app, expression, label, tries = 160) {
  for (let attempt = 0; attempt < tries; attempt++) {
    if (await app.evaluate(expression)) return;
    await pause(100);
  }
  throw new Error(
    `Timed out waiting for ${label}\n${(await app.evaluate("document.body.innerText")).slice(0, 1200)}`,
  );
}

async function setField(app, labelText, value) {
  const found = await app.evaluate(`(() => {
    const label = [...document.querySelectorAll('label')].find((item) => item.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
    if (!label?.control) return false;
    label.control.focus();
    return true;
  })()`);
  assert(found, `field not found: ${labelText}`);
  await app.selectAll();
  await app.key("Backspace");
  await app.typeText(value);
}

async function cleanup(pool, userId) {
  const ids = userId
    ? [userId]
    : (
        await pool.query(
          "SELECT id FROM users WHERE email LIKE 'existing-chart-%@example.test'",
        )
      ).rows.map((row) => row.id);
  if (!ids.length) return;
  await pool.query("DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])", [
    ids,
  ]);
  await pool.query("DELETE FROM audit_logs WHERE user_id=ANY($1::uuid[])", [
    ids,
  ]);
  await pool.query(
    "DELETE FROM organization_members WHERE user_id=ANY($1::uuid[])",
    [ids],
  );
  await pool.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [ids]);
}

(async () => {
  assert(process.env.DATABASE_URL, "DATABASE_URL is required");
  assert.equal(
    (await fetch(API + "/health")).status,
    200,
    "live API must be healthy",
  );
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let userId;
  let app;
  try {
    await cleanup(pool);
    const organization = (
      await pool.query("SELECT id,name FROM organizations WHERE id=$1", [
        ORGANIZATION_ID,
      ])
    ).rows[0];
    assert.deepEqual(organization, {
      id: ORGANIZATION_ID,
      name: ORGANIZATION_NAME,
    });

    const before = (
      await pool.query(
        "SELECT count(*)::int accounts,(SELECT count(*)::int FROM journal_entries WHERE organization_id=$1) journals,(SELECT count(*)::int FROM journal_lines WHERE organization_id=$1) journal_lines FROM accounts WHERE organization_id=$1",
        [ORGANIZATION_ID],
      )
    ).rows[0];

    userId = randomUUID();
    await pool.query(
      "INSERT INTO users(id,email,first_name,last_name,password_hash,password_changed_at) VALUES($1,$2,'Existing Chart','Verifier',$3,now())",
      [userId, email, await argon2.hash(password)],
    );
    await pool.query(
      "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'admin')",
      [ORGANIZATION_ID, userId],
    );

    process.env.DESKTOP_USER_DATA_DIR = profile;
    process.env.DESKTOP_API_BASE_URL = API;
    app = await launch("1440x900");
    await waitFor(
      app,
      "document.readyState === 'complete' && (!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]'))",
      "desktop ready",
    );
    await setField(app, "Email", email);
    await setField(app, "Password", password);
    await app.key("Enter");
    await waitFor(
      app,
      "!!document.querySelector('nav[aria-label=Primary]')",
      "signed in",
    );

    const startup = await app.evaluate("window.accountant.getStartupInfo()");
    assert.equal(startup.config.ok, true);
    assert.equal(startup.config.data.apiBaseUrl, API);
    const health = await app.evaluate("window.accountant.checkHealth()");
    assert.equal(health.ok, true);
    assert.equal(await app.text(".topbar__company"), ORGANIZATION_NAME);

    const apiAccounts = await app.evaluate(
      "window.accountant.accounts.list({limit:500})",
    );
    assert.equal(apiAccounts.ok, true);
    assert.equal(apiAccounts.data.items.length, 30);
    const apiTypeCounts = Object.fromEntries(
      Object.keys(expected).map((type) => [
        type,
        apiAccounts.data.items.filter((account) => account.accountType === type)
          .length,
      ]),
    );
    assert.deepEqual(apiTypeCounts, {
      asset: 9,
      liability: 4,
      equity: 3,
      revenue: 3,
      expense: 11,
    });

    const settings = await app.evaluate(
      "window.accountant.accountingSettings.get()",
    );
    assert.equal(settings.ok, true);
    assert.equal(settings.data.configured, true);
    assert(settings.data.accountsReceivableAccountId);
    assert(settings.data.accountsPayableAccountId);
    assert(settings.data.defaultSalesRevenueAccountId);

    await app.evaluate("location.hash='#/accounts'");
    await waitFor(
      app,
      "!!document.querySelector('table[role=grid]') && !document.querySelector('.loading')",
      "chart of accounts",
    );
    assert.equal(await app.text("main h1"), "Chart of accounts");
    assert.deepEqual(
      await app.evaluate(
        "[...document.querySelectorAll('thead th')].map((item) => item.textContent.trim())",
      ),
      ["Account", "Type", "Balance"],
    );

    const workingDates = await app.evaluate(
      "[...document.querySelectorAll('input[type=date]')].slice(0,2).map((input) => input.value)",
    );
    assert.equal(workingDates.length, 2);
    const reports = await app.evaluate(`Promise.all([
      window.accountant.ledger.report({report:'balance-sheet',asOfDate:document.querySelectorAll('input[type=date]')[1].value}),
      window.accountant.ledger.report({report:'profit-loss',fromDate:document.querySelectorAll('input[type=date]')[0].value,toDate:document.querySelectorAll('input[type=date]')[1].value})
    ]).then(([balanceSheet,profitLoss]) => ({balanceSheet,profitLoss}))`);
    assert.equal(reports.balanceSheet.ok, true);
    assert.equal(reports.profitLoss.ok, true);
    const authoritativeTotals = {
      asset: reports.balanceSheet.data.data.totals.totalAssets,
      liability: reports.balanceSheet.data.data.totals.totalLiabilities,
      equity: reports.balanceSheet.data.data.totals.totalEquity,
      revenue: reports.profitLoss.data.data.totals.revenue,
      expense: reports.profitLoss.data.data.totals.expense,
    };
    const totalLabels = {
      asset: "Total Assets",
      liability: "Total Liabilities",
      equity: "Total Equity",
      revenue: "Total Revenue",
      expense: "Total Expenses",
    };

    const ui = {};
    for (const [type, names] of Object.entries(expected)) {
      const label =
        type === "asset"
          ? "Assets"
          : type === "liability"
            ? "Liabilities"
            : type === "expense"
              ? "Expenses"
              : type[0].toUpperCase() + type.slice(1);
      await app.click("[role=tab]", label);
      await waitFor(
        app,
        `document.querySelector('[role=tab][aria-selected=true]')?.textContent.startsWith(${JSON.stringify(label)})`,
        `${label} tab`,
      );
      const visible = await app.evaluate(
        "[...document.querySelectorAll('tbody tr td:first-child')].map((item) => item.textContent.trim())",
      );
      for (const name of names)
        assert(visible.includes(name), `${label} missing ${name}`);
      await waitFor(
        app,
        "document.querySelector('.table__total-amount')?.textContent.trim() !== '…'",
        `${label} total`,
      );
      const footer = await app.evaluate(`(() => {
        const row=document.querySelector('.table__total-row');
        const label=row?.querySelector('.table__total-label');
        const amount=row?.querySelector('.table__total-amount');
        return {
          label:label?.textContent.trim(),amount:amount?.textContent.trim(),
          openable:row?.classList.contains('table__row--openable') ?? false,
          dataRow:row?.hasAttribute('data-row') ?? false,
          border:getComputedStyle(label).borderTopStyle,
          weight:getComputedStyle(label).fontWeight,
          alignment:getComputedStyle(amount).textAlign
        };
      })()`);
      assert.equal(footer.label, totalLabels[type]);
      assert.equal(footer.amount, displayMoney(authoritativeTotals[type]));
      assert.equal(footer.openable, false);
      assert.equal(footer.dataRow, false);
      assert.equal(footer.border, "solid");
      assert(Number(footer.weight) >= 600);
      assert.equal(footer.alignment, "right");
      ui[type] = {
        visible,
        total: footer.amount,
        authoritative: authoritativeTotals[type],
      };
      await app.shot(`existing-chart-${type}`);
    }

    await app.click("[role=tab]", "Assets");
    const totalBeforeSearch = await app.text(".table__total-amount");
    await setField(app, "Search Assets", "no account can match this text");
    await waitFor(
      app,
      "document.body.innerText.includes('No accounts match')",
      "filtered empty state",
    );
    assert.equal(
      await app.text(".table__total-amount"),
      totalBeforeSearch,
      "search must not change Total Assets",
    );

    assert.deepEqual(app.problems(), []);
    const after = (
      await pool.query(
        "SELECT count(*)::int accounts,(SELECT count(*)::int FROM journal_entries WHERE organization_id=$1) journals,(SELECT count(*)::int FROM journal_lines WHERE organization_id=$1) journal_lines FROM accounts WHERE organization_id=$1",
        [ORGANIZATION_ID],
      )
    ).rows[0];
    assert.deepEqual(after, before);

    const result = {
      apiBaseUrl: startup.config.data.apiBaseUrl,
      organization,
      accountCount: apiAccounts.data.items.length,
      apiTypeCounts,
      postingAccountsConfigured: settings.data.configured,
      workingDates,
      authoritativeTotals,
      ui,
      accountingDataBefore: before,
      accountingDataAfter: after,
    };
    fs.mkdirSync(".artifacts", { recursive: true });
    fs.writeFileSync(
      ".artifacts/existing-chart-live-verification.json",
      JSON.stringify(result, null, 2),
    );
    console.log(JSON.stringify(result, null, 2));
  } finally {
    if (app) await app.close();
    await cleanup(pool, userId);
    await pool.end();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
