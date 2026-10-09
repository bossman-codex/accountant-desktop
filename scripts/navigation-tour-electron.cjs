// Development-only runtime verification of the approved MVP navigation
// (docs/navigation.md) in real Electron, against the disposable API on :3001.
// Drives the rail with real mouse input and checks expansion, the current
// destination, deep links, record routes and shell stability.
//
//   node scripts/navigation-tour-electron.cjs
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { launch } = require("./lab-tour-electron.cjs");
const harness = require("./phase3-test-api.cjs");

const API = `http://127.0.0.1:${harness.TEST_PORT}/api/v1`;
const OWNER = { email: "owner@example.test", password: "correct horse battery staple" };
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-nav-"));

const APPROVED = [
  ["Home", []],
  ["Sales", ["Invoices", "Customers", "Payments"]],
  ["Purchases", ["Bills", "Suppliers", "Expenses", "Payments"]],
  ["Banking", ["Bank Accounts"]],
  ["Accounting", ["Chart of Accounts", "Accounting Periods"]],
  ["Reports", ["Profit & Loss", "Balance Sheet", "Trial Balance", "General Ledger"]],
  ["Tax", ["Tax Overview", "Tax Transactions", "Tax Review"]],
  ["AI Accountant", []],
  ["Settings", ["Company", "Users & Access"]],
  ["UI Lab", []],
];

async function open(size = "1440x900") {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const app = await launch(size);
  const waitFor = async (expression, label, tries = 150) => {
    for (let n = 0; n < tries; n++) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    throw new Error(`Timed out waiting for ${label}: ${(await app.evaluate("document.body.innerText")).slice(0, 400)}`);
  };
  const signIn = async () => {
    await waitFor("!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')", "app ready");
    if (await app.evaluate("!!document.querySelector('#identity-title')"))
      await app.evaluate(`window.accountant.identity.signIn(${JSON.stringify(OWNER)})`);
    await waitFor("!!document.querySelector('nav[aria-label=Primary]')", "signed in");
  };
  /** The rail exactly as it is rendered: entries, their state and their children. */
  const rail = () =>
    app.evaluate(`(() => {
      const nav = document.querySelector('nav[aria-label=Primary]');
      return [...nav.querySelectorAll(':scope > ul > li')].map((li) => {
        const head = li.querySelector(':scope > .nav-item');
        return {
          label: head.textContent.trim(),
          kind: head.tagName.toLowerCase(),
          expanded: head.getAttribute('aria-expanded'),
          current: head.getAttribute('aria-current'),
          children: [...li.querySelectorAll(':scope > ul > li > .nav-item')].map((child) => ({
            label: child.textContent.trim(),
            link: child.tagName.toLowerCase() === 'a',
            current: child.getAttribute('aria-current'),
          })),
        };
      });
    })()`);
  const section = (label) => rail().then((entries) => entries.find((entry) => entry.label === label));
  const clickSection = (label) => app.click("nav[aria-label=Primary] button.nav-item--section", label);
  // Only the open section's children are on screen; the rest are hidden.
  const clickChild = (label) => app.click("ul.nav-children:not([hidden]) > li > a.nav-item--child", label);
  const go = async (hash, ready) => {
    await app.evaluate(`location.hash = ${JSON.stringify(hash)}`);
    await waitFor(ready, hash);
  };
  const title = () => app.text("main h1");
  return { ...app, waitFor, signIn, rail, section, clickSection, clickChild, go, title };
}

(async () => {
  const app = await open();
  try {
    await app.signIn();

    console.log("step:", '1. Home');
    // 1. Home: the approved structure, in order, with Home current.
    await app.go("#/", "document.querySelector('main h1')?.textContent === 'Financial overview'");
    let entries = await app.rail();
    assert.deepEqual(
      entries.map((entry) => [entry.label, entry.children.map((child) => child.label)]),
      APPROVED,
      JSON.stringify(entries.map((e) => e.label)),
    );
    assert.equal(entries.find((entry) => entry.label === "Home").current, "page");
    assert.equal(entries.every((entry) => entry.expanded === "false" || entry.expanded === null), true, "nothing expanded on Home");
    assert.equal(entries.some((entry) => /journal|payroll/i.test(entry.label)), false, "journal and payroll are not navigation");
    await app.shot("nav-01-home");

    console.log("step:", '2-4. Sales');
    // 2-4. Sales expands; Invoices, Customers and Payments each become current.
    await app.clickSection("Sales");
    assert.equal((await app.section("Sales")).expanded, "true");
    await app.clickChild("Invoices");
    await app.waitFor("location.hash === '#/sales'", "invoices");
    assert.equal((await app.section("Sales")).children.find((c) => c.label === "Invoices").current, "page");
    await app.shot("nav-02-sales-invoices");
    await app.clickChild("Customers");
    await app.waitFor("location.hash === '#/customers'", "customers");
    assert.equal((await app.section("Sales")).children.find((c) => c.label === "Customers").current, "page");
    await app.clickChild("Payments");
    await app.waitFor("location.hash === '#/receipts'", "customer receipts");
    assert.equal(await app.title(), "Customer receipts");

    console.log("step:", '5-7. Purchases');
    // 5-7. Purchases opens and Sales closes; its Payments is the supplier side.
    await app.clickSection("Purchases");
    await pause(150);
    assert.equal((await app.section("Purchases")).expanded, "true");
    assert.equal((await app.section("Sales")).expanded, "false", "only one section open at a time");
    await app.clickChild("Payments");
    await app.waitFor("location.hash === '#/payments'", "supplier payments");
    assert.equal(await app.title(), "Supplier payments");
    await app.shot("nav-03-purchases-payments");

    console.log("step:", '8-10. Accounting');
    // 8-10. Accounting, Reports and Tax each open alone.
    for (const [name, expectOpen] of [["Accounting", "Purchases"], ["Reports", "Accounting"], ["Tax", "Reports"]]) {
      await app.clickSection(name);
      await pause(150);
      assert.equal((await app.section(name)).expanded, "true", `${name} expands`);
      assert.equal((await app.section(expectOpen)).expanded, "false", `${expectOpen} closed`);
    }
    // Tax destinations exist in the structure but are not links yet.
    const tax = await app.section("Tax");
    assert.deepEqual(tax.children.map((child) => child.link), [false, false, false], "tax children are not links");
    const ai = await app.section("AI Accountant");
    assert.equal(ai.kind, "span", "AI Accountant is present, top level, and not a link yet");
    await app.shot("nav-04-tax-pending");

    console.log("step:", '11. A deep link');
    // 11. A deep link opens the right section by itself.
    await app.go("#/profit-loss", "!!document.querySelector('main h1')");
    assert.equal((await app.section("Reports")).expanded, "true");
    assert.equal((await app.section("Reports")).children.find((c) => c.label === "Profit & Loss").current, "page");

    console.log("step:", '12-13. New Invoice');
    // 12-13. New Invoice keeps Sales open and Invoices current.
    await app.go("#/sales", "!!document.querySelector('table[role=grid]')");
    await app.click("button", "New invoice");
    await app.waitFor("!!document.querySelector('.document')", "invoice form");
    let sales = await app.section("Sales");
    assert.equal(sales.expanded, "true", "Sales stays open while creating an invoice");
    assert.equal(sales.children.find((c) => c.label === "Invoices").current, "page");
    assert.equal((await app.rail()).some((entry) => /new invoice/i.test(entry.label)), false, "create routes never become navigation");
    await app.shot("nav-05-new-invoice");

    console.log("step:", '14-15. Back');
    // 14-15. Back to the register: the rail is unchanged.
    const before = await app.rail();
    await app.click("button", "Cancel");
    await app.waitFor("!!document.querySelector('table[role=grid]')", "back to the register");
    assert.deepEqual(await app.rail(), before, "the rail did not change while the page did");

    console.log("step:", 'A record route');
    // A record route keeps the same workspace context.
    const recordId = await app.evaluate("document.querySelector('tr[data-row]')?.dataset.row ?? null");
    if (recordId) {
      await app.go(`#/sales/${recordId}`, "!!document.querySelector('main h1')");
      sales = await app.section("Sales");
      assert.equal(sales.expanded, "true", "a record keeps its section open");
      assert.equal(sales.children.find((c) => c.label === "Invoices").current, "page");
    }

    console.log("step:", 'A route that is not navigation');
    // A route that is not navigation marks nothing and opens nothing.
    await app.go("#/journal", "document.querySelector('main h1')?.textContent === 'Journal'");
    entries = await app.rail();
    assert.equal(entries.some((entry) => entry.current === "page"), false, "journal is not a navigation destination");
    assert.equal(entries.flatMap((entry) => entry.children).some((child) => child.current === "page"), false);

    console.log("step:", '16-17. Window sizes');
    // 16-17. Window sizes: the rail stays as it is.
    const structure = (await app.rail()).map((entry) => [entry.label, entry.children.map((c) => c.label)]);
    const widths = [];
    for (const size of ["1366x768", "1920x1080"]) {
      const sized = await open(size);
      try {
        await sized.signIn();
        await sized.go("#/customers", "!!document.querySelector('main h1')");
        assert.deepEqual(
          (await sized.rail()).map((entry) => [entry.label, entry.children.map((c) => c.label)]),
          structure,
          `${size} structure`,
        );
        const width = await sized.evaluate("document.querySelector('.sidebar').getBoundingClientRect().width");
        widths.push(width);
        const overflow = await sized.overflow();
        assert.equal(overflow.document, false, `${size} document overflow`);
        await sized.shot(`nav-06-${size}`);
        console.log(`${size}: sidebar ${width}px, structure unchanged`);
      } finally {
        await sized.close();
      }
    }
    assert.equal(new Set(widths).size, 1, `sidebar width changed between sizes: ${widths.join(", ")}`);

    assert.deepEqual(app.problems(), [], JSON.stringify(app.problems()));
    console.log("ok - approved navigation, expansion, active state, deep links and shell stability");
  } finally {
    await app.close();
  }
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(profile, { recursive: true, force: true }));
