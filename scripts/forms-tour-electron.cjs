// Development-only runtime verification of the structured entry forms that
// replaced spreadsheet entry (docs/ui-architecture.md). Runs against a real,
// unmodified accountant-api instance on a disposable database
// (phase3-test-api.cjs). Every workflow runs through the desktop UI with real
// keyboard and mouse input; the API is used only to seed reference data a
// test operator would already have (chart of accounts, a customer, a bank
// account). Fictional data only. Exits non-zero on failure.
//
//   node scripts/forms-tour-electron.cjs
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { launch } = require("./lab-tour-electron.cjs");
const harness = require("./phase3-test-api.cjs");

const API = `http://127.0.0.1:${harness.TEST_PORT}/api/v1`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-forms-"));
const OWNER = {
  email: "owner@example.test",
  password: "correct horse battery staple",
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

let api = null;
let token = null;
let organizationId = null;

async function startApi() {
  api = spawn("node", [path.join(__dirname, "phase3-test-api.cjs"), "start"], {
    cwd: path.join(__dirname, ".."),
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env },
  });
  api.stdout.on("data", () => undefined);
  api.stderr.on("data", () => undefined);
  for (let n = 0; n < 100; n++) {
    try {
      if ((await fetch(`${API}/health`)).ok) return;
    } catch {
      // not up yet
    }
    await pause(200);
  }
  throw new Error("Disposable API did not start");
}

function stopApi() {
  if (!api) return;
  if (process.platform === "win32")
    spawnSync("taskkill", ["/PID", String(api.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  else api.kill();
  api = null;
}

async function json(pathname, init = {}) {
  const response = await fetch(API + pathname, {
    ...init,
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  return { status: response.status, body: await response.json() };
}

/** Reference data a company would already have before entering documents. */
async function seed() {
  const login = await json("/auth/login", {
    method: "POST",
    body: JSON.stringify(OWNER),
  });
  assert.equal(login.status, 200, "login");
  token = login.body.data.token;
  organizationId = login.body.data.organizations[0].id;

  /**
   * A new organization is now seeded with a starter chart of accounts, so an
   * account this fixture wants may already exist. Reuse it rather than insist
   * on creating it: the fixture is setting up a scenario, not testing seeding.
   */
  const account = async (code, name, accountType, normalBalance) => {
    const created = await json("/accounts", {
      method: "POST",
      body: JSON.stringify({
        organizationId,
        code,
        name,
        accountType,
        normalBalance,
      }),
    });
    if (created.status === 201) return created.body.data;
    if (created.body?.error?.code === "ACCOUNT_CODE_EXISTS") {
      const listed = await json(
        `/accounts?organizationId=${organizationId}&limit=200`,
      );
      const existing = (listed.body?.data?.accounts ?? []).find(
        (a) => a.code === code,
      );
      if (existing) return existing;
    }
    assert.fail(
      `account ${code}: ${JSON.stringify(created.body).slice(0, 200)}`,
    );
  };
  const bank = await account("1000", "Cash at bank", "asset", "debit");
  const receivable = await account(
    "1100",
    "Trade receivables",
    "asset",
    "debit",
  );
  const payable = await account(
    "2000",
    "Trade payables",
    "liability",
    "credit",
  );
  const revenue = await account("4000", "Sales revenue", "revenue", "credit");
  await account("6000", "Rent expense", "expense", "debit");

  // The accounts a company configures before it can post: the two control
  // accounts, and the one ordinary sales revenue is posted to. Set through the
  // product's own settings route rather than by writing to the database, so the
  // fixture exercises the same path a company does.
  const settings = await json("/accounting-settings", {
    method: "PUT",
    body: JSON.stringify({
      organizationId,
      accountsReceivableAccountId: receivable.id,
      accountsPayableAccountId: payable.id,
      defaultSalesRevenueAccountId: revenue.id,
    }),
  });
  assert.equal(
    settings.status,
    200,
    "accounting settings: " + JSON.stringify(settings.body),
  );

  const customer = await json("/customers", {
    method: "POST",
    body: JSON.stringify({
      organizationId,
      customerCode: "CUST-001",
      name: "Example Customer Ltd",
    }),
  });
  assert.equal(customer.status, 201, "customer");

  const today = new Date();
  const month = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const lastDay = new Date(
    today.getFullYear(),
    today.getMonth() + 1,
    0,
  ).getDate();
  const period = await json("/accounting-periods", {
    method: "POST",
    body: JSON.stringify({
      organizationId,
      name: `Test period ${month}`,
      startDate: `${month}-01`,
      endDate: `${month}-${lastDay}`,
    }),
  });
  assert.equal(
    period.status,
    201,
    `period: ${JSON.stringify(period.body).slice(0, 200)}`,
  );

  const bankAccount = await json("/bank-accounts", {
    method: "POST",
    body: JSON.stringify({
      organizationId,
      accountName: "Operating account",
      bankName: "Example Bank",
      accountNumber: "0123456789",
      ledgerAccountId: bank.id,
    }),
  });
  assert.equal(bankAccount.status, 201, "bank account");
}

async function open(size = "1366x768") {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const app = await launch(size);

  const waitFor = async (expression, label, tries = 120) => {
    for (let n = 0; n < tries; n++) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    const diagnostics = await app.evaluate(
      "JSON.stringify({ lineRows: document.querySelectorAll('.line-items__table tbody tr').length, errors: [...document.querySelectorAll('.field__error, .line-item-form__error')].map((e) => e.textContent), hash: location.hash, title: document.querySelector('main h1')?.textContent, notice: document.querySelector('.notice__title, .inline-notice__title')?.textContent ?? (document.querySelector('#workspace')?.innerText ?? '').slice(0, 300) })",
    );
    throw new Error("Timed out waiting for " + label + " DIAG " + diagnostics);
  };
  const field = (labelText, scope = "") => `(() => {
      const root = ${scope ? `document.querySelector(${JSON.stringify(scope)})` : "document"};
      return [...root.querySelectorAll('label')].find((l) => l.textContent.replace('*','').trim() === ${JSON.stringify(labelText)})?.control ?? null;
    })()`;
  const setField = async (labelText, value, scope = "") => {
    const found = await app.evaluate(
      `(() => { const c = ${field(labelText, scope)}; if (!c) return false; c.focus(); return true; })()`,
    );
    assert(found, `field ${labelText}`);
    await app.selectAll();
    await app.key("Backspace");
    if (value) await app.typeText(value);
  };
  /**
   * A native <input type="date"> reads typed characters in the host locale, so
   * typing an ISO string produces a nonsense year. Set the value directly and
   * let React see the change, exactly as a date picker would.
   */
  const setDate = async (labelText, isoDate, scope = "") => {
    const ok = await app.evaluate(
      `(() => {
      const c = ${field(labelText, scope)};
      if (!c) return false;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(c, ${JSON.stringify("__ISO__")});
      c.dispatchEvent(new Event('input', { bubbles: true }));
      c.dispatchEvent(new Event('change', { bubbles: true }));
      return c.value;
    })()`.replace("__ISO__", isoDate),
    );
    assert.equal(ok, isoDate, `date field ${labelText}`);
  };
  const pick = async (labelText, query, scope = "") => {
    // Reference data may still be arriving; retype once before giving up.
    for (const attempt of [0, 1]) {
      await setField(labelText, query, scope);
      await pause(attempt ? 800 : 200);
      for (let n = 0; n < 30; n++) {
        if (
          await app.evaluate(
            "document.querySelectorAll('[role=listbox] [role=option]').length > 0",
          )
        ) {
          await app.key("Enter");
          await pause(80);
          return;
        }
        await pause(100);
      }
    }
    await waitFor(
      "document.querySelectorAll('[role=listbox] [role=option]').length > 0",
      `options for ${labelText}`,
    );
  };
  const fieldValue = (labelText, scope = "") =>
    app.evaluate(`${field(labelText, scope)}?.value ?? null`);
  const go = async (hash, ready) => {
    await app.evaluate(`location.hash = ${JSON.stringify(hash)}`);
    await waitFor(ready, hash);
  };
  const lineRows = () =>
    app.evaluate(
      "document.querySelectorAll('.line-items__table tbody tr').length",
    );
  const errors = () =>
    app.evaluate(
      "[...document.querySelectorAll('.field__error, .line-item-form__error')].map((e) => e.textContent)",
    );
  const signIn = async () => {
    await waitFor(
      "!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')",
      "app ready",
    );
    if (
      await app.evaluate("!!document.querySelector('nav[aria-label=Primary]')")
    )
      return;
    await setField("Email", OWNER.email);
    await setField("Password", OWNER.password);
    await app.key("Enter");
    await waitFor(
      "!!document.querySelector('nav[aria-label=Primary]')",
      "signed in",
    );
  };
  /** No spreadsheet surface and no raw identifier may appear on a screen. */
  const audit = async (label) => {
    const text = await app.evaluate(
      "document.querySelector('#workspace')?.innerText ?? ''",
    );
    const inputs = await app.evaluate(
      "[...document.querySelectorAll('#workspace input, #workspace textarea')].map((i) => i.value).join(' ')",
    );
    assert.equal(
      UUID.test(text),
      false,
      `visible id leaked in ${label}: ${text.match(UUID)?.[0]}`,
    );
    assert.equal(UUID.test(inputs), false, `id in an input in ${label}`);
    assert.equal(
      await app.evaluate(
        "document.querySelectorAll('.sheet, [data-grid-cell]').length",
      ),
      0,
      `spreadsheet surface in ${label}`,
    );
  };
  return {
    ...app,
    waitFor,
    setField,
    setDate,
    pick,
    fieldValue,
    go,
    lineRows,
    errors,
    signIn,
    audit,
  };
}

const REGISTER_READY = "!!document.querySelector('table[role=grid]')";
const FORM_READY = "!!document.querySelector('.form-page, .document')";

// ---- Journal ------------------------------------------------------------------
async function scenarioJournal() {
  const app = await open();
  try {
    await app.signIn();
    await app.go("#/journal", REGISTER_READY);
    await app.audit("journal register");
    await app.shot("forms-01-journal-register");

    await app.click("button", "New journal");
    await app.waitFor(FORM_READY, "journal form");
    assert.equal(await app.text("main h1"), "New journal");

    // An entry that does not balance is refused, with the reason in the form.
    await app.setField("Narration", "Rent for May");
    await app.setField("Voucher / reference", "JV-1");
    await app.pick("Account", "Rent");
    await app.setField("Debit", "250");
    await app.click("button", "Add line");
    await app.waitFor(
      "document.querySelectorAll('.line-items__table tbody tr').length === 1",
      "first line",
    );
    await app.click("button", "Save draft");
    await pause(200);
    assert.match(
      JSON.stringify(await app.errors()),
      /at least one debit and one credit/,
    );

    await app.pick("Account", "Cash");
    await app.setField("Credit", "250");
    await app.click("button", "Add line");
    await app.waitFor(
      "document.querySelectorAll('.line-items__table tbody tr').length === 2",
      "second line",
    );
    assert.match(await app.text("#workspace"), /Balanced/);
    await app.audit("journal form");
    await app.shot("forms-02-journal-form");

    await app.click("button", "Save draft");
    await app.waitFor(
      "/^#\\/journal\\/[0-9a-f-]{36}$/.test(location.hash)",
      "journal record",
    );
    const record = await app.text("#workspace");
    assert.match(record, /Rent for May/);
    assert.match(record, /250\.00/);
    await app.shot("forms-03-journal-record");

    // The draft is posted from the register, by ticking it.
    await app.go("#/journal", REGISTER_READY);
    await app.waitFor(
      "!!document.querySelector('tr[data-row] input[type=checkbox]')",
      "draft tick box",
    );
    await app.click("tr[data-row] input[type=checkbox]");
    await pause(120);
    await app.click("button", "Post selected (1)");
    await app.waitFor(
      "/posted/.test(document.querySelector('#workspace')?.innerText ?? '')",
      "posted notice",
    );
    assert.match(await app.text("#workspace"), /1 posted/);
    await app.shot("forms-04-journal-posted");
  } finally {
    await app.close();
  }
}

// ---- Sales --------------------------------------------------------------------
async function scenarioInvoice() {
  const app = await open();
  try {
    await app.signIn();
    await app.go("#/sales", REGISTER_READY);
    await app.click("button", "New invoice");
    await app.waitFor(FORM_READY, "invoice form");

    // A normal user says what was sold; no ledger account is ever asked for.
    const formText = await app.text("#workspace");
    assert.doesNotMatch(
      formText,
      /Income account|Revenue account/i,
      "no ledger account on the invoice form",
    );
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('#workspace label')].some((l) => /account/i.test(l.textContent))",
      ),
      false,
      "no account control anywhere on the invoice form",
    );

    // Required fields are reported beside the controls, not in a page panel.
    await app.click("button", "Issue invoice");
    await pause(200);
    assert.equal(
      await app.evaluate("!!document.querySelector('[role=dialog]')"),
      false,
      "an invoice that is not ready is never confirmed",
    );
    const problems = JSON.stringify(await app.errors());
    assert.match(problems, /Choose the customer/);
    assert.match(problems, /Item 1: describe what is being charged/);
    assert.equal(
      await app.evaluate(
        "document.querySelectorAll('.notice--danger, .inline-notice--danger').length",
      ),
      0,
    );

    await app.pick("Customer", "Example Customer");
    await app.setField("Reference / PO", "INV-100");

    // Five items, each its own row in one table -- no modal, no per-item form.
    const items = [
      ["Fictional website design", "1", "250000"],
      ["Fictional cloud hosting", "2", "30000"],
      ["Fictional monthly maintenance", "1", "90000"],
      ["Fictional staff training", "3", "40000"],
      ["Fictional technical support", "1", "30000"],
    ];
    const rowCount = () =>
      app.evaluate(
        "document.querySelectorAll('.line-editor__table tbody tr').length",
      );
    for (const [index, [description, quantity, rate]] of items.entries()) {
      const position = index + 1;
      if (position > 1) {
        await app.click("button", "Add new item");
        await app.waitFor(
          `document.querySelectorAll('.line-editor__table tbody tr').length === ${position}`,
          `row ${position}`,
        );
      }
      await app.setField(`Description, item ${position}`, description);
      await app.setField(`Quantity, item ${position}`, quantity);
      await app.setField(`Unit price, item ${position}`, rate);
    }

    // Descriptions live in the row's own input, so they are read from it.
    const descriptions = JSON.parse(
      await app.evaluate(
        "JSON.stringify([1,2,3,4,5].map((n) => ([...document.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith('Description, item ' + n))||{}).control?.value))",
      ),
    );
    assert.deepEqual(
      descriptions,
      items.map(([description]) => description),
    );

    // Discounts: a percentage on one row, money off on another.
    await app.setField("Discount percent, item 1", "10");
    await pause(150);
    assert.equal(
      await app.fieldValue("Discount amount, item 1"),
      "25000.00",
      "percent drives amount",
    );
    await app.setField("Discount amount, item 2", "6000");
    await pause(150);
    assert.equal(
      await app.fieldValue("Discount percent, item 2"),
      "10.00",
      "amount drives percent",
    );

    const headers = await app.evaluate(
      "JSON.stringify([...document.querySelectorAll('.line-editor__table thead th')].map((h) => h.textContent.trim()))",
    );
    for (const column of [
      "Product / Service",
      "Description",
      "Qty",
      "Unit price",
      "Disc %",
      "Disc amount",
      "Tax",
      "Amount",
    ])
      assert.match(
        headers,
        new RegExp(column.replace("/", "\/")),
        `column ${column}: ${headers}`,
      );

    const amounts = await app.evaluate(
      "[...document.querySelectorAll('.line-editor__amount')].map((a) => a.textContent).join(' ')",
    );
    assert.match(amounts, /225,000\.00/);
    assert.match(amounts, /54,000\.00/);

    const summary = await app.text("#workspace");
    assert.match(
      summary,
      /Gross subtotal/,
      "gross is shown, not hidden inside the total",
    );
    assert.match(summary, /31,000\.00/, "total discount");
    await app.audit("invoice form");
    await app.shot("forms-05-invoice-form");

    // A discounted invoice is kept as a draft: how a discount is carried in the
    // books has not been decided, so issuing one is refused on purpose.
    await app.click("button", "Save draft");
    await app.waitFor(
      "location.hash.startsWith('#/sales/')",
      "discounted draft saved",
    );
    await app.waitFor(
      "!/Loading /.test(document.querySelector('#workspace')?.innerText ?? '')",
      "draft loaded",
    );
    const draftText = await app.text("#workspace");
    assert.match(draftText, /Draft/, "the discounted invoice is a draft");
    assert.match(draftText, /225,000\.00/, "row 1 kept its 10% discount");

    // Now an undiscounted invoice, which posts exactly as before.
    await app.go("#/sales", REGISTER_READY);
    await app.click("button", "New invoice");
    await app.waitFor(FORM_READY, "second invoice form");
    await app.pick("Customer", "Example Customer");
    await app.setField("Reference / PO", "INV-100");
    await app.setField("Description, item 1", "Consulting services");
    await app.setField("Quantity, item 1", "3");
    await app.setField("Unit price, item 1", "500");

    await app.click("button", "Issue invoice");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "issue confirmation",
    );
    await app.click("[role=dialog] button", "Issue invoice");
    await app.waitFor("location.hash.startsWith('#/sales/')", "invoice record");
    await app.waitFor(
      "!/Loading /.test(document.querySelector('#workspace')?.innerText ?? '')",
      "invoice record loaded",
    );
    const record = await app.text("#workspace");
    assert.match(record, /Consulting services/);
    assert.match(record, /Posted/);
    await app.shot("forms-06-invoice-record");
  } finally {
    await app.close();
  }
}

// ---- Dropdown click targets ----------------------------------------------------
/**
 * Every searchable selector is one trigger: the chevron opens the list, not just
 * the text box. These are real pointer events at the arrow's own coordinates, so
 * the browser's hit-testing is what is being tested -- including pointer-events
 * on the decorative chevron, which jsdom ignores.
 */
async function scenarioDropdowns() {
  const app = await open();
  try {
    await app.signIn();
    const listOpen = () =>
      app.evaluate("!!document.querySelector('[role=listbox]')");

    // The label itself, or "<label>, item N" -- never a longer field whose name
    // merely begins with the same word ("Accounting period" is not "Account").
    const finder = (label) => `(() => {
      const L = ${JSON.stringify(label)};
      return [...document.querySelectorAll('label')].find((x) => {
        const t = x.textContent.trim().replace(/[*]$/, '').trim();
        return (t === L || t.startsWith(L + ',')) && x.control;
      });
    })()`;

    const chevronAt = async (label) =>
      JSON.parse(
        await app.evaluate(`(() => {
          const l = ${finder(label)};
          if (!l) return 'null';
          const control = l.control.closest('.input');
          const chevron = control && control.querySelector('.input__chevron');
          if (!chevron) return 'null';
          chevron.scrollIntoView({ block: 'center', inline: 'center' });
          const b = chevron.getBoundingClientRect();
          return JSON.stringify({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
        })()`),
      );

    const check = async (label, where) => {
      await app.waitFor(`!!${finder(label)}`, `${where}: the ${label} field`);
      const point = await chevronAt(label);
      assert(point, `${where}: no chevron for ${label}`);
      assert.equal(await listOpen(), false, `${where}/${label}: starts closed`);
      await app.clickAt(point.x, point.y);
      await pause(200);
      assert.equal(
        await listOpen(),
        true,
        `${where}: clicking the arrow of "${label}" opens it`,
      );
      await app.key("Escape");
      await pause(150);
      assert.equal(
        await listOpen(),
        false,
        `${where}/${label}: Escape closes it`,
      );
      console.log(`  arrow opens: ${where} -> ${label}`);
    };

    await app.go("#/sales", REGISTER_READY);
    await app.click("button", "New invoice");
    await app.waitFor(FORM_READY, "invoice form");
    await check("Customer", "Sales / New invoice");

    await app.go("#/purchases", REGISTER_READY);
    await app.click("button", "New bill");
    await app.waitFor(FORM_READY, "bill form");
    await check("Supplier", "Purchases / New bill");
    await check("Expense account", "Purchases / New bill line");

    await app.go("#/receipts", REGISTER_READY);
    await app.click("button", "New receipt");
    await app.waitFor(FORM_READY, "receipt form");
    await check("Customer", "Banking / Receipt");
    await check("Paid into", "Banking / Receipt");

    await app.go("#/expenses", REGISTER_READY);
    await app.click("button", "New expense");
    await app.waitFor(FORM_READY, "expense form");
    await check("Paid from", "Purchases / Expense");

    await app.go("#/journal", REGISTER_READY);
    await app.click("button", "New journal");
    await app.waitFor(FORM_READY, "journal form");
    await check("Account", "Accounting / Journal");

    await app.shot("forms-10-dropdown-targets");
  } finally {
    await app.close();
  }
}

// ---- Receipts and expenses -----------------------------------------------------
/**
 * Money received against an invoice, and money already spent. Both are recorded
 * through a form with an explicit confirmation, and both return to their own
 * register rather than dropping the user into a journal entry.
 */
async function scenarioCash() {
  const app = await open();
  try {
    await app.signIn();

    // ---- Customer receipt ----------------------------------------------
    await app.go("#/receipts", REGISTER_READY);
    await app.click("button", "New receipt");
    await app.waitFor(FORM_READY, "receipt form");

    await app.pick("Customer", "Example Customer");
    await app.pick("Paid into", "Operating");
    // The picker lists the invoice by the number the API issued.
    await app.pick("Invoice", "INV-0");
    // The balance due is offered as the amount applied -- whatever the invoice
    // came to, rather than a figure this script decides.
    const outstanding = await app.fieldValue("Amount applied");
    assert.match(
      outstanding,
      /^[0-9,]+\.[0-9]{2}$/,
      `an outstanding balance is offered: ${outstanding}`,
    );
    assert.notEqual(outstanding, "0.00");
    await app.setField("Amount applied", "500");
    await app.click("button", "Apply");
    await app.waitFor(
      "document.querySelectorAll('.line-items__table tbody tr').length === 1",
      "allocation",
    );
    assert.match(
      await app.evaluate(
        "document.querySelector('.line-items__table tbody tr').textContent",
      ),
      /500\.00/,
    );
    await app.audit("receipt form");
    await app.shot("forms-07-receipt-form");

    // Posting is confirmed first.
    await app.click("button", "Record receipt");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "confirmation",
    );
    assert.match(
      await app.text("[role=dialog]"),
      /Record and post this receipt/,
    );
    await app.click("[role=dialog] button", "Record and post");
    // It returns to the receipts register, where the receipt is now listed.
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 1",
      "receipt in the register",
    );
    const receiptRow = await app.evaluate(
      "document.querySelector('tr[data-row]').textContent",
    );
    assert.match(receiptRow, /500\.00/);
    assert.match(receiptRow, /Posted/);

    // ---- Direct expense -------------------------------------------------
    await app.go("#/expenses", REGISTER_READY);
    await app.click("button", "New expense");
    await app.waitFor(FORM_READY, "expense form");

    // Required fields are reported beside the controls.
    await app.click("button", "Record expense");
    await pause(250);
    assert.notEqual(
      JSON.stringify(await app.errors()),
      "[]",
      "an incomplete expense is refused",
    );

    await app.setField("Description", "Office rent");
    await app.setField("Amount", "1200");
    await app.pick("Expense account", "Rent");
    await app.pick("Paid from", "Operating");
    await app.audit("expense form");

    await app.click("button", "Record expense");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "expense confirmation",
    );
    await app.click("[role=dialog] button", "Record and post");
    // As with a receipt, recording an expense returns to its own register.
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 1",
      "expense in the register",
    );
    assert.match(
      await app.evaluate("document.querySelector('tr[data-row]').textContent"),
      /1,200\.00/,
    );
    await app.shot("forms-08-expense-register");
  } finally {
    await app.close();
  }
}

// ---- Accounting period refusal -------------------------------------------------
/**
 * The control is correct and stays. What is verified is that a user is told
 * WHICH problem they have and WHAT to do, rather than seeing a bare code.
 */
async function scenarioPeriodRefusal() {
  const app = await open();
  try {
    await app.signIn();
    await app.go("#/sales", REGISTER_READY);
    await app.click("button", "New invoice");
    await app.waitFor(FORM_READY, "invoice form");
    await app.pick("Customer", "Example Customer");
    // A date deliberately outside any open accounting period.
    await app.setDate("Issue date", "2027-11-04");
    await app.setDate("Due date", "2027-11-04");
    await app.setField("Description, item 1", "Fictional out-of-period work");
    await app.setField("Quantity, item 1", "1");
    await app.setField("Unit price, item 1", "1000");

    await app.click("button", "Issue invoice");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "issue confirmation",
    );
    await app.click("[role=dialog] button", "Issue invoice");

    // The invoice exists as a draft and explains itself on its own page.
    await app.waitFor("location.hash.startsWith('#/sales/')", "invoice record");
    await app.waitFor(
      "/accounting period/i.test(document.querySelector('#workspace')?.innerText ?? '')",
      "period guidance",
    );
    const shown = await app.text("#workspace");
    assert.match(
      shown,
      /no open accounting period covering its invoice date/i,
      "plain-language reason",
    );
    assert.match(shown, /Invoice date/i, "the date in question is named");
    assert.match(shown, /Draft/, "the invoice is still a draft");
    assert.doesNotMatch(
      shown,
      /ACCOUNTING_PERIOD|422|posting engine/,
      "no raw code or internals",
    );
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Go to accounting periods')",
      ),
      true,
      "a way to fix the period is offered",
    );
    await app.shot("forms-09-period-refusal");

    // The offered route actually goes to the approved periods workspace.
    await app.click("button", "Go to accounting periods");
    await app.waitFor(
      "location.hash === '#/periods'",
      "accounting periods workspace",
    );
    await app.audit("period guidance");
  } finally {
    await app.close();
  }
}

// ---- Customer document delivery ------------------------------------------------
/**
 * Print, download and send, for an issued invoice and the receipt for a payment
 * against it. Delivery must change nothing in the books.
 */
async function scenarioDocuments() {
  const app = await open();
  try {
    await app.signIn();
    await app.go("#/sales", REGISTER_READY);
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length >= 1",
      "an invoice exists",
    );
    await app.click("tr[data-row] td", "INV-");
    await app.waitFor("location.hash.startsWith('#/sales/')", "invoice record");

    // The three delivery actions are discoverable on the document itself.
    const actions = await app.evaluate(
      "JSON.stringify([...document.querySelectorAll('#workspace button')].map((b) => b.textContent.trim()))",
    );
    for (const label of ["Print", "Download PDF", "Send"])
      assert.match(
        actions,
        new RegExp(label),
        `${label} is offered: ${actions}`,
      );
    await app.shot("forms-11-invoice-delivery");

    // The document the service would send: authoritative, and branded.
    const document = JSON.parse(
      await app.evaluate(`(async () => {
        const id = location.hash.split('/')[2];
        const r = await window.accountant.documents.get({ kind: 'invoice', id });
        return JSON.stringify(r);
      })()`),
    );
    assert.equal(document.ok, true, "the invoice document loads");
    assert.match(document.data.number, /^INV-[0-9]{5}$/);
    assert.equal(document.data.fileName, `Invoice-${document.data.number}.pdf`);
    assert(document.data.company.name, "the company's own name is on it");
    assert(document.data.lines.length >= 1, "the invoice's own lines");

    // Sending goes through the service, which emails the rendered PDF.
    const sent = JSON.parse(
      await app.evaluate(`(async () => {
        const id = location.hash.split('/')[2];
        const r = await window.accountant.documents.send({
          document: { kind: 'invoice', id },
          to: 'billing@fictional-customer.test',
          subject: 'Invoice from the tour',
          message: 'Please find your invoice attached.',
        });
        return JSON.stringify(r);
      })()`),
    );
    assert.equal(
      sent.ok,
      true,
      `the invoice was sent: ${JSON.stringify(sent)}`,
    );
    assert.equal(sent.data.status, "sent");

    // A receipt is its own document, reachable where the payment is shown.
    const receipt = JSON.parse(
      await app.evaluate(`(async () => {
        const id = location.hash.split('/')[2];
        const inv = await window.accountant.ledger.documents.get({ kind: 'invoice', id });
        const paymentId = inv.ok && inv.data.allocations[0] && inv.data.allocations[0].paymentId;
        if (!paymentId) return JSON.stringify({ ok: false, error: 'no payment on this invoice' });
        const r = await window.accountant.documents.get({ kind: 'receipt', id: paymentId });
        return JSON.stringify(r);
      })()`),
    );
    assert.equal(
      receipt.ok,
      true,
      `the receipt document loads: ${JSON.stringify(receipt)}`,
    );
    assert.equal(
      receipt.data.kind,
      "receipt",
      "a receipt is not a renamed invoice",
    );
    assert.match(receipt.data.number, /^RCT-[0-9]{5}$/);
    assert.equal(receipt.data.fileName, `Receipt-${receipt.data.number}.pdf`);
    assert(
      receipt.data.allocations.length >= 1,
      "it says which invoice it paid",
    );

    // And none of that touched the books.
    await app.go("#/trial-balance", "!!document.querySelector('main h1')");
    assert.doesNotMatch(
      await app.text("#workspace"),
      /not balanced|out of balance/i,
      "books unchanged",
    );
    await app.audit("document delivery");
  } finally {
    await app.close();
  }
}

// ---- Unsaved work and window sizes ---------------------------------------------
/**
 * Leaving a form with unsaved work asks first, and the shell holds its shape at
 * every supported desktop width.
 */
async function scenarioGuards() {
  const app = await open();
  try {
    await app.signIn();
    await app.go("#/sales", REGISTER_READY);
    await app.click("button", "New invoice");
    await app.waitFor(FORM_READY, "invoice form");
    await app.setField("Description, item 1", "Work that was never saved");
    await pause(200);

    // Leaving asks before discarding. The form's own Cancel is used rather than
    // the sidebar, which carries the same word and comes first in the document.
    await app.click("button", "Cancel");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "unsaved guard",
    );
    assert.match(
      await app.text("[role=dialog]"),
      /Discard|unsaved|lost/i,
      "it says what is at stake",
    );
    await app.shot("forms-12-unsaved-guard");
    const keep = await app.evaluate(
      "JSON.stringify([...document.querySelectorAll('[role=dialog] button')].map((b) => b.textContent.trim()))",
    );
    assert.match(keep, /Cancel|Keep/, `the dialog offers a way back: ${keep}`);
  } finally {
    await app.close();
  }

  // The shell holds its shape at every supported desktop width.
  for (const size of ["1440x900", "1920x1080"]) {
    const sized = await launch(size);
    try {
      const measured = await sized.overflow();
      assert.equal(
        measured.document,
        false,
        `${size}: the page does not scroll sideways`,
      );
      assert.equal(
        measured.workspace,
        false,
        `${size}: the workspace does not scroll sideways`,
      );
      console.log(
        `${size}: viewport ${measured.viewport.width}x${measured.viewport.height} ok`,
      );
    } finally {
      await sized.close();
    }
  }
}

(async () => {
  // A disposable database, fresh for every run.
  await harness.reset();
  await startApi();
  const bootstrap = await json("/auth/bootstrap", {
    method: "POST",
    body: JSON.stringify({
      email: OWNER.email,
      password: OWNER.password,
      firstName: "Test",
      lastName: "Owner",
      organizationName: "Example Test Company",
      countryCode: "NG",
      currencyCode: "NGN",
    }),
  });
  assert.equal(
    bootstrap.status,
    201,
    `bootstrap: ${JSON.stringify(bootstrap.body).slice(0, 200)}`,
  );
  await seed();

  const steps = [
    [
      "dropdowns: the arrow itself opens every searchable selector",
      scenarioDropdowns,
    ],
    [
      "journal: form -> lines -> balance check -> draft -> post from the register",
      scenarioJournal,
    ],
    [
      "sales: tabular five-row invoice with discounts -> draft -> undiscounted issue",
      scenarioInvoice,
    ],
    [
      "receipts and expenses: allocation form, confirmation before posting",
      scenarioCash,
    ],
    [
      "accounting period refusal explains itself and offers a way out",
      scenarioPeriodRefusal,
    ],
    [
      "customer documents: print/download/send offered, authoritative, books unchanged",
      scenarioDocuments,
    ],
    ["unsaved-changes guard and window sizes", scenarioGuards],
  ];
  for (const [name, run] of steps) {
    await run();
    console.log("ok -", name);
  }
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    stopApi();
    fs.rmSync(profile, { recursive: true, force: true });
  });
