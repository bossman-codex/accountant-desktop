// Read-only acceptance of the navigation and dashboard against the owner's
// API :3000 / accountant database. It reuses the normal Electron profile so
// the existing encrypted owner session survives each restart. No form is
// submitted and no accounting data is changed.
const assert = require("node:assert/strict");
const { launch } = require("./lab-tour-electron.cjs");

const API = "http://127.0.0.1:3000/api/v1";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function open(size) {
  delete process.env.DESKTOP_USER_DATA_DIR;
  process.env.DESKTOP_API_BASE_URL = API;
  process.env.DESKTOP_DISABLE_GPU = "1";
  process.env.DESKTOP_EMULATE_VIEWPORT = "1";
  const app = await launch(size);
  const waitFor = async (expression, label, tries = 240) => {
    for (let n = 0; n < tries; n += 1) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    const body = await app.evaluate("document.body.innerText");
    throw new Error(`Timed out waiting for ${label}: ${body.slice(0, 900)}`);
  };
  await waitFor(
    "!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')",
    "live desktop startup",
  );
  if (await app.evaluate("!!document.querySelector('#identity-title')")) {
    throw new Error(
      "The normal Electron profile is not signed in to the live owner environment.",
    );
  }
  await waitFor(
    "!!document.querySelector('nav[aria-label=Primary]')",
    "live authenticated shell",
  );
  return { ...app, waitFor };
}

async function openMenu(app, label) {
  await app.click("nav[aria-label=Primary] > button", label);
  await app.waitFor(
    `!!document.querySelector('[role=menu][aria-label=${JSON.stringify(label)}]')`,
    `${label} menu`,
  );
}

async function openItem(app, menu, item, hash, heading) {
  await openMenu(app, menu);
  await app.click("[role=menuitem]", item);
  await app.waitFor(
    `location.hash === ${JSON.stringify(hash)}`,
    `${menu} / ${item}`,
  );
  assert.equal(await app.text("main h1"), heading);
  assert.equal(
    await app.evaluate(
      `[...document.querySelectorAll('nav[aria-label=Primary] > button')].find((button) => button.textContent.trim() === ${JSON.stringify(menu)})?.classList.contains('primary-nav__trigger--active')`,
    ),
    true,
    `${menu} active`,
  );
}

async function verifySize(size, full = false) {
  const app = await open(size);
  try {
    assert.equal(
      await app.evaluate("!!document.querySelector('.sidebar')"),
      false,
    );
    const labels = await app.evaluate(
      `[...document.querySelector('nav[aria-label=Primary]').children].map((item) => item.textContent.trim())`,
    );
    for (const required of [
      "Home",
      "Sales",
      "Purchases",
      "Banking",
      "Accounting",
      "Reports",
    ])
      assert(labels.includes(required), `${required} is visible`);
    assert(
      !labels.includes("Tax") && !labels.includes("AI Accountant"),
      "unsupported routes stay hidden",
    );

    if (full) {
      await openItem(app, "Sales", "Invoices", "#/sales", "Sales");
      assert.equal(await app.text("[aria-label=Breadcrumb]"), "Sales/Invoices");
      await openItem(app, "Sales", "Customers", "#/customers", "Customers");
      await openItem(
        app,
        "Sales",
        "Products & Services",
        "#/products-services",
        "Products & Services",
      );
      await openItem(
        app,
        "Sales",
        "Payments",
        "#/receipts",
        "Customer receipts",
      );
      await openItem(app, "Purchases", "Bills", "#/purchases", "Purchases");
      await openItem(app, "Purchases", "Suppliers", "#/suppliers", "Suppliers");
      await openItem(app, "Purchases", "Expenses", "#/expenses", "Expenses");
      await openItem(
        app,
        "Purchases",
        "Payments",
        "#/payments",
        "Supplier payments",
      );
      await openItem(
        app,
        "Banking",
        "Bank Accounts",
        "#/bank-accounts",
        "Bank & cash",
      );
      await openItem(
        app,
        "Accounting",
        "Chart of Accounts",
        "#/accounts",
        "Chart of accounts",
      );
      await openItem(
        app,
        "Accounting",
        "Accounting Periods",
        "#/periods",
        "Accounting periods",
      );
      await openItem(
        app,
        "Reports",
        "Profit & Loss",
        "#/profit-loss",
        "Profit & loss",
      );
      await openItem(
        app,
        "Reports",
        "Balance Sheet",
        "#/balance-sheet",
        "Balance sheet",
      );
      await openItem(
        app,
        "Reports",
        "Trial Balance",
        "#/trial-balance",
        "Trial balance",
      );
      await openItem(
        app,
        "Reports",
        "General Ledger",
        "#/ledger",
        "General ledger",
      );

      await app.click(".topbar__user", undefined);
      await app.waitFor(
        "!!document.querySelector('[role=menu][aria-label=\"Company and account menu\"]')",
        "company menu",
      );
      const accountItems = await app.evaluate(
        `[...document.querySelector('[role=menu][aria-label="Company and account menu"]').querySelectorAll('[role=menuitem]')].map((item) => item.textContent.trim())`,
      );
      assert(
        accountItems.includes("Company") &&
          accountItems.includes("Users & Access") &&
          accountItems.includes("Sign out"),
      );
      await app.click("[role=menuitem]", "Users & Access");
      await app.waitFor("location.hash === '#/users-access'", "Users & Access");
      assert.equal(
        await app.text("[aria-label=Breadcrumb]"),
        "Settings/Users & Access",
      );

      await app.evaluate("location.hash = '#/'");
      await app.waitFor(
        "document.querySelector('main h1')?.textContent === 'Financial overview'",
        "live financial overview",
      );
      await app.waitFor(
        "document.querySelectorAll('.financial-overview .metric').length === 6 && !document.querySelector('.metric__skeleton')",
        "six live financial metrics",
      );
      const metricLabels = await app.evaluate(
        `[...document.querySelectorAll('.financial-overview .metric__label')].map((item) => item.textContent.trim())`,
      );
      assert.deepEqual(metricLabels, [
        "Revenue",
        "Expenses",
        "Net profit",
        "Cash & bank",
        "Receivables",
        "Payables",
      ]);

      for (const [action, hash, ready] of [
        [
          "Create Invoice",
          "#/sales/new",
          "document.querySelector('main h1')?.textContent === 'New invoice'",
        ],
        [
          "Record Expense",
          "#/expenses/new",
          "document.querySelector('main h1')?.textContent === 'New expense'",
        ],
        [
          "Add Customer",
          "#/customers/new",
          "document.querySelector('[role=dialog] h2')?.textContent === 'New customer'",
        ],
        [
          "Add Product / Service",
          "#/products-services/new",
          "document.querySelector('[role=dialog] h2')?.textContent === 'New product or service'",
        ],
      ]) {
        await app.evaluate("location.hash = '#/'");
        await app.waitFor(
          "!!document.querySelector('.quick-actions')",
          `live Home before ${action}`,
        );
        await app.click("a.quick-action", action);
        await app.waitFor(
          `location.hash === ${JSON.stringify(hash)} && (${ready})`,
          action,
        );
      }
      await app.evaluate("location.hash = '#/'");
      await app.waitFor(
        "!!document.querySelector('[role=grid][aria-label=\"Recent activity\"]') || document.body.innerText.includes('Nothing posted yet')",
        "live recent activity",
      );
      await app.click(".shortcut-grid a", "Profit & Loss");
      await app.waitFor(
        "location.hash === '#/profit-loss'",
        "live Profit & Loss shortcut",
      );
      await app.evaluate("location.hash = '#/'");
      await app.waitFor(
        "document.querySelector('main h1')?.textContent === 'Financial overview'",
        "live Home after shortcut",
      );

      await app.click(".dashboard-section__action", "All shortcuts");
      await app.waitFor(
        "location.hash === '#/shortcuts' && document.querySelector('main h1')?.textContent === 'All shortcuts'",
        "live all-shortcuts page",
      );
      const shortcutGroups = await app.evaluate(
        `[...document.querySelectorAll('.shortcut-group > h2')].map((item) => item.textContent.trim())`,
      );
      for (const required of [
        "General",
        "Sales",
        "Purchases",
        "Banking",
        "Accounting",
        "Reports",
        "Settings",
      ])
        assert(
          shortcutGroups.includes(required),
          `${required} shortcuts are visible`,
        );
      assert.equal(
        await app.evaluate(
          "getComputedStyle(document.querySelector('.shortcut-grid')).display",
        ),
        "grid",
      );
      assert.equal(
        await app.evaluate(
          "document.body.innerText.includes('Tax Overview') || document.body.innerText.includes('AI Accountant') || document.body.innerText.includes('Journal')",
        ),
        false,
      );
      const shortcutOverflow = await app.overflow();
      assert.equal(shortcutOverflow.document, false);
      assert.equal(shortcutOverflow.workspace, false);
      await app.shot(`all-shortcuts-live-${size}`);
      await app.click(".shortcut-group a", "Home");
      await app.waitFor(
        "location.hash === '#/' && document.querySelector('main h1')?.textContent === 'Financial overview'",
        "Home shortcut",
      );
      assert.equal(
        await app.evaluate(
          "getComputedStyle(document.querySelector('[aria-label=\"Useful shortcuts\"]')).display",
        ),
        "grid",
      );
      assert.equal(
        await app.evaluate(
          "document.querySelectorAll('[aria-label=\"Useful shortcuts\"] > a').length",
        ),
        7,
      );
      await app.evaluate(
        "document.querySelector('main').scrollTo(0, document.querySelector('main').scrollHeight)",
      );
      await pause(200);
      await app.shot(`home-shortcuts-grid-live-${size}`);
      await app.evaluate("document.querySelector('main').scrollTo(0, 0)");
    }

    const layout = await app.evaluate(`(() => {
      const top=document.querySelector('.topbar'); const nav=document.querySelector('.primary-nav'); const status=document.querySelector('.topbar__status');
      const n=nav.getBoundingClientRect(); const s=status.getBoundingClientRect();
      return { topScroll:top.scrollWidth>top.clientWidth, navScroll:nav.scrollWidth>nav.clientWidth, overlap:n.right>s.left+1, contextScroll:document.querySelector('.contextbar').scrollWidth>document.querySelector('.contextbar').clientWidth };
    })()`);
    assert.deepEqual(layout, {
      topScroll: false,
      navScroll: false,
      overlap: false,
      contextScroll: false,
    });
    const overflow = await app.overflow();
    assert.equal(overflow.document, false);
    assert.equal(overflow.workspace, false);
    await app.shot(`topnav-dashboard-live-${size}`);
    assert.deepEqual(app.problems(), [], JSON.stringify(app.problems()));
    const organization = await app.evaluate(
      "document.querySelector('.topbar__company')?.textContent.trim() || document.querySelector('.organization-switcher button')?.textContent.trim() || null",
    );
    console.log(
      `${size}: live owner shell ok · ${organization ?? "active organization"} · viewport ${overflow.viewport.width}x${overflow.viewport.height}`,
    );
  } finally {
    await app.close();
  }
}

void (async () => {
  const health = await fetch(`${API}/health`);
  assert.equal(health.status, 200, "live API health");
  await verifySize("1440x900", true);
  await verifySize("1366x768");
  await verifySize("1920x1080");
  // A final independent launch proves the normal encrypted session and shell
  // survive the requested Electron restart.
  await verifySize("1440x900");
  console.log(
    JSON.stringify({
      api: API,
      database: "accountant",
      electronRestarts: 3,
      status: "passed",
    }),
  );
})().catch((error) => {
  console.error(error?.stack ?? String(error));
  process.exitCode = 1;
});
