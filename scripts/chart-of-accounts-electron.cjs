// Real Electron verification of the Chart of Accounts against the live local
// API and its configured accountant database. A temporary admin membership and
// a second organization are removed in finally; no fixture data is retained.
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
const sizes = ["1366x768", "1440x900", "1920x1080"];
const runId = randomUUID();
const email = `chart-verification-${runId}@example.test`;
const password = "Fictional chart verification password!";
const accountName = `Electron chart A ${runId.slice(0, 8)}`;
const accountEditedName = `${accountName} edited`;
const bAccountName = `Electron chart B ${runId.slice(0, 8)}`;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-chart-"));

async function waitFor(app, expression, label, tries = 160) {
  for (let n = 0; n < tries; n++) {
    if (await app.evaluate(expression)) return;
    await pause(100);
  }
  throw new Error(
    `Timed out waiting for ${label}\n${(await app.evaluate("document.body.innerText")).slice(0, 1200)}`,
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

async function select(app, labelText, value, scope = "[role=dialog]") {
  const changed = await app.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(scope)}) ?? document;
    const label = [...root.querySelectorAll('label')].find((item) => item.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
    const control = label?.control;
    if (!control) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
    setter.call(control, ${JSON.stringify(value)});
    control.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`);
  assert(changed, `select not found: ${labelText}`);
}

async function switchCompany(app, companyName) {
  if ((await app.text(".topbar__company")) === companyName) return;
  await app.click("button.topbar__company-switch");
  await app.click("[role=menuitemradio]", companyName);
  await waitFor(
    app,
    `document.querySelector('.topbar__company')?.textContent === ${JSON.stringify(companyName)}`,
    `company ${companyName}`,
  );
}

async function prepare(pool) {
  const organization = (
    await pool.query(
      `SELECT o.id,o.name
       FROM organizations o
       LEFT JOIN accounts a ON a.organization_id=o.id
       GROUP BY o.id,o.name
       ORDER BY count(a.id) DESC,o.created_at
       LIMIT 1`,
    )
  ).rows[0];
  assert(
    organization,
    "The live accountant database has no organization to verify.",
  );
  const userId = randomUUID();
  await pool.query(
    "INSERT INTO users(id,email,first_name,last_name,password_hash,password_changed_at) VALUES($1,$2,'Chart','Verifier',$3,now())",
    [userId, email, await argon2.hash(password)],
  );
  await pool.query(
    "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'admin')",
    [organization.id, userId],
  );
  const second = (
    await pool.query(
      "INSERT INTO organizations(name,country_code,currency_code) VALUES($1,'NG','NGN') RETURNING id,name",
      [`Chart isolation ${runId.slice(0, 8)}`],
    )
  ).rows[0];
  await pool.query(
    "INSERT INTO organization_privacy_settings(organization_id) VALUES($1)",
    [second.id],
  );
  await pool.query(
    "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'admin')",
    [second.id, userId],
  );
  await pool.query(
    `INSERT INTO accounts(organization_id,code,name,account_type,account_subtype,normal_balance)
     VALUES($1,$2,$3,'asset','cash','debit')`,
    [second.id, `VERIFY-B-${runId}`, bAccountName],
  );
  return { userId, organization, second };
}

async function cleanupStale(pool) {
  const users = (
    await pool.query(
      "SELECT id FROM users WHERE email LIKE 'chart-verification-%@example.test'",
    )
  ).rows.map((row) => row.id);
  const organizations = (
    await pool.query(
      "SELECT id FROM organizations WHERE name LIKE 'Chart isolation %'",
    )
  ).rows.map((row) => row.id);
  if (organizations.length) {
    await pool.query(
      "DELETE FROM accounts WHERE organization_id=ANY($1::uuid[])",
      [organizations],
    );
    await pool.query(
      "DELETE FROM organization_members WHERE organization_id=ANY($1::uuid[])",
      [organizations],
    );
    await pool.query(
      "DELETE FROM organization_privacy_settings WHERE organization_id=ANY($1::uuid[])",
      [organizations],
    );
    await pool.query("DELETE FROM organizations WHERE id=ANY($1::uuid[])", [
      organizations,
    ]);
  }
  if (users.length) {
    await pool.query(
      "DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])",
      [users],
    );
    await pool.query("DELETE FROM audit_logs WHERE user_id=ANY($1::uuid[])", [
      users,
    ]);
    await pool.query(
      "DELETE FROM organization_members WHERE user_id=ANY($1::uuid[])",
      [users],
    );
    await pool.query("DELETE FROM users WHERE id=ANY($1::uuid[])", [users]);
  }
}

async function verifyAtSize(size, context, first) {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const app = await launch(size);
  try {
    const [width, height] = size.split("x").map(Number);
    await app.call("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await waitFor(
      app,
      "document.readyState === 'complete' && (!!document.querySelector('[data-connection]') || !!document.querySelector('nav[aria-label=Primary]') || !!document.querySelector('#identity-title'))",
      "desktop ready",
    );
    if (first) {
      await setField(app, "Email", email);
      await setField(app, "Password", password);
      await app.key("Enter");
      await waitFor(
        app,
        "!!document.querySelector('nav[aria-label=Primary]')",
        "signed in",
      );
    } else {
      await waitFor(
        app,
        "!!document.querySelector('nav[aria-label=Primary]')",
        "restored session",
      );
    }
    await switchCompany(app, context.organization.name);
    await app.evaluate("location.hash='#/accounts'");
    await waitFor(
      app,
      "!!document.querySelector('table[role=grid]') && !document.querySelector('.loading')",
      "chart",
    );

    const tabs = await app.evaluate(
      "[...document.querySelectorAll('[role=tab]')].map((tab) => tab.textContent.replace(/\\d+$/,'').trim())",
    );
    assert.deepEqual(tabs, [
      "Assets",
      "Liabilities",
      "Equity",
      "Revenue",
      "Expenses",
    ]);
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('th')].some((th) => th.textContent.trim() === 'Code')",
      ),
      false,
    );
    assert.equal(
      await app.evaluate("document.body.innerText.includes('All accounts')"),
      false,
    );
    assert.deepEqual(
      await app.evaluate(
        "[...document.querySelectorAll('thead th')].map((th) => th.textContent.trim())",
      ),
      ["Account", "Type", "Balance"],
    );

    if (first) {
      await app.click("button", "New account");
      await waitFor(
        app,
        "!!document.querySelector('[role=dialog]')",
        "new account",
      );
      assert.equal(
        await app.evaluate(
          "[...document.querySelectorAll('[role=dialog] label')].some((label) => /code|normal balance/i.test(label.textContent))",
        ),
        false,
      );
      await setField(app, "Account name", accountName, "[role=dialog]");
      await select(app, "Category", "asset");
      await select(app, "Type", "cash");
      await app.click("[role=dialog] button[type=submit]");
      await waitFor(
        app,
        `document.querySelector('main h1')?.textContent === ${JSON.stringify(accountName)}`,
        "created account detail",
      );
      assert.equal(
        await app.evaluate(
          "document.body.innerText.includes('Current ledger balance') && document.body.innerText.includes('Transactions')",
        ),
        true,
      );
      assert.equal(
        await app.evaluate(
          `!!document.querySelector('table[aria-label^="Transactions for"]')`,
        ),
        true,
      );
      assert.equal(
        await app.evaluate("document.body.innerText.includes('AUTO-')"),
        false,
      );
      const created = await app.evaluate(
        `window.accountant.accounts.list({limit:500}).then((result) => result.ok ? result.data.items.find((item) => item.name === ${JSON.stringify(accountName)}) : null)`,
      );
      assert(created?.id && created.code.startsWith("AUTO-"));
      context.accountId = created.id;

      await app.click("button", "Edit");
      await waitFor(
        app,
        "!!document.querySelector('[role=dialog]')",
        "edit account",
      );
      await setField(app, "Account name", accountEditedName, "[role=dialog]");
      await app.click("[role=dialog] button[type=submit]");
      await waitFor(
        app,
        `document.querySelector('main h1')?.textContent === ${JSON.stringify(accountEditedName)}`,
        "edited account",
      );
      await app.click("button", "Deactivate");
      await waitFor(
        app,
        "!!document.querySelector('[role=dialog]')",
        "deactivate confirmation",
      );
      await app.click("[role=dialog] button", "Deactivate");
      await waitFor(
        app,
        "document.body.innerText.includes('Inactive')",
        "deactivated account",
      );

      await switchCompany(app, context.second.name);
      await app.evaluate("location.hash='#/accounts'");
      await waitFor(
        app,
        `document.body.innerText.includes(${JSON.stringify(bAccountName)})`,
        "organization B chart",
      );
      assert.equal(
        await app.evaluate(
          `document.body.innerText.includes(${JSON.stringify(accountEditedName)})`,
        ),
        false,
      );
      await switchCompany(app, context.organization.name);
      await app.evaluate("location.hash='#/accounts'");
      await waitFor(
        app,
        "!!document.querySelector('table[role=grid]')",
        "organization A chart restored",
      );
      assert.equal(
        await app.evaluate(
          `document.body.innerText.includes(${JSON.stringify(bAccountName)})`,
        ),
        false,
      );
    }

    const overflow = await app.overflow();
    assert.equal(overflow.document, false, `${size} document overflow`);
    assert.equal(overflow.workspace, false, `${size} workspace overflow`);
    const effective = await app.evaluate(
      "({width: innerWidth, height: innerHeight})",
    );
    assert.deepEqual(effective, { width, height });
    await app.shot(`chart-of-accounts-${size}`);
    assert.deepEqual(app.problems(), [], `console problems at ${size}`);
    return { requested: size, viewport: effective, overflow };
  } finally {
    await app.close();
  }
}

async function cleanup(pool, context) {
  if (!context) return;
  await pool.query("DELETE FROM auth_sessions WHERE user_id=$1", [
    context.userId,
  ]);
  if (context.accountId)
    await pool.query(
      "DELETE FROM accounts WHERE organization_id=$1 AND id=$2",
      [context.organization.id, context.accountId],
    );
  await pool.query("DELETE FROM organization_members WHERE user_id=$1", [
    context.userId,
  ]);
  await pool.query("DELETE FROM accounts WHERE organization_id=$1", [
    context.second.id,
  ]);
  await pool.query(
    "DELETE FROM organization_privacy_settings WHERE organization_id=$1",
    [context.second.id],
  );
  await pool.query("DELETE FROM organizations WHERE id=$1", [
    context.second.id,
  ]);
  await pool.query("DELETE FROM audit_logs WHERE user_id=$1", [context.userId]);
  await pool.query("DELETE FROM users WHERE id=$1", [context.userId]);
}

(async () => {
  assert(process.env.DATABASE_URL, "DATABASE_URL is required");
  assert.equal(
    (await fetch(API + "/health")).status,
    200,
    "live API must be healthy",
  );
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  let context;
  try {
    await cleanupStale(pool);
    context = await prepare(pool);
    const results = [];
    for (const [index, size] of sizes.entries())
      results.push(await verifyAtSize(size, context, index === 0));
    fs.mkdirSync(".artifacts", { recursive: true });
    fs.writeFileSync(
      ".artifacts/chart-of-accounts-electron.json",
      JSON.stringify(results, null, 2),
    );
    for (const result of results)
      console.log(
        `${result.requested}: viewport ${result.viewport.width}x${result.viewport.height}, no overflow, live API/accountant DB`,
      );
  } finally {
    await cleanup(pool, context);
    await pool.end();
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
