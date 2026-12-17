// Development-only runtime verification of bank reconciliation against a real,
// unmodified accountant-api on a disposable database (phase3-test-api.cjs, port
// 3001). The ledger entries a reconciliation compares against are seeded
// through the API (a bank ledger account, a bank account, an accounting period
// and two posted manual journals: test-operator setup). Everything a user does
// -- import a statement, start a reconciliation, match automatically, match by
// hand, remove a match -- runs through the desktop UI with real input.
// Fictional data only. Exits non-zero on failure.
//
//   node scripts/reconciliation-tour-electron.cjs
const { spawn, spawnSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { launch } = require("./lab-tour-electron.cjs");
const harness = require("./phase3-test-api.cjs");

const API = `http://127.0.0.1:${harness.TEST_PORT}/api/v1`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-recon-"));
const OWNER = {
  email: "owner@example.test",
  password: "correct horse battery staple",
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
function stopApi() {
  if (!api) return;
  if (process.platform === "win32")
    spawnSync("taskkill", ["/PID", String(api.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  else api.kill();
  api = null;
}

let token = null;
async function call(method, pathname, body) {
  const response = await fetch(API + pathname, {
    method,
    headers: {
      accept: "application/json",
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json();
  if (!response.ok)
    throw new Error(
      `${method} ${pathname} -> ${response.status} ${JSON.stringify(json)}`,
    );
  return json.data;
}

/** Test-operator setup: one bank account and two posted receipts in March. */
async function seed() {
  await call("POST", "/auth/bootstrap", {
    email: OWNER.email,
    password: OWNER.password,
    firstName: "Test",
    lastName: "Owner",
    organizationName: "Example Test Company",
    countryCode: "NG",
    currencyCode: "NGN",
  });
  const session = await call("POST", "/auth/login", OWNER);
  token = session.token;
  const organizationId = session.organizations[0].id;
  const scope = { organizationId };
  const bankLedger = await call("POST", "/accounts", {
    ...scope,
    code: "1095",
    name: "Tour Bank Ledger",
    accountType: "asset",
    normalBalance: "debit",
  });
  const income = await call("POST", "/accounts", {
    ...scope,
    code: "4095",
    name: "Tour Income",
    accountType: "revenue",
    normalBalance: "credit",
  });
  await call("POST", "/accounting-periods", {
    ...scope,
    name: "March 2026",
    startDate: "2026-03-01",
    endDate: "2026-03-31",
  });
  const bank = await call("POST", "/bank-accounts", {
    ...scope,
    accountName: "Tour Operating Account",
    bankName: "Fictional Bank",
    accountNumber: "0000004321",
    ledgerAccountId: bankLedger.id,
  });
  const receipt = async (date, amount, reference) => {
    const journal = await call("POST", "/journals", {
      ...scope,
      requestId: randomUUID(),
      transactionDate: date,
      postingDate: date,
      description: `Receipt ${reference}`,
      reference,
      lines: [
        { accountId: bankLedger.id, debit: amount, credit: "0" },
        { accountId: income.id, debit: "0", credit: amount },
      ],
    });
    await call("POST", `/journals/${journal.journalId}/post`, scope);
  };
  // Cleared by the bank two days before it was posted: needs a manual match.
  await receipt("2026-03-12", "500.00", "RCT-TOUR-1");
  // Same date and amount as its statement line: matched automatically.
  await receipt("2026-03-20", "200.00", "RCT-TOUR-2");
  return { bankId: bank.id };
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
        (await app.evaluate("(document.querySelector('[role=dialog]') ?? document.querySelector('#workspace') ?? document.body).innerText")).slice(0, 2000),
    );
  };
  const control = (labelText, scope) => `(() => {
      const root = ${scope ? `document.querySelector(${JSON.stringify(scope)})` : "document"};
      const label = [...root.querySelectorAll('label')].find((l) => l.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
      return label ? label.control : null; })()`;
  const setField = async (labelText, value, scope = "[role=dialog]") => {
    const found = await app.evaluate(
      `(() => { const c = ${control(labelText, scope)}; if (!c) return false; c.focus(); return true; })()`,
    );
    assert(found, `field ${labelText}`);
    await app.selectAll();
    await app.key("Backspace");
    if (value) await app.typeText(value);
  };
  /** Native date inputs read keystrokes in the host locale; set the value as a picker would. */
  const setDate = async (labelText, iso, scope = "[role=dialog]") => {
    const value = await app.evaluate(`(() => {
      const c = ${control(labelText, scope)}; if (!c) return null;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(c, ${JSON.stringify(iso)});
      c.dispatchEvent(new Event('input', { bubbles: true }));
      c.dispatchEvent(new Event('change', { bubbles: true }));
      return c.value; })()`);
    assert.equal(value, iso, `date ${labelText}`);
  };
  const selectOption = async (labelText, value, scope = "[role=dialog]") => {
    const ok = await app.evaluate(`(() => {
      const select = ${control(labelText, scope)}; if (!select) return false;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(value)});
      select.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    assert(ok, `select ${labelText}`);
    await pause(60);
  };
  const signIn = async () => {
    await waitFor(
      "!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')",
      "app ready",
    );
    if (await app.evaluate("!!document.querySelector('nav[aria-label=Primary]')"))
      return;
    await setField("Email", OWNER.email, "");
    await setField("Password", OWNER.password, "");
    await app.key("Enter");
    await waitFor("!!document.querySelector('nav[aria-label=Primary]')", "signed in");
  };
  const gridRows = (label) =>
    app.evaluate(
      `[...(document.querySelector('[role=grid][aria-label=${JSON.stringify(label)}]')?.querySelectorAll('tr[data-row]') ?? [])].map((r) => r.textContent)`,
    );
  const rowSelector = (label, index) =>
    `[role=grid][aria-label="${label}"] tr[data-row]:nth-of-type(${index + 1})`;
  /** Clicks a button that only enables once a row is selected. */
  const clickEnabled = async (text) => {
    await waitFor(
      `[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === ${JSON.stringify(text)} && !b.disabled)`,
      `${text} enabled`,
    );
    await app.click("button", text);
  };
  const auditIds = async (where) => {
    const text = await app.evaluate(
      "(document.querySelector('#workspace')?.innerText ?? '') + ' ' + (document.querySelector('[role=dialog]')?.innerText ?? '')",
    );
    assert.equal(UUID.test(text), false, `visible id in ${where}: ${text.match(UUID)?.[0]}`);
  };
  return { ...app, waitFor, setField, setDate, selectOption, signIn, gridRows, rowSelector, clickEnabled, auditIds };
}

async function tour({ bankId }) {
  const app = await open();
  try {
    await app.signIn();
    await app.evaluate(`location.hash = "#/bank-accounts/${bankId}"`);
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Tour Operating Account' && !!document.querySelector('[role=grid][aria-label=\"Bank statements\"]')",
      "bank account record with statements section",
    );
    await app.waitFor("document.body.innerText.includes('No statements yet')", "empty statements");
    await app.shot("recon-01-bank-account-empty");

    // ---- Import a statement, line by line, on its own form page ----------
    const PAGE = ".form-page";
    await app.click("button", "Import statement");
    await app.waitFor("document.querySelector('main h1')?.textContent === 'Import bank statement'", "import page");
    await app.setField("Statement name", "March 2026", PAGE);
    await app.setDate("From", "2026-03-01", PAGE);
    await app.setDate("To", "2026-03-31", PAGE);
    await app.setField("Opening balance", "0", PAGE);
    await app.setField("Closing balance", "650", PAGE);
    const addLine = async ({ date, direction, amount, description, bankId: txn }) => {
      await app.setDate("Date", date, PAGE);
      await app.selectOption("Money in or out", direction, PAGE);
      await app.setField("Amount", amount, PAGE);
      await app.setField("Description", description, PAGE);
      if (txn) await app.setField("Bank transaction ID", txn, PAGE);
      await app.click(`${PAGE} button`, "Add line");
      await pause(150);
    };
    await addLine({ date: "2026-03-10", direction: "inflow", amount: "500", description: "Transfer from Fictional Customer" });
    await addLine({ date: "2026-03-20", direction: "inflow", amount: "200", description: "POS settlement", bankId: "TOUR-TX-0002" });
    await addLine({ date: "2026-03-25", direction: "outflow", amount: "50", description: "Monthly account fee", bankId: "TOUR-TX-0003" });
    await app.waitFor(
      "document.querySelectorAll('.form-page table[aria-label=\"Statement lines\"] tbody tr').length === 3",
      "three lines in the review table",
      30,
    );
    await app.waitFor("/account for the whole change/.test(document.querySelector('.form-page').innerText)", "lines add up");
    await app.auditIds("import page");
    await app.shot("recon-02-import-page");
    await app.click(`${PAGE} button`, "Import statement (3 lines)");
    await app.waitFor("document.querySelector('main h1')?.textContent === 'Tour Operating Account'", "back on the bank account");
    await app.waitFor("document.body.innerText.includes('Statement imported')", "import confirmed");
    await app.waitFor(
      `(() => { const r = [...document.querySelectorAll('[role=grid][aria-label="Bank statements"] tr[data-row]')]; return r.length === 1 && r[0].textContent.includes('March 2026') && r[0].textContent.includes('Not started'); })()`,
      "statement listed",
    );

    // ---- Start: the date basis is an explicit choice ----------------------
    // A click on the row opens it, as everywhere in the app.
    await app.click(app.rowSelector("Bank statements", 0));
    await app.waitFor("!!document.querySelector('[role=dialog]')", "start dialog");
    await app.click("[role=dialog] button[type=submit]");
    await app.waitFor("!!document.querySelector('[role=dialog] .field__error')", "date basis required");
    await app.selectOption("Compare ledger entries by", "posting_date");
    await app.click("[role=dialog] button[type=submit]");
    await app.waitFor(
      "location.hash.startsWith('#/reconciliations/') && document.querySelector('main h1')?.textContent === 'March 2026'",
      "reconciliation workspace",
    );
    await app.waitFor(
      "!!document.querySelector('[role=grid][aria-label=\"Statement lines to match\"] tr[data-row]')",
      "statement lines",
    );
    const body = () => app.evaluate("document.querySelector('#workspace').innerText");
    assert.match(await body(), /Completing reconciliations is switched off for now/);
    assert.equal((await app.gridRows("Statement lines to match")).length, 3);
    // Ledger 0 → 700 against statement 0 → 650.
    const balances = (await app.gridRows("Statement and ledger balances")).join(" | ");
    assert.match(balances, /650\.00/);
    assert.match(balances, /700\.00/);
    assert.match(balances, /\(50\.00\)/);
    await app.auditIds("workspace");
    await app.shot("recon-03-workspace-started");

    // ---- Automatic matching: only the exact, identified line --------------
    await app.click("button", "Match automatically");
    await app.waitFor(
      "document.querySelectorAll('[role=grid][aria-label=\"Statement lines to match\"] tr[data-row]').length === 2",
      "one line matched automatically",
    );
    const left = (await app.gridRows("Statement lines to match")).join(" | ");
    assert.match(left, /No bank transaction ID/);
    assert.doesNotMatch(left, /POS settlement/);
    await app.shot("recon-04-after-auto-match");

    // ---- Manual match with a reason ---------------------------------------
    const firstIndex = (await app.gridRows("Statement lines to match")).findIndex((r) => r.includes("Transfer from Fictional Customer"));
    assert(firstIndex >= 0, "manual line present");
    await app.click(app.rowSelector("Statement lines to match", firstIndex));
    await app.waitFor(
      "!!document.querySelector('[role=dialog] [role=grid][aria-label=\"Possible ledger entries\"] tr[data-row]')",
      "candidates",
    );
    const candidates = await app.gridRows("Possible ledger entries");
    assert.equal(candidates.length, 1);
    assert.match(candidates[0], /RCT-TOUR-1/);
    assert.match(candidates[0], /Different date/);
    await app.auditIds("match dialog");
    await app.shot("recon-05-match-dialog");
    await app.click("[role=dialog] [role=grid] tr[data-row]");
    await app.setField("Reason", "Same receipt; the bank cleared it two days before we posted it.");
    await app.click("[role=dialog] button[type=submit]");
    await app.waitFor("!document.querySelector('[role=dialog]')", "match dialog closed");
    await app.waitFor(
      "document.querySelectorAll('[role=grid][aria-label=\"Statement lines to match\"] tr[data-row]').length === 1",
      "manual match recorded",
    );
    // The fee has no ledger entry: the screen says to record it, it does not invent one.
    const remaining = (await app.gridRows("Statement lines to match"))[0];
    assert.match(remaining, /Monthly account fee/);
    await app.click(app.rowSelector("Statement lines to match", 0));
    await app.waitFor("/No ledger entry has this amount/.test(document.querySelector('[role=dialog]')?.innerText ?? '')", "no candidates");
    assert.equal(await app.evaluate("document.querySelector('[role=dialog] button[type=submit]').disabled"), true);
    await app.shot("recon-06-no-candidates");
    assert.equal(
      await app.evaluate("!!document.activeElement?.closest('[role=dialog]')"),
      true,
      "focus is inside the match dialog",
    );
    await app.key("Escape");
    await app.waitFor("!document.querySelector('[role=dialog]')", "Escape closes the dialog");

    // ---- Matched tab, then remove a match with a reason -------------------
    await app.click("[role=tab]", "Matched");
    await app.waitFor(
      "document.querySelectorAll('[role=grid][aria-label=\"Matched lines\"] tr[data-row]').length === 2",
      "two matches",
    );
    const matched = (await app.gridRows("Matched lines")).join(" | ");
    assert.match(matched, /Automatic/);
    assert.match(matched, /Manual/);
    assert.match(matched, /two days before/);
    await app.auditIds("matched tab");
    await app.shot("recon-07-matched");
    const manualIndex = (await app.gridRows("Matched lines")).findIndex((r) => r.includes("Manual"));
    await app.click(app.rowSelector("Matched lines", manualIndex));
    await app.clickEnabled("Remove match…");
    await app.waitFor("!!document.querySelector('[role=dialog]')", "remove dialog");
    await app.click("[role=dialog] button[type=submit]");
    await app.waitFor("!!document.querySelector('[role=dialog] .field__error')", "reason required");
    await app.setField("Reason", "Tour check: removing and re-checking.");
    await app.click("[role=dialog] button[type=submit]");
    await app.waitFor("!document.querySelector('[role=dialog]')", "remove dialog closed");
    await app.waitFor(
      "document.querySelectorAll('[role=grid][aria-label=\"Matched lines\"] tr[data-row]').length === 1",
      "match removed",
    );
    await app.click("[role=tab]", "Statement lines to match");
    await app.waitFor(
      "document.querySelectorAll('[role=grid][aria-label=\"Statement lines to match\"] tr[data-row]').length === 2",
      "line back to match",
    );
    assert.equal(
      await app.evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Complete reconciliation')?.disabled"),
      true,
      "completion stays disabled",
    );

    // ---- Back to the bank account: the status shows in progress ------------
    await app.click("main a, main button", "Tour Operating Account");
    await app.waitFor(
      `[...document.querySelectorAll('[role=grid][aria-label="Bank statements"] tr[data-row]')].some((r) => r.textContent.includes('In progress'))`,
      "status on bank account",
    );
    await app.shot("recon-08-bank-account-in-progress");

    // ---- Banking → Reconciliation through the top navigation --------------
    await app.click("nav[aria-label=Primary] > button", "Banking");
    await app.waitFor("!!document.querySelector('[role=menuitem]')", "Banking menu");
    await app.click("[role=menuitem]", "Reconciliation");
    await app.waitFor(
      "location.hash === '#/reconciliations' && document.querySelector('main h1')?.textContent === 'Reconciliation'",
      "reconciliation landing",
    );
    await app.waitFor(
      `[...document.querySelectorAll('[role=grid][aria-label="Bank statements"] tr[data-row]')].some((r) => r.textContent.includes('March 2026') && r.textContent.includes('In progress'))`,
      "statement on the landing page",
    );
    await app.auditIds("reconciliation landing");
    await app.shot("recon-09-landing");
    await app.click(app.rowSelector("Bank statements", 0));
    await app.waitFor("location.hash.startsWith('#/reconciliations/') && document.querySelector('main h1')?.textContent === 'March 2026'", "opened from landing");
    const problems = app.problems();
    assert.deepEqual(problems, [], `console problems: ${JSON.stringify(problems)}`);
  } finally {
    await app.close();
  }
}

(async () => {
  await harness.reset();
  await startApi();
  const seeded = await seed();
  await tour(seeded);
  console.log("ok - reconciliation: import → start → auto-match → manual match → no-candidate line → remove match");
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    stopApi();
    fs.rmSync(profile, { recursive: true, force: true });
  });
