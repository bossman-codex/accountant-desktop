// Development-only runtime verification of live updates and save conflicts
// against a real, unmodified accountant-api on a disposable database
// (phase3-test-api.cjs, port 3001).
//
// The desktop opens a customer and starts editing it. A second signed-in
// session (another person, driven through the API) renames the customer.
// Checked in the real Electron app:
//   - the rename reaches the open record through the live-update stream
//     (API -> main process -> renderer), with no reload by the user;
//   - what was being typed in the open dialog is not overwritten;
//   - saving from the outdated copy is refused, nothing is written, and the
//     dialog says so;
//   - Reload brings in the other person's changes and the retried save
//     carries the new version.
// Fictional data only. Exits non-zero on failure.
//
//   node scripts/live-updates-tour-electron.cjs
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { launch } = require("./lab-tour-electron.cjs");
const harness = require("./phase3-test-api.cjs");

const API = `http://127.0.0.1:${harness.TEST_PORT}/api/v1`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-live-"));
const OWNER = {
  email: "owner@example.test",
  password: "correct horse battery staple",
};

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

async function call(token, method, pathname, body) {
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

/** Test-operator setup: a company and one customer. */
async function seed() {
  await call(null, "POST", "/auth/bootstrap", {
    email: OWNER.email,
    password: OWNER.password,
    firstName: "Test",
    lastName: "Owner",
    organizationName: "Example Test Company",
    countryCode: "NG",
    currencyCode: "NGN",
  });
  const session = await call(null, "POST", "/auth/login", OWNER);
  const organizationId = session.organizations[0].id;
  const created = await call(session.token, "POST", "/customers", {
    organizationId,
    name: "Tour Customer Ltd",
  });
  return { organizationId, customerId: created.id };
}

async function tour({ organizationId, customerId }) {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const app = await launch("1366x768");
  const waitFor = async (expression, label, tries = 100) => {
    for (let n = 0; n < tries; n++) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    throw new Error(
      "Timed out waiting for " +
        label +
        "\n" +
        (
          await app.evaluate(
            "(document.querySelector('[role=dialog]') ?? document.querySelector('#workspace') ?? document.body).innerText",
          )
        ).slice(0, 2000),
    );
  };
  const control = (labelText, scope) => `(() => {
      const root = ${scope ? `document.querySelector(${JSON.stringify(scope)})` : "document"};
      const label = [...root.querySelectorAll('label')].find((l) => l.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
      return label ? label.control : null; })()`;
  const value = (labelText) =>
    app.evaluate(`${control(labelText, "[role=dialog]")}?.value ?? null`);
  const setField = async (labelText, text, scope = "[role=dialog]") => {
    const found = await app.evaluate(
      `(() => { const c = ${control(labelText, scope)}; if (!c) return false; c.focus(); return true; })()`,
    );
    assert(found, `field ${labelText}`);
    await app.selectAll();
    await app.key("Backspace");
    if (text) await app.typeText(text);
  };
  const heading = (text) =>
    `document.querySelector('main h1')?.textContent === ${JSON.stringify(text)}`;
  const record = (token) =>
    call(token, "GET", `/customers/${customerId}?organizationId=${organizationId}`);

  try {
    await waitFor(
      "!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')",
      "app ready",
    );
    if (!(await app.evaluate("!!document.querySelector('nav[aria-label=Primary]')"))) {
      await setField("Email", OWNER.email, "");
      await setField("Password", OWNER.password, "");
      await app.key("Enter");
      await waitFor("!!document.querySelector('nav[aria-label=Primary]')", "signed in");
    }

    await app.evaluate(`location.hash = "#/customers/${customerId}"`);
    await waitFor(heading("Tour Customer Ltd"), "customer record");
    await app.click("button", "Edit");
    await waitFor(
      "document.querySelector('[role=dialog]')?.innerText.includes('Edit customer')",
      "edit dialog",
    );
    await setField("Phone", "0100 000 000");

    // Another person, in their own session, renames the customer.
    const other = (await call(null, "POST", "/auth/login", OWNER)).token;
    const before = await record(other);
    await call(other, "PATCH", `/customers/${customerId}`, {
      organizationId,
      name: "Renamed Elsewhere Ltd",
      version: before.version,
    });

    // It arrives on its own, through the stream; the dialog keeps the typing.
    await waitFor(heading("Renamed Elsewhere Ltd"), "live rename on the open record", 150);
    assert.equal(await value("Phone"), "0100 000 000", "typing kept");
    assert.equal(await value("Name"), "Tour Customer Ltd", "form did not follow");
    await app.shot("live-01-renamed-behind-dialog");

    // Saving from the outdated copy is refused and nothing is written.
    await app.click("[role=dialog] button", "Save changes");
    await waitFor(
      "document.querySelector('[role=dialog]')?.innerText.includes('Someone else changed this customer after you opened it')",
      "conflict notice",
    );
    await app.shot("live-02-conflict");
    const untouched = await record(other);
    assert.equal(untouched.name, "Renamed Elsewhere Ltd");
    assert.equal(untouched.phone, null, "refused save wrote nothing");
    assert.equal(untouched.version, before.version + 1);

    // Reload brings in their change; the edit is made again and saved.
    await app.click("[role=dialog] button", "Reload");
    await waitFor(
      `${control("Name", "[role=dialog]")}?.value === "Renamed Elsewhere Ltd"`,
      "reloaded form",
    );
    assert.equal(await value("Phone"), "", "reload replaced the typing");
    await setField("Phone", "0100 000 000");
    await app.click("[role=dialog] button", "Save changes");
    await waitFor("!document.querySelector('[role=dialog]')", "dialog closed");
    const saved = await record(other);
    assert.equal(saved.name, "Renamed Elsewhere Ltd", "their change kept");
    assert.equal(saved.phone, "0100 000 000", "my change saved");
    assert.equal(saved.version, before.version + 2);
    await waitFor("document.querySelector('#workspace')?.innerText.includes('0100 000 000')", "saved phone shown");
    await app.shot("live-03-saved");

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
  console.log(
    "ok - live updates: rename arrives live behind an open editor, typing kept, outdated save refused, reload and retry saved",
  );
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    stopApi();
    fs.rmSync(profile, { recursive: true, force: true });
  });
