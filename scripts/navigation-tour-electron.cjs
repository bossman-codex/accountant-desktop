// Real-Electron tour of the approved top navigation and Home working hub.
// Uses the repository-owned disposable API on :3001.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { launch } = require("./lab-tour-electron.cjs");
const harness = require("./phase3-test-api.cjs");

const API = `http://127.0.0.1:${harness.TEST_PORT}/api/v1`;
const OWNER = {
  email: "owner@example.test",
  password: "correct horse battery staple",
};
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-topnav-"));

const TOP = [
  "Dashboard",
  "Home",
  "Sales",
  "Purchases",
  "Banking",
  "Accounting",
  "Reports",
  "UI Lab",
];
const MENUS = {
  Sales: ["Invoices", "Customers", "Products & Services", "Payments"],
  Purchases: ["Bills", "Suppliers", "Expenses", "Payments"],
  Banking: ["Bank Accounts", "Reconciliation"],
  Accounting: ["Chart of Accounts", "Accounting Periods"],
  Reports: [
    "Profit & Loss",
    "Balance Sheet",
    "Trial Balance",
    "General Ledger",
  ],
};

async function open(size = "1440x900") {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  process.env.DESKTOP_DISABLE_GPU = "1";
  process.env.DESKTOP_EMULATE_VIEWPORT = "1";
  const app = await launch(size);
  const waitFor = async (expression, label, tries = 180) => {
    for (let n = 0; n < tries; n++) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    throw new Error(
      `Timed out waiting for ${label}: ${(await app.evaluate("document.body.innerText")).slice(0, 500)}`,
    );
  };
  const signIn = async () => {
    await waitFor(
      "!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')",
      "app ready",
    );
    if (await app.evaluate("!!document.querySelector('#identity-title')"))
      await app.evaluate(
        `window.accountant.identity.signIn(${JSON.stringify(OWNER)})`,
      );
    await waitFor(
      "!!document.querySelector('nav[aria-label=Primary]')",
      "signed in",
    );
  };
  const topItems = () =>
    app.evaluate(
      `[...document.querySelector('nav[aria-label=Primary]').children].map((item) => item.textContent.trim())`,
    );
  const menuOpen = (label) =>
    app.evaluate(
      `!!document.querySelector('[role=menu][aria-label=${JSON.stringify(label)}]')`,
    );
  const menuItems = (label) =>
    app.evaluate(
      `[...document.querySelector('[role=menu][aria-label=${JSON.stringify(label)}]').querySelectorAll('[role=menuitem]')].map((item) => item.textContent.trim())`,
    );
  const openMenu = async (label) => {
    await app.click("nav[aria-label=Primary] > button", label);
    await waitFor(
      `!!document.querySelector('[role=menu][aria-label=${JSON.stringify(label)}]')`,
      `${label} menu`,
    );
  };
  const openItem = async (menu, item, hash, title) => {
    await openMenu(menu);
    await app.click("[role=menuitem]", item);
    await waitFor(
      `location.hash === ${JSON.stringify(hash)}`,
      `${menu} / ${item}`,
    );
    if (title) assert.equal(await app.text("main h1"), title);
    assert.equal(
      await app.evaluate(
        `document.querySelector('nav[aria-label=Primary] > button') && [...document.querySelectorAll('nav[aria-label=Primary] > button')].find((b) => b.textContent.trim() === ${JSON.stringify(menu)})?.classList.contains('primary-nav__trigger--active')`,
      ),
      true,
      `${menu} active`,
    );
  };
  return {
    ...app,
    waitFor,
    signIn,
    topItems,
    menuOpen,
    menuItems,
    openMenu,
    openItem,
  };
}

void (async () => {
  const app = await open();
  try {
    await app.signIn();
    await app.evaluate("location.hash = '#/'");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Financial overview'",
      "Home",
    );
    assert.equal(
      await app.evaluate("!!document.querySelector('.sidebar')"),
      false,
      "permanent sidebar removed",
    );
    assert.deepEqual(await app.topItems(), TOP);
    assert.equal(
      (await app.topItems()).some((label) =>
        /Tax|AI Accountant|Settings/.test(label),
      ),
      false,
      "unsupported and account-menu items stay out of primary navigation",
    );

    // Every dropdown's label, padding and chevron are one working hit target.
    for (const [label, expected] of Object.entries(MENUS)) {
      const points = await app.evaluate(`(() => {
        const button = [...document.querySelectorAll('nav[aria-label=Primary] > button')].find((item) => item.textContent.trim() === ${JSON.stringify(label)});
        const b = button.getBoundingClientRect(); const l = button.querySelector('span').getBoundingClientRect(); const c = button.querySelector('svg').getBoundingClientRect();
        return { label: [l.left + l.width / 2, l.top + l.height / 2], empty: [b.left + 3, b.top + b.height / 2], chevron: [c.left + c.width / 2, c.top + c.height / 2] };
      })()`);
      await app.clickAt(...points.label);
      assert.equal(await app.menuOpen(label), true, `${label} label opens`);
      assert.deepEqual(await app.menuItems(label), expected);
      assert.equal(
        await app.evaluate(
          `(() => { const box=document.querySelector('[role=menu][aria-label=${JSON.stringify(label)}]').getBoundingClientRect(); return box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight; })()`,
        ),
        true,
        `${label} stays inside the Electron window`,
      );
      await app.clickAt(...points.empty);
      assert.equal(await app.menuOpen(label), false, `${label} padding closes`);
      await app.clickAt(...points.chevron);
      assert.equal(await app.menuOpen(label), true, `${label} chevron opens`);
      await app.click("main h1", "Financial overview");
      assert.equal(
        await app.menuOpen(label),
        false,
        `${label} outside click closes`,
      );
    }

    // Keyboard focus and Escape use the same menu.
    await app.focus("nav[aria-label=Primary] > button", "Sales");
    await app.key("ArrowDown");
    assert.equal(await app.menuOpen("Sales"), true);
    assert.equal((await app.active()).label, "Invoices");
    await app.key("Escape");
    assert.equal(await app.menuOpen("Sales"), false);
    assert.equal((await app.active()).label, "Sales");

    await app.openItem("Sales", "Invoices", "#/sales", "Sales");
    assert.equal(await app.text("[aria-label=Breadcrumb]"), "Sales/Invoices");
    await app.openItem("Sales", "Customers", "#/customers", "Customers");
    await app.openItem(
      "Sales",
      "Products & Services",
      "#/products-services",
      "Products & Services",
    );
    await app.openItem("Sales", "Payments", "#/receipts", "Customer receipts");
    await app.openItem("Purchases", "Bills", "#/purchases", "Purchases");
    await app.openItem("Purchases", "Suppliers", "#/suppliers", "Suppliers");
    await app.openItem("Purchases", "Expenses", "#/expenses", "Expenses");
    await app.openItem(
      "Purchases",
      "Payments",
      "#/payments",
      "Supplier payments",
    );
    await app.openItem(
      "Banking",
      "Bank Accounts",
      "#/bank-accounts",
      "Bank & cash",
    );
    await app.openItem(
      "Banking",
      "Reconciliation",
      "#/reconciliations",
      "Reconciliation",
    );
    await app.openItem(
      "Accounting",
      "Chart of Accounts",
      "#/accounts",
      "Chart of accounts",
    );
    await app.openItem(
      "Accounting",
      "Accounting Periods",
      "#/periods",
      "Accounting periods",
    );
    await app.openItem(
      "Reports",
      "Profit & Loss",
      "#/profit-loss",
      "Profit & loss",
    );
    await app.openItem(
      "Reports",
      "Balance Sheet",
      "#/balance-sheet",
      "Balance sheet",
    );
    await app.openItem(
      "Reports",
      "Trial Balance",
      "#/trial-balance",
      "Trial balance",
    );
    await app.openItem(
      "Reports",
      "General Ledger",
      "#/ledger",
      "General ledger",
    );

    // Settings live in the company/account menu and remain permission-aware.
    await app.click("button", "Signed in as Fictional Owner. Account menu");
    const accountItems = await app.evaluate(
      `[...document.querySelector('[role=menu][aria-label="Company and account menu"]').querySelectorAll('[role=menuitem]')].map((item) => item.textContent.trim())`,
    );
    assert.deepEqual(accountItems, [
      "Company",
      "Users & Access",
      "Accept invitation…",
      "Sign out",
    ]);
    await app.click("[role=menuitem]", "Company");
    await app.waitFor("location.hash === '#/company'", "Company settings");
    assert.equal(await app.text("[aria-label=Breadcrumb]"), "Settings/Company");

    // Home is the working hub and every action opens an existing workflow.
    await app.evaluate("location.hash = '#/'");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Financial overview'",
      "Home return",
    );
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
        `Home before ${action}`,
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
      "Recent Activity",
    );
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('.useful-shortcuts a')].some((a) => a.textContent.includes('Profit & Loss'))",
      ),
      true,
    );
    await app.shot("topnav-dashboard-1440x900");
    assert.deepEqual(app.problems(), [], JSON.stringify(app.problems()));
  } finally {
    await app.close();
  }

  // Requested desktop sizes: no clipping, overlap or horizontal document overflow.
  for (const size of ["1366x768", "1440x900", "1920x1080"]) {
    const sized = await open(size);
    try {
      await sized.signIn();
      await sized.evaluate("location.hash = '#/'");
      await sized.waitFor(
        "document.querySelector('main h1')?.textContent === 'Financial overview'",
        `${size} Home`,
      );
      const layout = await sized.evaluate(`(() => {
        const top = document.querySelector('.topbar'); const nav = document.querySelector('.primary-nav'); const status = document.querySelector('.topbar__status');
        const n = nav.getBoundingClientRect(); const s = status.getBoundingClientRect();
        return { topScroll: top.scrollWidth > top.clientWidth, navScroll: nav.scrollWidth > nav.clientWidth, overlap: n.right > s.left + 1, contextScroll: document.querySelector('.contextbar').scrollWidth > document.querySelector('.contextbar').clientWidth };
      })()`);
      assert.deepEqual(
        layout,
        {
          topScroll: false,
          navScroll: false,
          overlap: false,
          contextScroll: false,
        },
        `${size}: ${JSON.stringify(layout)}`,
      );
      const overflow = await sized.overflow();
      assert.equal(overflow.document, false, `${size} document overflow`);
      assert.equal(overflow.workspace, false, `${size} workspace overflow`);
      assert.deepEqual(overflow.viewport, {
        width: Number(size.split("x")[0]),
        height: Number(size.split("x")[1]),
      });
      await sized.shot(`topnav-dashboard-${size}`);
      assert.deepEqual(
        sized.problems(),
        [],
        `${size}: ${JSON.stringify(sized.problems())}`,
      );
      console.log(
        `${size}: top navigation, menus, context row and dashboard fit without overlap`,
      );
    } finally {
      await sized.close();
    }
  }

  console.log(
    "ok - top navigation, permissions, breadcrumbs, Home actions, activity and requested sizes",
  );
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(profile, { recursive: true, force: true }));
