// Development-only runtime verification of the Phase 4 master-data workspaces
// against a real, unmodified accountant-api instance on a disposable database
// (phase3-test-api.cjs). Every normal workflow runs through the desktop UI
// with real keyboard/mouse input; SQL is used only to seed a second company
// and the API only to issue an invitation (test-operator actions). Fictional
// data only. Exits non-zero on failure.
//
//   node scripts/master-data-tour-electron.cjs
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { launch } = require("./lab-tour-electron.cjs");
const harness = require("./phase3-test-api.cjs");

const API = `http://127.0.0.1:${harness.TEST_PORT}/api/v1`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-phase4-"));
const OWNER = {
  email: "owner@example.test",
  password: "correct horse battery staple",
};
const AUDITOR = {
  email: "auditor@example.test",
  password: "read only passphrase",
  first: "Sample",
  last: "Auditor",
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

let api = null;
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
async function stopApi() {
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
      ...(init.headers ?? {}),
    },
  });
  return { status: response.status, body: await response.json() };
}

async function open(size = "1366x768") {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const app = await launch(size);
  const waitFor = async (expression, label, tries = 100) => {
    for (let n = 0; n < tries; n++) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    throw new Error(
      "Timed out waiting for " +
        label +
        "\n" +
        (await app.evaluate("document.body.innerText")).slice(0, 800),
    );
  };
  const setField = async (labelText, value, scope = "") => {
    const found = await app.evaluate(`(() => {
      const root = ${scope ? `document.querySelector(${JSON.stringify(scope)})` : "document"};
      const label = [...root.querySelectorAll('label')].find((l) => l.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
      if (!label || !label.control) return false; label.control.focus(); return true; })()`);
    assert(found, `field ${labelText}`);
    await app.selectAll();
    await app.key("Backspace");
    if (value) await app.typeText(value);
  };
  const selectOption = async (labelText, value, scope = "[role=dialog]") => {
    const ok = await app.evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(scope)}) ?? document;
      const label = [...root.querySelectorAll('label')].find((l) => l.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
      const select = label && label.control; if (!select) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(select, ${JSON.stringify(value)}); select.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert(ok, `select ${labelText}`);
    await pause(60);
  };
  /**
   * Opens a top-bar menu, then its destination, the way a person would.
   * Settings destinations live in the company and account menu.
   */
  const navigateTo = async (sectionLabel, childLabel) => {
    const menu =
      sectionLabel === "Settings" ? "Company and account menu" : sectionLabel;
    const menuOpen = `!!document.querySelector('[role=menu][aria-label=${JSON.stringify(menu)}]')`;
    if (!(await app.evaluate(menuOpen))) {
      if (sectionLabel === "Settings")
        await app.click('button[aria-haspopup=menu][aria-label$="Account menu"]');
      else await app.click("nav[aria-label=Primary] > button", sectionLabel);
      await waitFor(menuOpen, `${sectionLabel} menu`);
    }
    await app.click(
      `[role=menu][aria-label=${JSON.stringify(menu)}] [role=menuitem]`,
      childLabel,
    );
    await waitFor(`!(${menuOpen})`, `${sectionLabel} menu closed`);
    await pause(150);
  };
  const go = async (hash, ready) => {
    await app.evaluate(`location.hash = ${JSON.stringify(hash)}`);
    await waitFor(ready, hash);
  };
  const submit = () => app.click("[role=dialog] button[type=submit]");
  const noDialog = () =>
    waitFor("!document.querySelector('[role=dialog]')", "dialog closed");
  const rowsText = () =>
    app.evaluate(
      "[...document.querySelectorAll('tr[data-row]')].map((r) => r.textContent)",
    );
  const recordTitle = () => app.text("main h1");
  const detail = (label) =>
    app.evaluate(
      `(() => { const row = [...document.querySelectorAll('.detail-list__row')].find((r) => r.querySelector('dt').textContent === ${JSON.stringify(label)}); return row ? row.querySelector('dd').textContent : null; })()`,
    );
  const signIn = async (user) => {
    await waitFor(
      "!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')",
      "app ready",
    );
    if (
      await app.evaluate("!!document.querySelector('nav[aria-label=Primary]')")
    )
      return;
    await setField("Email", user.email);
    await setField("Password", user.password);
    await app.key("Enter");
    await waitFor(
      "!!document.querySelector('nav[aria-label=Primary]')",
      "signed in",
    );
  };
  const signOut = async () => {
    await app.click("button.topbar__user");
    await pause(120);
    await app.click("[role=menuitem]", "Sign out");
    await waitFor("!!document.querySelector('#identity-title')", "signed out");
  };
  const auditIds = async (label) => {
    const text = await app.evaluate(
      "document.querySelector('#workspace')?.innerText ?? ''",
    );
    const inputs = await app.evaluate(
      "[...document.querySelectorAll('#workspace input, #workspace textarea, [role=dialog] input')].map((i) => i.value).join(' ')",
    );
    assert.equal(
      UUID.test(text),
      false,
      `visible id leaked in ${label}: ${text.match(UUID)?.[0]}`,
    );
    assert.equal(UUID.test(inputs), false, `id in an input in ${label}`);
  };
  return {
    ...app,
    waitFor,
    setField,
    selectOption,
    go,
    navigateTo,
    submit,
    noDialog,
    rowsText,
    recordTitle,
    detail,
    signIn,
    signOut,
    auditIds,
  };
}

const LIST_READY =
  "!!document.querySelector('table[role=grid]') && !document.querySelector('[aria-busy=true]')";

async function scenarioCustomers() {
  const app = await open();
  try {
    await app.signIn(OWNER);
    assert.equal(
      await app.evaluate(
        "document.querySelector('.topbar__company')?.textContent",
      ),
      "Example Test Company",
    );
    await app.navigateTo("Sales", "Customers");
    await app.waitFor(LIST_READY, "customers list");
    assert.match(
      await app.evaluate("document.body.innerText"),
      /No customers yet/,
    );
    await app.shot("p4-customers-01-empty");

    // Create through the dialog; validation first.
    await app.click("button", "New customer");
    await app.waitFor("!!document.querySelector('[role=dialog]')", "dialog");
    assert.match(
      (await app.active()).label,
      /field-/,
      "focus on the first field",
    );
    await app.submit();
    await pause(120);
    // The code is a system identifier now: only a name is asked for.
    assert.deepEqual(
      await app.evaluate(
        "[...document.querySelectorAll('[role=dialog] .field__error')].map((e) => e.textContent)",
      ),
      ["Enter a name."],
    );
    // This company still supplies its own code, so the rest of the tour is unchanged.
    await app.setField("Customer code", "CUST-001", "[role=dialog]");
    await app.setField("Name", "Fictional Trading Co", "[role=dialog]");
    await app.setField(
      "Email",
      "accounts@fictional-trading.test",
      "[role=dialog]",
    );
    await app.setField("Phone", "0800 000 0001", "[role=dialog]");
    await app.setField("Billing address", "1 Example Street", "[role=dialog]");
    await app.shot("p4-customers-02-create");
    // Enter submits from a single-line field (the address is a textarea).
    await app.setField(
      "Tax identification number",
      "TIN-0001",
      "[role=dialog]",
    );
    await app.key("Enter");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Fictional Trading Co'",
      "record opened after create",
    );
    assert.equal(await app.detail("Code"), "CUST-001");
    assert.equal(await app.detail("Email"), "accounts@fictional-trading.test");
    assert.equal(await app.detail("Status"), "Active");
    await app.auditIds("customer record");
    await app.shot("p4-customers-03-record");

    // Edit and save.
    await app.click("button", "Edit");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "edit dialog",
    );
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('[role=dialog] input')].find((i) => i.value === 'CUST-001')?.disabled",
      ),
      true,
      "code is not editable",
    );
    await app.setField("Phone", "0800 000 0002", "[role=dialog]");
    await app.submit();
    await app.noDialog();
    await app.waitFor(
      "[...document.querySelectorAll('.detail-list__row dd')].some((d) => d.textContent === '0800 000 0002')",
      "phone updated",
    );
    // Back to the list: the record is there; search finds it.
    await app.click("button", "Customers");
    await app.waitFor(LIST_READY, "list");
    assert.match(
      (await app.rowsText()).join("|"),
      /Fictional Trading Co.*CUST-001/,
    );
    await app.click("button", "New customer");
    await app.setField("Customer code", "CUST-001", "[role=dialog]");
    await app.setField("Name", "Duplicate Code Co", "[role=dialog]");
    await app.submit();
    await app.waitFor(
      "!!document.querySelector('[role=dialog] .field__error')",
      "conflict",
    );
    assert.equal(
      await app.evaluate(
        "document.querySelector('[role=dialog] .field__error').textContent",
      ),
      "A customer with this code already exists.",
    );
    await app.setField("Customer code", "CUST-002", "[role=dialog]");
    await app.setField("Name", "Another Fictional Ltd", "[role=dialog]");
    await app.submit();
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Another Fictional Ltd'",
      "second record",
    );
    await app.click("button", "Customers");
    await app.waitFor(LIST_READY, "list");
    assert.equal((await app.rowsText()).length, 2);
    // Search (server-side) then clear.
    await app.evaluate("document.querySelector('input[type=search]').focus()");
    await app.typeText("trading");
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 1",
      "search narrows",
    );
    assert.match((await app.rowsText())[0], /Fictional Trading Co/);
    await app.shot("p4-customers-04-search");
    await app.key("Escape");
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 2",
      "search cleared",
    );
    // Sort by code descending via the header, then keyboard open.
    await app.click("button.table__sort", "Code");
    await app.click("button.table__sort", "Code");
    assert.match((await app.rowsText())[0], /CUST-002/);
    // Sorted by code descending: row 0 = CUST-002, row 1 = CUST-001.
    // A single click opens the record it was aimed at -- no double-click, no
    // hunting for a View link.
    await app.click("tr[data-row] td", "Another Fictional Ltd");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Another Fictional Ltd'",
      "opened with one click",
    );
    await app.click("button", "Customers");
    await app.waitFor(LIST_READY, "back on the list");
    await app.click("button.table__sort", "Code");
    await app.click("button.table__sort", "Code");
    // The other row opens the same way. (Arrow/Enter keyboard selection is
    // covered exhaustively in tests/table-tabs-dialog.test.tsx.)
    await app.click("tr[data-row] td", "Fictional Trading Co");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Fictional Trading Co'",
      "second record opened with one click",
    );
    // Deactivate / reactivate through the confirmation dialog.
    await app.click("button", "Deactivate");
    await app.waitFor("!!document.querySelector('[role=dialog]')", "confirm");
    await app.click("[role=dialog] button", "Deactivate");
    await app.waitFor(
      "[...document.querySelectorAll('[data-tone]')].some((b) => b.textContent.trim() === 'Inactive')",
      "inactive",
    );
    await app.click("button", "Customers");
    await app.waitFor(LIST_READY, "list");
    assert.equal(
      (await app.rowsText()).length,
      1,
      "inactive hidden from the default list",
    );
    await app.selectOption("Status", "all", "#workspace");
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 2",
      "all statuses",
    );
    await app.click("tr[data-row] td", "Fictional Trading Co", 2);
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Fictional Trading Co'",
      "opened by double-click",
    );
    await app.click("button", "Reactivate");
    await app.click("[role=dialog] button", "Reactivate");
    await app.waitFor(
      "[...document.querySelectorAll('[data-tone]')].some((b) => b.textContent.trim() === 'Active')",
      "active again",
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
  // Restart: the records persist and reopen.
  const again = await open();
  try {
    await again.signIn(OWNER);
    await again.go("#/customers", LIST_READY);
    assert.equal(
      (await again.rowsText()).length,
      2,
      "search/filter context remembered in memory only; fresh list after restart",
    );
    await again.evaluate(
      "document.querySelector('input[type=search]').focus()",
    );
    await again.typeText("another");
    await again.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 1",
      "search after restart",
    );
    await again.click("tr[data-row] td", "Another Fictional Ltd", 2);
    await again.waitFor(
      "document.querySelector('main h1')?.textContent === 'Another Fictional Ltd'",
      "reopened after restart",
    );
    assert.equal(await again.detail("Code"), "CUST-002");
  } finally {
    await again.close();
  }
}

async function scenarioSuppliers() {
  const app = await open();
  try {
    await app.signIn(OWNER);
    await app.navigateTo("Purchases", "Suppliers");
    await app.waitFor(LIST_READY, "suppliers");
    await app.click("button", "New supplier");
    await app.setField("Supplier code", "SUP-001", "[role=dialog]");
    await app.setField("Name", "Fictional Supplies Ltd", "[role=dialog]");
    await app.setField("Address", "2 Sample Road", "[role=dialog]");
    await app.submit();
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Fictional Supplies Ltd'",
      "supplier record",
    );
    assert.equal(await app.detail("Address"), "2 Sample Road");
    await app.click("button", "Edit");
    await app.setField(
      "Email",
      "orders@fictional-supplies.test",
      "[role=dialog]",
    );
    await app.submit();
    await app.noDialog();
    await app.waitFor(
      "[...document.querySelectorAll('.detail-list__row dd')].some((d) => d.textContent === 'orders@fictional-supplies.test')",
      "supplier email saved",
    );
    await app.shot("p4-suppliers-01-record");
    await app.click("button", "Suppliers");
    await app.waitFor(LIST_READY, "list");
    await app.evaluate("document.querySelector('input[type=search]').focus()");
    await app.typeText("supplies");
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 1",
      "supplier found",
    );
    await app.auditIds("suppliers list");
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

/**
 * The chart of accounts, grouped by type within each class, then a bank account
 * linked to one of its ledger accounts.
 *
 * Test-operator setup through the API: one accounting period for the current
 * month and one posted journal, so the group subtotals are checked against
 * real, non-zero balances, including a contra account (accumulated
 * depreciation, a credit balance inside Fixed asset). Everything a person does
 * runs through the desktop UI.
 */
async function scenarioAccountsAndBanks() {
  const login = await json("/auth/login", {
    method: "POST",
    body: JSON.stringify(OWNER),
  });
  assert.equal(login.status, 200, "operator sign-in");
  const token = login.body.data.token;
  const organizationId = login.body.data.organizations[0].id;
  const authed = (pathname, init = {}) =>
    json(pathname, {
      ...init,
      headers: { authorization: `Bearer ${token}` },
    });
  const chart = await authed(
    `/accounts?organizationId=${organizationId}&limit=500`,
  );
  assert.equal(chart.status, 200, "chart listed");
  const byName = (name) => {
    const found = chart.body.data.accounts.find((a) => a.name === name);
    assert(found, `starter account ${name}`);
    return found.id;
  };
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const day = `${month}-01`;
  const period = await authed("/accounting-periods", {
    method: "POST",
    body: JSON.stringify({
      organizationId,
      name: "Tour month",
      startDate: day,
      endDate: `${month}-${String(lastDay).padStart(2, "0")}`,
    }),
  });
  assert.equal(period.status, 201, `period: ${JSON.stringify(period.body)}`);
  const line = (name, debit, credit) => ({
    accountId: byName(name),
    debit,
    credit,
  });
  const journal = await authed("/journals", {
    method: "POST",
    body: JSON.stringify({
      organizationId,
      requestId: randomUUID(),
      transactionDate: day,
      postingDate: day,
      description: "Tour opening position",
      reference: "TOUR-OPEN",
      lines: [
        line("Main Bank", "1000.50", "0"),
        line("Cash", "99.50", "0"),
        line("Property & Equipment", "5000.00", "0"),
        line("Accumulated Depreciation", "0", "1200.00"),
        line("Owner's Capital", "0", "3900.00"),
        line("Loans Payable", "0", "1000.00"),
      ],
    }),
  });
  assert.equal(journal.status, 201, `journal: ${JSON.stringify(journal.body)}`);
  const posted = await authed(`/journals/${journal.body.data.journalId}/post`, {
    method: "POST",
    body: JSON.stringify({ organizationId }),
  });
  assert.equal(posted.status, 200, `post: ${JSON.stringify(posted.body)}`);
  const codes = chart.body.data.accounts.map((a) => a.code);

  const app = await open("1440x900");
  try {
    await app.signIn(OWNER);
    await app.navigateTo("Accounting", "Chart of Accounts");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Chart of accounts'",
      "chart of accounts",
    );
    await app.click("[role=tab]", "Assets");
    const GRID = "[role=grid][aria-label='Assets accounts']";
    const groupsReady = (grid) =>
      `!!document.querySelector(${JSON.stringify(grid)}) && !document.querySelector('[aria-busy=true]') && document.querySelectorAll(${JSON.stringify(grid + " .table__group-row")}).length > 0 && ![...document.querySelectorAll(${JSON.stringify(grid + " .table__group-summary")})].some((c) => c.textContent === '…')`;
    await app.waitFor(groupsReady(GRID), "grouped assets");
    /** What the grouped table shows, in screen order. */
    const layout = (grid) =>
      app.evaluate(`(() => {
        const out = { sections: [], groups: [] };
        let group = null;
        for (const tr of document.querySelectorAll(${JSON.stringify(grid + " tbody tr")})) {
          if (tr.classList.contains('table__section-row')) out.sections.push(tr.textContent);
          else if (tr.classList.contains('table__group-row')) {
            group = {
              id: tr.dataset.group,
              name: tr.querySelector('.table__group-name').textContent,
              count: Number(tr.querySelector('.table__group-count').textContent),
              subtotal: tr.querySelector('.table__group-summary')?.textContent ?? null,
              rows: [],
            };
            out.groups.push(group);
          } else if (tr.dataset.row && group)
            group.rows.push([...tr.cells].map((c) => c.textContent));
        }
        return out;
      })()`);
    const cents = (text) => {
      const negative = /^\(.*\)$/.test(text);
      const value = Math.round(Number(text.replace(/[(),]/g, "")) * 100);
      return negative ? -value : value;
    };
    const checkSubtotals = (shown) => {
      for (const group of shown.groups) {
        assert.equal(group.count, group.rows.length, `${group.name} count`);
        if (!group.rows.length) {
          assert.equal(group.subtotal, null, `${group.name} has no subtotal`);
          continue;
        }
        assert.equal(
          cents(group.subtotal),
          group.rows.reduce((total, row) => total + cents(row[1]), 0),
          `${group.name} subtotal adds its rows`,
        );
      }
    };

    const assets = await layout(GRID);
    assert.deepEqual(assets.sections, ["Current assets", "Non-current assets"]);
    assert.deepEqual(
      assets.groups.map((g) => g.name),
      [
        "Cash",
        "Bank",
        "Accounts receivable",
        "Inventory",
        "Other current asset",
        "Fixed asset",
      ],
    );
    const group = (shown, id) => shown.groups.find((g) => g.id === id);
    assert.equal(group(assets, "cash").subtotal, "99.50");
    assert.equal(group(assets, "bank").subtotal, "1,000.50");
    assert.deepEqual(group(assets, "fixed_asset").rows, [
      ["Accumulated Depreciation", "(1,200.00)"],
      ["Property & Equipment", "5,000.00"],
    ]);
    assert.equal(group(assets, "fixed_asset").subtotal, "3,800.00");
    checkSubtotals(assets);
    // The class total still comes from the balance sheet, and agrees.
    await app.waitFor(
      `[...document.querySelectorAll(${JSON.stringify(GRID + " tfoot")})].some((f) => f.textContent.includes('Total Assets') && f.textContent.includes('4,900.00'))`,
      "Total Assets from the balance sheet",
    );
    const tableText = await app.evaluate(
      `document.querySelector(${JSON.stringify(GRID)}).innerText`,
    );
    for (const code of codes)
      assert(!tableText.includes(code), `account code ${code} is not shown`);
    await app.auditIds("grouped chart");
    await app.shot("p4-accounts-01-grouped-assets");

    // Add an account from its type's heading: the type is already chosen.
    await app.click("button", "Add inventory account");
    await app.waitFor(
      "document.querySelector('[role=dialog]')?.innerText.includes('New account')",
      "new account dialog",
    );
    const chosen = await app.evaluate(`(() => {
      const select = (text) => [...document.querySelectorAll('[role=dialog] label')].find((l) => l.textContent.replace('*', '').trim() === text)?.control?.value;
      return { category: select('Category'), type: select('Type') };
    })()`);
    assert.deepEqual(chosen, { category: "asset", type: "inventory" });
    await app.setField("Account name", "Tour Stock Room");
    await app.shot("p4-accounts-02-add-from-group");
    await app.click("[role=dialog] button", "Create account");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Tour Stock Room'",
      "new account record",
    );
    await app.click("button", "Chart of accounts");
    await app.waitFor(groupsReady(GRID), "chart again");
    assert.deepEqual(
      group(await layout(GRID), "inventory").rows.map((r) => r[0]),
      ["Inventory", "Tour Stock Room"],
      "listed under its type",
    );

    // Searching shows only matching types, and nothing to add.
    await app.evaluate("document.querySelector('input[type=search]').focus()");
    await app.typeText("stock");
    await app.waitFor(
      `document.querySelectorAll(${JSON.stringify(GRID + " tr[data-row]")}).length === 1`,
      "search",
    );
    const found = await layout(GRID);
    assert.deepEqual(found.groups.map((g) => g.name), ["Inventory"]);
    assert.equal(
      await app.evaluate(
        `document.querySelectorAll(${JSON.stringify(GRID + " .table__group-actions button")}).length`,
      ),
      0,
    );
    await app.key("Escape");
    await app.waitFor(groupsReady(GRID), "search cleared");

    // Arrow keys walk the accounts in the order shown; Enter opens one.
    await app.focus(`${GRID} tr[data-row]`);
    await app.key("ArrowDown");
    assert.match(
      await app.evaluate("document.activeElement.textContent"),
      /^Main Bank/,
    );
    await app.key("Enter");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Main Bank'",
      "opened from the keyboard",
    );
    await app.click("button", "Chart of accounts");
    await app.waitFor(groupsReady(GRID), "back on the chart");

    // Liabilities read Current / Non-current too.
    await app.click("[role=tab]", "Liabilities");
    const LIABILITIES = "[role=grid][aria-label='Liabilities accounts']";
    await app.waitFor(groupsReady(LIABILITIES), "grouped liabilities");
    const liabilities = await layout(LIABILITIES);
    assert.deepEqual(liabilities.sections, [
      "Current liabilities",
      "Non-current liabilities",
    ]);
    assert.equal(group(liabilities, "long_term_liability").subtotal, "1,000.00");
    checkSubtotals(liabilities);
    await app.shot("p4-accounts-03-grouped-liabilities");

    // A bank account linked to the seeded Main Bank ledger account.
    await app.navigateTo("Banking", "Bank Accounts");
    await app.waitFor(LIST_READY, "bank accounts");
    await app.click("button", "New bank account");
    await app.waitFor(
      "!!document.querySelector('[role=dialog] form')",
      "bank form",
    );
    await app.setField("Account name", "Main operating account", "[role=dialog]");
    await app.setField("Bank", "Fictional Bank", "[role=dialog]");
    await app.setField("Account number", "0011223344", "[role=dialog]");
    await app.evaluate(
      "[...document.querySelectorAll('[role=dialog] label')].find((l) => l.textContent.startsWith('Ledger account')).control.focus()",
    );
    await app.typeText("main bank");
    await pause(80);
    await app.key("Enter");
    await app.shot("p4-banks-01-create");
    await app.submit();
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Main operating account'",
      "bank record",
    );
    assert.equal(
      await app.detail("Account number"),
      "****3344",
      "number masked by the API",
    );
    await app.waitFor(
      "[...document.querySelectorAll('.detail-list__row dd')].some((d) => d.textContent.includes('Main Bank'))",
      "ledger resolved",
    );
    await app.auditIds("bank account record");
    await app.click("button", "Bank accounts");
    await app.waitFor(LIST_READY, "list");
    assert.match(
      (await app.rowsText())[0],
      /Main operating account.*Fictional Bank.*\*\*\*\*3344.*Main Bank/,
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function scenarioPeriods() {
  const app = await open();
  try {
    await app.signIn(OWNER);
    await app.navigateTo("Accounting", "Accounting Periods");
    await app.waitFor(LIST_READY, "periods");
    const create = async (name, start, end) => {
      await app.click("button", "New period");
      await app.waitFor("!!document.querySelector('[role=dialog]')", "dialog");
      await app.setField("Period name", name, "[role=dialog]");
      await app.evaluate(
        "[...document.querySelectorAll('[role=dialog] label')].find((l) => l.textContent.startsWith('Start date')).control.focus()",
      );
      await app.typeText(start);
      await app.evaluate(
        "[...document.querySelectorAll('[role=dialog] label')].find((l) => l.textContent.startsWith('End date')).control.focus()",
      );
      await app.typeText(end);
      await app.submit();
    };
    // Validation: end before start.
    await create("Broken period", "01092026", "01082026");
    await app.waitFor(
      "!!document.querySelector('[role=dialog] .field__error')",
      "date validation",
    );
    assert.equal(
      await app.evaluate(
        "document.querySelector('[role=dialog] .field__error').textContent",
      ),
      "End date must be on or after the start date.",
    );
    await app.click("[role=dialog] button", "Cancel");
    await app.noDialog();
    await create("August 2026", "01082026", "31082026");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'August 2026'",
      "period record",
    );
    assert.equal(await app.detail("Status"), "Open");
    assert.equal(
      await app.evaluate("document.body.innerText.includes('Close period')"),
      false,
      "no period-close actions",
    );
    await app.click("button", "Accounting periods");
    await app.waitFor(LIST_READY, "list");
    await create("September 2026", "01092026", "30092026");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'September 2026'",
      "second period",
    );
    await app.click("button", "Accounting periods");
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 2",
      "two periods",
    );
    const rows = await app.rowsText();
    assert.match(rows[0], /September 2026/, "newest first");
    assert.match(rows[1], /August 2026/);
    await app.shot("p4-periods-01-list");
    await app.auditIds("periods list");
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function scenarioOrganizationIsolation() {
  const [{ id: ownerId }] = await harness.sql(
    "SELECT id FROM users WHERE email = $1",
    [OWNER.email],
  );
  const [{ id: orgB }] = await harness.sql(
    "INSERT INTO organizations(name, country_code, currency_code) VALUES ('Second Test Company', 'NG', 'NGN') RETURNING id",
  );
  await harness.sql(
    "INSERT INTO organization_privacy_settings(organization_id) VALUES ($1)",
    [orgB],
  );
  await harness.sql(
    "INSERT INTO organization_members(organization_id, user_id, role) VALUES ($1, $2, 'admin')",
    [orgB, ownerId],
  );
  const app = await open();
  try {
    await app.signIn(OWNER);
    await app.evaluate("window.accountant.identity.refresh()");
    await app.waitFor(
      "!!document.querySelector('.topbar__company-switch')",
      "switcher",
    );
    await app.go("#/customers", LIST_READY);
    assert.equal((await app.rowsText()).length, 2, "company A customers");
    // Each company is seeded with its own starter chart, so what proves
    // isolation is that A's own accounts come back, not that B has none.
    await app.go("#/accounts", LIST_READY);
    const accountsInA = (await app.rowsText()).length;
    assert(accountsInA > 0, "company A has its own chart of accounts");
    await app.go("#/customers", LIST_READY);
    // Switch to B: A's rows must disappear, B is empty.
    await app.click("button.topbar__company-switch");
    await pause(120);
    await app.click("[role=menuitemradio]", "Second Test Company");
    await app.waitFor(
      "document.querySelector('.topbar__company')?.textContent === 'Second Test Company' && " +
        LIST_READY,
      "switched",
    );
    assert.equal((await app.rowsText()).length, 0, "no leakage into company B");
    assert.match(
      await app.evaluate("document.body.innerText"),
      /No customers yet/,
    );
    await app.click("button", "New customer");
    await app.setField("Customer code", "B-001", "[role=dialog]");
    await app.setField("Name", "Company B Customer", "[role=dialog]");
    await app.submit();
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Company B Customer'",
      "B record",
    );
    await app.click("button", "Customers");
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 1",
      "B list",
    );
    await app.shot("p4-org-01-company-b");
    // Accounts are isolated too. Note that only the bootstrap organization is
    // seeded with a starter chart, so a company created afterwards starts with
    // none -- which is what makes A's rows obviously absent here.
    await app.go("#/accounts", LIST_READY);
    assert.equal(
      (await app.rowsText()).length,
      0,
      "no accounts leak into company B",
    );
    await app.go("#/customers", LIST_READY);
    // Back to A.
    await app.click("button.topbar__company-switch");
    await pause(120);
    await app.click("[role=menuitemradio]", "Example Test Company");
    await app.waitFor(
      "document.querySelector('.topbar__company')?.textContent === 'Example Test Company' && " +
        LIST_READY,
      "back to A",
    );
    await app.go("#/accounts", LIST_READY);
    assert.equal(
      (await app.rowsText()).length,
      accountsInA,
      "A's own accounts reload",
    );
    await app.go("#/customers", LIST_READY);
    const rows = await app.rowsText();
    assert.equal(rows.length, 2);
    assert.equal(
      rows.some((r) => r.includes("Company B Customer")),
      false,
      "B customer not visible in A",
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function scenarioPermissions() {
  // Test operator: the owner invites a view-only auditor through the API.
  const login = await json("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: OWNER.email, password: OWNER.password }),
  });
  const token = login.body.data.token;
  const [orgA] = await harness.sql(
    "SELECT id FROM organizations WHERE name = 'Example Test Company'",
  );
  const invitation = await json("/organization/invitations", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({
      organizationId: orgA.id,
      email: AUDITOR.email,
      role: "auditor",
    }),
  });
  assert.equal(invitation.status, 201);
  const app = await open();
  try {
    await app.signIn(OWNER);
    await app.signOut();
    await app.click("[role=tab]", "Accept invitation");
    await app.setField("Invitation code", invitation.body.data.token);
    await app.setField("First name", AUDITOR.first);
    await app.setField("Last name", AUDITOR.last);
    await app.setField("Password", AUDITOR.password);
    await app.setField("Confirm password", AUDITOR.password);
    await app.click("button[type=submit]");
    await app.waitFor(
      "document.querySelector('[role=tab][aria-selected=true]')?.textContent === 'Sign in'",
      "accepted",
    );
    await app.setField("Email", AUDITOR.email);
    await app.setField("Password", AUDITOR.password);
    await app.key("Enter");
    await app.waitFor(
      "!!document.querySelector('nav[aria-label=Primary]')",
      "auditor shell",
    );
    await app.go("#/customers", LIST_READY);
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('button')].some((b) => b.textContent.includes('New customer'))",
      ),
      false,
      "no create for a viewer",
    );
    assert.equal((await app.rowsText()).length, 2, "viewer can list");
    await app.click("tr[data-row] td", "Fictional Trading Co", 2);
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Fictional Trading Co'",
      "viewer opens a record",
    );
    assert.equal(
      await app.evaluate("!!document.querySelector('[role=toolbar]')"),
      false,
      "read-only record",
    );
    assert.match(
      await app.evaluate(
        "document.querySelector('.record-header__meta')?.textContent",
      ),
      /Read-only/,
    );
    await app.shot("p4-permissions-01-read-only");
    // Server authority: a direct bridge call is refused with 403 and the session stays.
    const result = await app.evaluate(
      "window.accountant.customers.create({ customerCode: 'X-1', name: 'Should fail' })",
    );
    assert.equal(result.ok, false);
    assert.equal(result.error.status, 403);
    assert.equal(
      (await app.evaluate("window.accountant.identity.getState()")).status,
      "authenticated",
      "403 keeps the session",
    );
    assert.equal(
      await app.evaluate("!!document.querySelector('nav[aria-label=Primary]')"),
      true,
    );
    await app.go("#/accounts", LIST_READY);
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('button')].some((b) => b.textContent.includes('New account'))",
      ),
      false,
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function scenarioSizes() {
  for (const size of ["1440x900", "1920x1080"]) {
    const app = await open(size);
    try {
      await app.signIn(OWNER);
      for (const [hash, name] of [
        ["#/customers", "customers"],
        ["#/accounts", "accounts"],
      ]) {
        await app.go(hash, LIST_READY);
        const overflow = await app.overflow();
        assert.equal(
          overflow.document,
          false,
          `${size} ${name} document overflow`,
        );
        assert.equal(
          overflow.workspace,
          false,
          `${size} ${name} workspace overflow`,
        );
        await app.shot(`p4-${name}-${size}`);
      }
      // Opening a chart row drills into that account's ledger (ERP navigation).
      // The chart is seeded, so the first row is used rather than an account
      // this tour happened to create.
      await app.go("#/accounts", LIST_READY);
      await app.click("tr[data-row] td");
      // Where a chart row leads is the chart workspace's own concern; what
      // matters here is that the record it opens holds its shape at this width.
      await app.waitFor(
        "location.hash !== '#/accounts'",
        "a record opened from the chart",
      );
      const overflow = await app.overflow();
      assert.equal(
        overflow.document || overflow.workspace,
        false,
        `${size} record overflow`,
      );
      await app.shot(`p4-record-${size}`);
      console.log(
        `${size}: viewport ${overflow.viewport.width}x${overflow.viewport.height} ok`,
      );
    } finally {
      await app.close();
    }
  }
}

(async () => {
  await harness.reset();
  await startApi();
  // Fresh company through the real API bootstrap (not SQL), then the tour.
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
  assert.equal(bootstrap.status, 201, "bootstrap");

  // ---- Settings: company identity and who may work here -------------------------
  async function scenarioSettings() {
    const app = await open();
    try {
      // An earlier scenario may have left a restricted session in this profile.
      await app.signOut();
      await app.signIn(OWNER);

      // ---- Company ---------------------------------------------------------
      await app.navigateTo("Settings", "Company");
      await app.waitFor(
        "document.querySelector('main h1')?.textContent === 'Company'",
        "company workspace",
      );
      await app.waitFor(
        "!!document.querySelector('#workspace textarea')",
        "address field",
      );
      const loadedName = await app.evaluate(
        "[...document.querySelectorAll('#workspace label')].find((l) => l.textContent.startsWith('Company name'))?.control?.value",
      );
      assert.match(
        String(loadedName),
        /Example Test Company/,
        "the real company name is loaded",
      );
      await app.auditIds("company settings");

      await app.setField("Company address", "12 Fictional Way, Ikoyi, Lagos");
      await app.setField("Registration number", "RC-000111");
      await app.click("button", "Save changes");
      await app.waitFor(
        "/Company details saved/.test(document.body.innerText)",
        "save confirmed",
      );
      await app.shot("p4-settings-01-company");

      // Leave, come back: it was persisted, not just echoed into the form.
      await app.go("#/", "!!document.querySelector('#workspace')");
      await app.go(
        "#/company",
        "!!document.querySelector('#workspace textarea')",
      );
      await app.waitFor(
        "document.querySelector('#workspace textarea').value.includes('12 Fictional Way')",
        "address persisted",
      );
      const reg = await app.evaluate(
        "[...document.querySelectorAll('#workspace label')].find((l) => l.textContent.startsWith('Registration number'))?.control?.value",
      );
      assert.match(String(reg), /RC-000111/, "registration number persisted");

      // ---- Users & access --------------------------------------------------
      await app.navigateTo("Settings", "Users & Access");
      await app.waitFor(
        "/Users & access/i.test(document.querySelector('main h1')?.textContent ?? '')",
        "users workspace",
      );
      await app.waitFor(
        "document.querySelectorAll('tr[data-row]').length >= 1",
        "members listed",
      );
      const members = await app.text("#workspace");
      assert.match(members, /owner@example\.test/, "the real member is listed");
      assert.match(members, /Owner/, "access is shown in business language");
      assert.doesNotMatch(
        members,
        /finance_manager|organization\.manage/,
        "no permission vocabulary on screen",
      );
      await app.auditIds("users and access");
      await app.shot("p4-settings-02-users-access");

      // Inviting is offered to an owner, and the dialog is real.
      await app.click("button", "Invite user");
      await app.waitFor(
        "!!document.querySelector('[role=dialog]')",
        "invite dialog",
      );
      assert.match(
        await app.text("[role=dialog]"),
        /Access/,
        "a role is chosen when inviting",
      );
      await app.key("Escape");
      await app.noDialog();
    } finally {
      await app.close();
    }
  }

  const steps = [
    [
      "customers: empty → create → record → edit → search → sort → keyboard open → deactivate/reactivate → restart",
      scenarioCustomers,
    ],
    ["suppliers: create → record → edit → search", scenarioSuppliers],
    [
      "accounting periods: validation → create → chronological → no close actions",
      scenarioPeriods,
    ],
    // After periods: its setup adds an accounting period of its own.
    [
      "chart of accounts: grouped by type with subtotals → add from a group → search → keyboard; bank account on a seeded ledger account",
      scenarioAccountsAndBanks,
    ],
    [
      "settings: company identity persists; users & access lists real members",
      scenarioSettings,
    ],
    ["organization isolation: switch A → B → A", scenarioOrganizationIsolation],
    [
      "permissions: auditor read-only, 403 keeps the session",
      scenarioPermissions,
    ],
    ["window sizes", scenarioSizes],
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
  .finally(async () => {
    await stopApi();
    fs.rmSync(profile, { recursive: true, force: true });
  });
