// Live delete acceptance against API :3000 and database `accountant`.
// All business rows belong to generated organizations and are removed in finally.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { launch } = require("./lab-tour-electron.cjs");

const API = "http://127.0.0.1:3000/api/v1";
const API_PROJECT = path.resolve(__dirname, "../../accountant-api/api");
const { Client } = require(path.join(API_PROJECT, "node_modules/pg"));
const { hashPassword } = require(
  path.join(API_PROJECT, "dist/src/modules/identity/identity.crypto.js"),
);
const profile = fs.mkdtempSync(
  path.join(os.tmpdir(), "accountant-product-delete-"),
);
const stamp = `${Date.now()}-${randomUUID().slice(0, 8)}`;
const user = {
  id: randomUUID(),
  email: `product.delete.${stamp}@example.test`,
  password: `Delete acceptance ${stamp}!`,
};
const organization = { id: randomUUID(), name: `Delete Acceptance ${stamp}` };
const otherOrganization = {
  id: randomUUID(),
  name: `Delete Isolation ${stamp}`,
};
const periodId = randomUUID();
const customerId = randomUUID();
const accounts = { ar: randomUUID(), ap: randomUUID(), revenue: randomUUID() };
let db;
let token;
let unused;
let used;
let invoice;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function request(pathname, init = {}) {
  const response = await fetch(API + pathname, {
    ...init,
    headers: {
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
  });
  return { status: response.status, body: await response.json() };
}

async function setup() {
  assert(process.env.DATABASE_URL, "DATABASE_URL must be supplied");
  db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  assert.equal(
    (await db.query("SELECT current_database() AS name")).rows[0].name,
    "accountant",
  );
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int AS count FROM schema_migrations WHERE name='030_product_service_invoice_references.sql'",
      )
    ).rows[0].count,
    1,
    "delete-reference migration must be applied",
  );
  const passwordHash = await hashPassword(user.password);
  await db.query("BEGIN");
  try {
    await db.query(
      "INSERT INTO users(id,email,first_name,last_name,password_hash,password_changed_at) VALUES($1,$2,'Delete','Acceptance',$3,now())",
      [user.id, user.email, passwordHash],
    );
    await db.query(
      "INSERT INTO organizations(id,name,country_code,currency_code) VALUES($1,$2,'NG','NGN'),($3,$4,'NG','NGN')",
      [
        organization.id,
        organization.name,
        otherOrganization.id,
        otherOrganization.name,
      ],
    );
    await db.query(
      "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$3,'owner'),($2,$3,'owner')",
      [organization.id, otherOrganization.id, user.id],
    );
    await db.query(
      "INSERT INTO accounting_periods(id,organization_id,name,start_date,end_date) VALUES($1,$2,'2026','2026-01-01','2026-12-31')",
      [periodId, organization.id],
    );
    for (const [code, id, type, side] of [
      ["AR", accounts.ar, "asset", "debit"],
      ["AP", accounts.ap, "liability", "credit"],
      ["REV", accounts.revenue, "revenue", "credit"],
    ])
      await db.query(
        "INSERT INTO accounts(id,organization_id,code,name,account_type,normal_balance) VALUES($1,$2,$3,$3,$4,$5)",
        [id, organization.id, code, type, side],
      );
    await db.query(
      "INSERT INTO organization_accounting_settings(organization_id,accounts_receivable_account_id,accounts_payable_account_id,default_sales_revenue_account_id) VALUES($1,$2,$3,$4)",
      [organization.id, accounts.ar, accounts.ap, accounts.revenue],
    );
    await db.query(
      "INSERT INTO customers(id,organization_id,customer_code,name,currency_code) VALUES($1,$2,'DELETE-TEST','Delete Test Customer','NGN')",
      [customerId, organization.id],
    );
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }

  const login = await request("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: user.email, password: user.password }),
  });
  assert.equal(login.status, 200);
  token = login.body.data.token;
  const create = async (name) => {
    const result = await request("/products-services", {
      method: "POST",
      body: JSON.stringify({
        organizationId: organization.id,
        name,
        type: "service",
        description: `${name} snapshot`,
        defaultSellingPrice: "1250",
        isActive: true,
      }),
    });
    assert.equal(result.status, 201);
    return result.body.data;
  };
  unused = await create(`Temporary Test Service ${stamp}`);
  used = await create(`Historical Test Service ${stamp}`);
  const createdInvoice = await request("/invoices", {
    method: "POST",
    body: JSON.stringify({
      organizationId: organization.id,
      partyId: customerId,
      documentDate: "2026-10-05",
      dueDate: "2026-10-31",
      reference: `DELETE-${stamp}`,
      lines: [
        {
          productServiceId: used.id,
          description: "Historical invoice line snapshot",
          quantity: "1",
          unitPrice: "1250",
        },
      ],
    }),
  });
  assert.equal(createdInvoice.status, 201);
  invoice = createdInvoice.body.data;
  const crossOrganization = await request(`/products-services/${unused.id}`, {
    method: "DELETE",
    body: JSON.stringify({ organizationId: otherOrganization.id }),
  });
  assert.equal(
    crossOrganization.status,
    404,
    "another organization cannot delete the item",
  );
}

async function verifyElectron() {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  process.env.DESKTOP_EMULATE_VIEWPORT = "1";
  const app = await launch("1440x900");
  const waitFor = async (expression, label, tries = 150) => {
    for (let index = 0; index < tries; index += 1) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    throw new Error(
      `Timed out waiting for ${label}\n${(await app.evaluate("document.body.innerText")).slice(0, 1600)}`,
    );
  };
  const setSearch = async (name) => {
    const focused = await app.evaluate(
      `(() => { const input=document.querySelector('input[type=search]'); if(!input) return false; input.focus(); return true; })()`,
    );
    assert(focused, "catalogue search is available");
    await app.selectAll();
    await app.typeText(name);
    await waitFor(
      `[...document.querySelectorAll('tr[data-row] strong')].some((node) => node.textContent === ${JSON.stringify(name)})`,
      `search result ${name}`,
    );
  };
  try {
    await waitFor("!!document.querySelector('#identity-title')", "sign in");
    await app.click("input[autocomplete=username]");
    await app.typeText(user.email);
    await app.click("input[autocomplete=current-password]");
    await app.typeText(user.password);
    await app.key("Enter");
    await waitFor(
      "!!document.querySelector('nav[aria-label=Primary]')",
      "authenticated shell",
    );
    const selected = await app.evaluate(
      `(async()=>{ const result=await window.accountant.identity.selectOrganization(${JSON.stringify(organization.id)}); return result.ok; })()`,
    );
    assert(selected, "generated organization selected");
    await waitFor(
      `document.querySelector('.topbar__company')?.textContent === ${JSON.stringify(organization.name)}`,
      "organization switch",
    );
    await app.evaluate("location.hash='#/products-services'");
    await waitFor(
      "document.querySelector('main h1')?.textContent === 'Products & Services'",
      "catalogue list",
    );

    await setSearch(unused.name);
    await app.click("tr[data-row] strong", unused.name);
    await waitFor(
      `document.querySelector('main h1')?.textContent === ${JSON.stringify(unused.name)}`,
      "unused detail",
    );
    await app.click("button", "Delete");
    await waitFor(
      "!!document.querySelector('[role=dialog]')",
      "delete confirmation",
    );
    const confirmation = await app.evaluate(
      "document.querySelector('[role=dialog]').innerText",
    );
    assert(confirmation.includes(`Delete “${unused.name}”?`));
    assert(
      confirmation.includes(
        "This will permanently remove this product or service.",
      ),
    );
    await app.click("[role=dialog] button", "Cancel");
    assert.equal(
      (
        await request(
          `/products-services/${unused.id}?organizationId=${organization.id}`,
        )
      ).status,
      200,
      "Cancel preserves item",
    );
    await app.click("button", "Delete");
    await app.click("[role=dialog] button", "Delete");
    await waitFor(
      "document.querySelector('main h1')?.textContent === 'Products & Services'",
      "return after delete",
    );
    assert.equal(
      (
        await request(
          `/products-services/${unused.id}?organizationId=${organization.id}`,
        )
      ).status,
      404,
      "confirmed delete removes item",
    );

    await setSearch(used.name);
    await app.click("tr[data-row] strong", used.name);
    await waitFor(
      `document.querySelector('main h1')?.textContent === ${JSON.stringify(used.name)}`,
      "used detail",
    );
    await app.click("button", "Delete");
    await app.click("[role=dialog] button", "Delete");
    await waitFor(
      "!!document.querySelector('.notice--danger .notice__actions button')",
      "used-item refusal",
    );
    const refusal = await app.evaluate(
      "document.querySelector('.notice--danger').innerText",
    );
    assert.equal(
      refusal.includes(
        "cannot be deleted because it has been used on existing invoices",
      ),
      true,
    );
    assert.equal(
      /SQL|foreign key|constraint/i.test(refusal),
      false,
      "no database error reaches the UI",
    );
    await app.click(".notice--danger .notice__actions button", "Deactivate");
    await waitFor(
      "[...document.querySelectorAll('.badge')].some((node) => node.textContent === 'Inactive')",
      "used item deactivated",
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function verifyHistory() {
  const line = (
    await db.query(
      "SELECT description,unit_price::text AS price,product_service_id FROM invoice_lines WHERE organization_id=$1 AND invoice_id=$2",
      [organization.id, invoice.id],
    )
  ).rows[0];
  assert.deepEqual(line, {
    description: "Historical invoice line snapshot",
    price: "1250.0000",
    product_service_id: used.id,
  });
  assert.equal(
    (
      await db.query(
        "SELECT count(*)::int AS count FROM invoices WHERE organization_id=$1 AND id=$2",
        [organization.id, invoice.id],
      )
    ).rows[0].count,
    1,
  );
  assert.equal(
    (
      await db.query(
        "SELECT is_active FROM product_services WHERE organization_id=$1 AND id=$2",
        [organization.id, used.id],
      )
    ).rows[0].is_active,
    false,
  );
}

async function cleanup() {
  if (!db) return;
  try {
    await db.query("BEGIN");
    await db.query(
      "DELETE FROM audit_logs WHERE organization_id=ANY($1::uuid[]) OR user_id=$2",
      [[organization.id, otherOrganization.id], user.id],
    );
    await db.query("DELETE FROM invoice_lines WHERE organization_id=$1", [
      organization.id,
    ]);
    await db.query("DELETE FROM invoices WHERE organization_id=$1", [
      organization.id,
    ]);
    await db.query(
      "DELETE FROM product_services WHERE organization_id=ANY($1::uuid[])",
      [[organization.id, otherOrganization.id]],
    );
    await db.query("DELETE FROM customers WHERE organization_id=$1", [
      organization.id,
    ]);
    await db.query(
      "DELETE FROM organization_accounting_settings WHERE organization_id=$1",
      [organization.id],
    );
    await db.query("DELETE FROM accounts WHERE organization_id=$1", [
      organization.id,
    ]);
    await db.query("DELETE FROM accounting_periods WHERE organization_id=$1", [
      organization.id,
    ]);
    await db.query("DELETE FROM auth_sessions WHERE user_id=$1", [user.id]);
    await db.query("DELETE FROM organization_members WHERE user_id=$1", [
      user.id,
    ]);
    await db.query("DELETE FROM organizations WHERE id=ANY($1::uuid[])", [
      [organization.id, otherOrganization.id],
    ]);
    await db.query("DELETE FROM users WHERE id=$1", [user.id]);
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    await db.end();
    const temp = path.resolve(os.tmpdir()).toLowerCase();
    assert.equal(path.resolve(path.dirname(profile)).toLowerCase(), temp);
    assert(path.basename(profile).startsWith("accountant-product-delete-"));
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

(async () => {
  try {
    await setup();
    await verifyElectron();
    await verifyHistory();
    console.log(
      JSON.stringify({
        api: API,
        database: "accountant",
        unusedDelete: "passed",
        usedDeleteBlocked: "passed",
        deactivation: "passed",
        invoiceSnapshot: "preserved",
        organizationIsolation: "passed",
        electron: "passed",
      }),
    );
  } finally {
    await cleanup();
  }
})().catch((error) => {
  console.error(error?.stack ?? String(error));
  process.exitCode = 1;
});
