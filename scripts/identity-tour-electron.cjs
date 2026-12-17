// Development-only runtime verification of Phase 3 identity flows against a
// real, unmodified accountant-api instance running on a disposable database
// (see phase3-test-api.cjs). Drives the built desktop with real keyboard and
// mouse events over loopback remote debugging, across several launches of an
// isolated profile directory. Fictional data only. Exits non-zero on failure.
//
//   node scripts/identity-tour-electron.cjs
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { launch, tour: labTour } = require("./lab-tour-electron.cjs");
const harness = require("./phase3-test-api.cjs");

const API = `http://127.0.0.1:${harness.TEST_PORT}/api/v1`;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-phase3-"));
const OWNER = {
  email: "owner@example.test",
  password: "correct horse battery staple",
  first: "Test",
  last: "Owner",
};
const MEMBER = {
  email: "member@example.test",
  password: "another long passphrase",
  first: "Sample",
  last: "Member",
};
const COMPANY = "Example Test Company";
const COMPANY_B = "Second Test Company";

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
      const response = await fetch(`${API}/health`);
      if (response.ok) return;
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
  for (let n = 0; n < 50; n++) {
    try {
      await fetch(`${API}/health`);
      await pause(100);
    } catch {
      return;
    }
  }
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

/** Test-operator helper: sign in through the API to issue invitations. */
async function operatorToken(user) {
  const result = await json("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: user.email, password: user.password }),
  });
  assert.equal(result.status, 200, "operator login");
  return result.body.data.token;
}

async function invite(token, organizationId, email, role) {
  const result = await json("/organization/invitations", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ organizationId, email, role }),
  });
  assert.equal(result.status, 201, "invitation issued");
  return result.body.data.token;
}

async function open(size = "1366x768") {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const app = await launch(size);
  const identityState = () =>
    app.evaluate("window.accountant.identity.getState()");
  const waitFor = async (expression, label, tries = 80) => {
    for (let n = 0; n < tries; n++) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    throw new Error(
      "Timed out waiting for " +
        label +
        "\n" +
        (await app.evaluate("document.body.innerText")).slice(0, 600),
    );
  };
  const setField = async (labelText, value) => {
    const found = await app.evaluate(`(() => {
      const label = [...document.querySelectorAll('label')].find((l) => l.textContent.replace('*','').trim() === ${JSON.stringify(labelText)});
      if (!label || !label.control) return false; label.control.focus(); return true; })()`);
    assert(found, `field ${labelText}`);
    await app.selectAll();
    await app.key("Backspace");
    if (value) await app.typeText(value);
  };
  const tabsText = () =>
    app.evaluate(
      "[...document.querySelectorAll('[role=tab]')].map((t) => t.textContent)",
    );
  const noticeText = () =>
    app.evaluate(
      "[...document.querySelectorAll('.notice__title')].map((n) => n.textContent).join(' | ')",
    );
  const submit = () => app.click("button[type=submit]");
  return {
    ...app,
    identityState,
    waitFor,
    setField,
    tabsText,
    noticeText,
    submit,
  };
}

const shell =
  "!!document.querySelector('nav[aria-label=Primary]') && document.querySelector('main h1')?.textContent === 'Financial overview'";
const signInScreen =
  "!!document.querySelector('#identity-title') && !document.querySelector('nav[aria-label=Primary]')";

async function scenarioFreshInstall() {
  const app = await open();
  try {
    await app.waitFor(signInScreen, "sign-in screen");
    assert.deepEqual(await app.tabsText(), [
      "Sign in",
      "Create company account",
      "Accept invitation",
    ]);
    assert.equal(
      await app.evaluate("!!document.querySelector('.sidebar')"),
      false,
      "no sidebar before authentication",
    );
    await app.shot("identity-fresh-01-signin");

    // Create Company Account with the API's real fields.
    await app.click("[role=tab]", "Create company account");
    await app.setField("Company name", COMPANY);
    await app.evaluate(
      "[...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('Country')).control.focus()",
    );
    await app.typeText("Nigeria");
    await pause(100);
    await app.key("Enter");
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('Currency')).control.value",
      ),
      "NGN",
      "currency filled from country",
    );
    await app.setField("First name", OWNER.first);
    await app.setField("Last name", OWNER.last);
    await app.setField("Email", OWNER.email);
    await app.setField("Password", OWNER.password);
    await app.setField("Confirm password", "mismatch mismatch");
    await app.shot("identity-fresh-02-create-company");
    await app.submit();
    await pause(150);
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('.field__error')].map((e) => e.textContent).join()",
      ),
      "Passwords do not match.",
    );
    assert.equal(
      (await app.active()).label,
      await app.evaluate(
        "[...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('Confirm')).control.id",
      ),
      "focus on confirm",
    );
    await app.setField("Confirm password", OWNER.password);
    await app.submit();
    await app.waitFor(
      "document.querySelector('[role=tab][aria-selected=true]')?.textContent === 'Sign in'",
      "back on sign in",
    );
    assert.match(await app.noticeText(), /Company created\. Sign in/);
    assert.equal(
      await app.evaluate(
        "document.querySelector('input[type=email], input[autocomplete=username]').value",
      ),
      OWNER.email,
      "email prefilled",
    );
    assert.deepEqual(
      await app.tabsText(),
      ["Sign in", "Accept invitation"],
      "create company gone after initialization",
    );
    await app.shot("identity-fresh-03-created");
    const status = await json("/auth/bootstrap-status");
    assert.deepEqual(status.body.data, {
      available: false,
      state: "initialized",
      requiresSetupCode: false,
    });

    // Invalid credentials.
    await app.setField("Password", "wrong password here");
    await app.submit();
    await app.waitFor(
      "!!document.querySelector('.notice--danger')",
      "invalid credentials notice",
    );
    assert.equal(await app.noticeText(), "The email or password is incorrect.");
    assert.equal(
      await app.evaluate(
        "document.querySelector('input[type=password]').value",
      ),
      "",
      "password cleared",
    );
    assert.equal(
      await app.evaluate(
        "document.querySelector('input[autocomplete=username]').value",
      ),
      OWNER.email,
      "email kept",
    );
    await app.shot("identity-fresh-04-invalid-credentials");

    // Valid sign in with Enter.
    await app.setField("Password", OWNER.password);
    await app.key("Enter");
    await app.waitFor(shell, "authenticated shell");
    const state = await app.identityState();
    assert.equal(state.status, "authenticated");
    assert.equal(state.user.email, OWNER.email);
    assert.equal(state.memberships.length, 1);
    assert.equal(state.memberships[0].role, "owner");
    assert(
      state.memberships[0].permissions.includes("organization.manage_members"),
    );
    assert.equal(
      JSON.stringify(state).includes("token"),
      false,
      "no token field in renderer state",
    );
    assert.equal(
      await app.evaluate(
        "document.querySelector('.topbar__company')?.textContent",
      ),
      COMPANY,
    );
    assert.equal(
      await app.evaluate("!!document.querySelector('.topbar__company-switch')"),
      false,
      "single org: no switcher control",
    );
    assert.equal(
      await app.evaluate(
        "document.querySelector('.topbar__user-name')?.textContent",
      ),
      `${OWNER.first} ${OWNER.last}`,
    );
    assert.equal(
      fs.existsSync(path.join(profile, "session.bin")),
      true,
      "encrypted session stored",
    );
    const stored = fs.readFileSync(path.join(profile, "session.bin"));
    assert.equal(
      /^[A-Za-z0-9_-]{43}$/.test(stored.toString("utf8")),
      false,
      "session file is not plaintext",
    );
    await app.shot("identity-fresh-05-shell");
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function scenarioRestartWithSession() {
  const app = await open();
  try {
    await app.waitFor(shell, "shell restored from stored session");
    assert.equal((await app.identityState()).user.email, OWNER.email);
    await app.shot("identity-restart-01-restored");
    // User menu: identity block and Sign out.
    await app.click("button.topbar__user");
    await pause(150);
    assert.match(
      await app.evaluate(
        "document.querySelector('.menu__identity')?.textContent",
      ),
      new RegExp(OWNER.email),
    );
    await app.shot("identity-restart-02-user-menu");
    await app.key("Escape");
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function scenarioSessionExpiry() {
  await harness.sql(
    "UPDATE auth_sessions SET expires_at = created_at + interval '1 millisecond' WHERE revoked_at IS NULL",
  );
  const app = await open();
  try {
    await app.waitFor(signInScreen, "sign in after expired session");
    assert.equal(
      await app.noticeText(),
      "Your session has expired. Sign in again to continue.",
    );
    assert.equal(
      fs.existsSync(path.join(profile, "session.bin")),
      false,
      "expired session cleared",
    );
    assert.deepEqual(
      await app.tabsText(),
      ["Sign in", "Accept invitation"],
      "initialized instance never reopens setup",
    );
    await app.shot("identity-expiry-01-notice");
    // Sign in again, then expire while running and revalidate centrally.
    await app.setField("Email", OWNER.email);
    await app.setField("Password", OWNER.password);
    await app.submit();
    await app.waitFor(shell, "shell");
    await harness.sql(
      "UPDATE auth_sessions SET expires_at = created_at + interval '1 millisecond' WHERE revoked_at IS NULL",
    );
    await app.evaluate("window.accountant.identity.refresh()");
    await app.waitFor(
      signInScreen,
      "central expiry handling returns to sign in",
    );
    assert.equal(
      await app.noticeText(),
      "Your session has expired. Sign in again to continue.",
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function scenarioLogout() {
  const app = await open();
  try {
    await app.waitFor(signInScreen, "sign in");
    await app.setField("Email", OWNER.email);
    await app.setField("Password", OWNER.password);
    await app.submit();
    await app.waitFor(shell, "shell");
    await app.click("button.topbar__user");
    await pause(120);
    await app.click("[role=menuitem]", "Sign out");
    await app.waitFor(signInScreen, "signed out");
    assert.equal(await app.noticeText(), "You have signed out.");
    assert.equal(
      fs.existsSync(path.join(profile, "session.bin")),
      false,
      "local session cleared",
    );
    const revoked = await harness.sql(
      "SELECT count(*)::int AS n FROM auth_sessions WHERE revoked_at IS NULL AND expires_at > now()",
    );
    assert.equal(revoked[0].n, 0, "server session revoked");
    await app.shot("identity-logout-01");
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
  const again = await open();
  try {
    await again.waitFor(signInScreen, "still signed out after restart");
    assert.equal(
      await again.evaluate(
        "!!document.querySelector('nav[aria-label=Primary]')",
      ),
      false,
    );
  } finally {
    await again.close();
  }
}

async function scenarioInvitations() {
  const owner = await operatorToken(OWNER);
  const organizations = await harness.sql(
    "SELECT id FROM organizations ORDER BY created_at",
  );
  const orgA = organizations[0].id;
  const valid = await invite(owner, orgA, MEMBER.email, "bookkeeper");
  const expired = await invite(owner, orgA, "expired@example.test", "auditor");
  await harness.sql(
    "UPDATE organization_invitations SET expires_at = created_at + interval '1 millisecond' WHERE email = 'expired@example.test'",
  );
  const app = await open();
  try {
    await app.waitFor(signInScreen, "sign in");
    await app.click("[role=tab]", "Accept invitation");
    // Invalid code (well-formed but unknown).
    await app.setField("Invitation code", "A".repeat(43));
    await app.setField("First name", MEMBER.first);
    await app.setField("Password", MEMBER.password);
    await app.setField("Confirm password", MEMBER.password);
    await app.submit();
    await app.waitFor(
      "!!document.querySelector('.notice--danger')",
      "invalid invitation notice",
    );
    assert.equal(
      await app.noticeText(),
      "This invitation is not valid. It may have been revoked.",
    );
    // Expired code.
    await app.setField("Invitation code", expired);
    await app.setField("Password", MEMBER.password);
    await app.setField("Confirm password", MEMBER.password);
    await app.submit();
    await app.waitFor(
      "document.querySelector('.notice__title')?.textContent.includes('expired')",
      "expired notice",
    );
    assert.equal(
      await app.noticeText(),
      "This invitation has expired. Ask for a new one.",
    );
    await app.shot("identity-invite-01-expired");
    // Valid code creates the new user.
    await app.setField("Invitation code", valid);
    await app.setField("Last name", MEMBER.last);
    await app.setField("Password", MEMBER.password);
    await app.setField("Confirm password", MEMBER.password);
    await app.submit();
    await app.waitFor(
      "document.querySelector('[role=tab][aria-selected=true]')?.textContent === 'Sign in'",
      "accepted",
    );
    assert.equal(
      await app.noticeText(),
      "Invitation accepted. Sign in with the email it was sent to.",
    );
    await app.shot("identity-invite-02-accepted");
    // Re-using the accepted code as the (now existing) user is refused clearly.
    await app.setField("Email", MEMBER.email);
    await app.setField("Password", MEMBER.password);
    await app.submit();
    await app.waitFor(shell, "member shell");
    const state = await app.identityState();
    assert.equal(state.memberships[0].role, "bookkeeper");
    assert(state.memberships[0].permissions.includes("invoices.view"));
    assert(
      !state.memberships[0].permissions.includes("invoices.post"),
      "bookkeeper lacks invoices.post",
    );
    await app.click("button.topbar__user");
    await pause(120);
    await app.click("[role=menuitem]", "Accept invitation…");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "invitation dialog",
    );
    await app.setField("Invitation code", valid);
    await app.submit();
    await app.waitFor(
      "!!document.querySelector('[role=dialog] .notice--danger')",
      "already used",
    );
    assert.match(
      await app.evaluate(
        "document.querySelector('[role=dialog] .notice__title').textContent",
      ),
      /already been accepted/,
    );
    await app.shot("identity-invite-03-already-used");
    // The dialog closes with Cancel, with the header Close button, and with Escape.
    await app.click("[role=dialog] button", "Cancel");
    await app.waitFor(
      "!document.querySelector('[role=dialog]')",
      "dialog closed by Cancel",
    );
    assert.match(
      (await app.active()).label,
      /Account menu/,
      "focus returned to the opener",
    );
    await app.click("button.topbar__user");
    await pause(120);
    await app.click("[role=menuitem]", "Accept invitation…");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "dialog reopened",
    );
    assert.equal(
      (await app.active()).label,
      await app.evaluate(
        "[...document.querySelectorAll('label')].find((l) => l.textContent.startsWith('Invitation code')).control.id",
      ),
      "initial focus on the code field",
    );
    await app.shot("identity-invite-04-dialog-close-controls");
    await app.click("[role=dialog] button", "Close dialog");
    await app.waitFor(
      "!document.querySelector('[role=dialog]')",
      "dialog closed by header button",
    );
    await app.click("button.topbar__user");
    await pause(120);
    await app.click("[role=menuitem]", "Accept invitation…");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "dialog reopened",
    );
    await app.key("Escape");
    await app.waitFor(
      "!document.querySelector('[role=dialog]')",
      "dialog closed by Escape",
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function scenarioOrganizations() {
  // Fixture: a second organization where the member is an admin (the API has
  // no route that creates additional organizations).
  const [{ id: memberId }] = await harness.sql(
    "SELECT id FROM users WHERE email = $1",
    [MEMBER.email],
  );
  const [{ id: orgB }] = await harness.sql(
    "INSERT INTO organizations(name, country_code, currency_code) VALUES ($1, 'NG', 'NGN') RETURNING id",
    [COMPANY_B],
  );
  await harness.sql(
    "INSERT INTO organization_privacy_settings(organization_id) VALUES ($1)",
    [orgB],
  );
  await harness.sql(
    "INSERT INTO organization_members(organization_id, user_id, role) VALUES ($1, $2, 'admin')",
    [orgB, memberId],
  );

  const app = await open();
  try {
    await app.waitFor(shell, "member shell (stored session)");
    // Memberships reload on demand; the switcher appears with two companies.
    await app.evaluate("window.accountant.identity.refresh()");
    await app.waitFor(
      "!!document.querySelector('.topbar__company-switch')",
      "switcher visible",
    );
    await app.click("button.topbar__company-switch");
    await pause(150);
    assert.deepEqual(
      await app.evaluate(
        "[...document.querySelectorAll('[role=menuitemradio]')].map((i) => i.textContent + (i.getAttribute('aria-checked') === 'true' ? ' *' : ''))",
      ),
      [`${COMPANY} *`, COMPANY_B],
    );
    await app.shot("identity-org-01-switcher-open");
    await app.key("ArrowDown");
    await app.key("Enter");
    await app.waitFor(
      `document.querySelector('.topbar__company')?.textContent === ${JSON.stringify(COMPANY_B)}`,
      "switched to B",
    );
    let state = await app.identityState();
    assert.equal(state.activeOrganizationId, orgB);
    const active = state.memberships.find((m) => m.id === orgB);
    assert.equal(active.role, "admin");
    assert(
      active.permissions.includes("invoices.post"),
      "admin permissions loaded for B",
    );
    assert.equal(
      JSON.parse(
        fs.readFileSync(path.join(profile, "preferences.json"), "utf8"),
      ).activeOrganizationId,
      orgB,
    );
    await app.shot("identity-org-02-switched");

    // Existing-user invitation through the user menu: the admin of B invites the owner.
    const member = await operatorToken(MEMBER);
    const code = await invite(member, orgB, OWNER.email, "auditor");
    await app.click("button.topbar__user");
    await pause(120);
    await app.click("[role=menuitem]", "Sign out");
    await app.waitFor(signInScreen, "signed out");
    await app.setField("Email", OWNER.email);
    await app.setField("Password", OWNER.password);
    await app.submit();
    await app.waitFor(shell, "owner shell");
    await app.click("button.topbar__user");
    await pause(120);
    await app.click("[role=menuitem]", "Accept invitation…");
    await app.waitFor("!!document.querySelector('[role=dialog]')", "dialog");
    await app.setField("Invitation code", code);
    await app.submit();
    await app.waitFor(
      "document.querySelector('[role=dialog] .notice')?.textContent.includes('Invitation accepted')",
      "accepted as existing user",
    );
    await app.key("Escape");
    await app.waitFor(
      "!!document.querySelector('.topbar__company-switch')",
      "owner now has two companies",
    );
    state = await app.identityState();
    assert.deepEqual(
      state.memberships.map((m) => m.name).sort(),
      [COMPANY, COMPANY_B].sort(),
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }

  // Stale saved organization: the owner's preference points at B; revoke it.
  const owner2 = await open();
  try {
    await owner2.waitFor(shell, "owner shell");
    await owner2.click("button.topbar__company-switch");
    await pause(120);
    await owner2.click("[role=menuitemradio]", COMPANY_B);
    await owner2.waitFor(
      `document.querySelector('.topbar__company')?.textContent === ${JSON.stringify(COMPANY_B)}`,
      "on B",
    );
  } finally {
    await owner2.close();
  }
  const [{ id: ownerId }] = await harness.sql(
    "SELECT id FROM users WHERE email = $1",
    [OWNER.email],
  );
  await harness.sql(
    "UPDATE organization_members SET status = 'inactive' WHERE organization_id = $1 AND user_id = $2",
    [orgB, ownerId],
  );
  const owner3 = await open();
  try {
    await owner3.waitFor(shell, "owner shell after membership revoked");
    assert.equal(
      await owner3.evaluate(
        "document.querySelector('.topbar__company')?.textContent",
      ),
      COMPANY,
      "stale saved org not used",
    );
    const state = await owner3.identityState();
    assert.equal(state.memberships.length, 1);
    assert.equal(
      await owner3.evaluate(
        "!!document.querySelector('.topbar__company-switch')",
      ),
      false,
    );
    await owner3.shot("identity-org-03-stale-fallback");
    assert.deepEqual(owner3.problems(), []);
  } finally {
    await owner3.close();
  }
}

async function scenarioApiUnavailable() {
  const app = await open();
  try {
    await app.waitFor(shell, "shell");
    await stopApi();
    // A workspace request made while the service is down fails in the module
    // that asked for it. The session is kept, the shell stays, and the raw
    // transport error never reaches the screen.
    await app.evaluate("location.hash = '#/customers'");
    await app.waitFor(
      "/could not be loaded|unavailable/i.test(document.querySelector('#workspace')?.innerText ?? '')",
      "workspace failure",
    );
    assert.equal(
      (await app.identityState()).status,
      "authenticated",
      "session kept while API down",
    );
    assert.equal(
      await app.evaluate("!!document.querySelector('nav[aria-label=Primary]')"),
      true,
      "shell intact",
    );
    assert.equal(
      await app.evaluate("document.body.innerText.includes('ECONNREFUSED')"),
      false,
    );
    await app.shot("identity-offline-01-authenticated");
    await startApi();
    await app.click("button", "Retry");
    await app.waitFor(
      "!!document.querySelector('table[role=grid]')",
      "workspace recovered",
      200,
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
  // Startup while the API is down: stored session is kept and re-validated on Retry.
  await stopApi();
  const app2 = await open();
  try {
    await app2.waitFor(
      "document.querySelector('#unavailable-title')?.textContent === 'Accounting service unavailable'",
      "unavailable screen",
    );
    assert.equal(
      fs.existsSync(path.join(profile, "session.bin")),
      true,
      "session retained",
    );
    await app2.shot("identity-offline-02-startup");
    await startApi();
    await app2.click("button", "Retry");
    await app2.waitFor(shell, "retry restores the authenticated shell");
    // Lab still available while authenticated in development.
    await app2.evaluate("location.hash = '#/lab'");
    await app2.waitFor(
      "document.querySelector('main h1')?.textContent === 'UI Lab'",
      "lab",
    );
    assert.deepEqual(app2.problems(), []);
  } finally {
    await app2.close();
  }
}

async function scenarioLab() {
  // Full Phase 2 interaction tour inside the authenticated shell (stored session).
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const result = await labTour("1366x768", true);
  assert.deepEqual(result.problems, [], "lab tour console problems");
}

async function scenarioSizes() {
  for (const size of ["1440x900", "1920x1080"]) {
    const app = await open(size);
    try {
      await app.waitFor(shell, "shell");
      const overflow = await app.overflow();
      assert.equal(overflow.document, false);
      assert.equal(overflow.workspace, false);
      await app.shot(`identity-shell-${size}`);
      await app.click("button.topbar__user");
      await pause(120);
      await app.click("[role=menuitem]", "Sign out");
      await app.waitFor(signInScreen, "sign in");
      await app.shot(`identity-signin-${size}`);
      console.log(
        `${size}: viewport ${overflow.viewport.width}x${overflow.viewport.height} ok`,
      );
    } finally {
      await app.close();
    }
    const back = await open(size);
    try {
      await back.waitFor(signInScreen, "sign in");
      await back.setField("Email", OWNER.email);
      await back.setField("Password", OWNER.password);
      await back.submit();
      await back.waitFor(shell, "shell");
    } finally {
      await back.close();
    }
  }
}

(async () => {
  await harness.reset();
  await startApi();
  const steps = [
    [
      "fresh install → create company → invalid + valid sign in",
      scenarioFreshInstall,
    ],
    ["restart with valid session, user menu", scenarioRestartWithSession],
    [
      "session expiry (restart and central revalidation)",
      scenarioSessionExpiry,
    ],
    [
      "logout revokes and clears; stays signed out after restart",
      scenarioLogout,
    ],
    [
      "invitations: invalid, expired, accepted, already used, existing-user",
      scenarioInvitations,
    ],
    [
      "organizations: switcher, permissions reload, existing-user invite, stale saved org",
      scenarioOrganizations,
    ],
    [
      "API unavailable while authenticated and at startup; reconnect; lab",
      scenarioApiUnavailable,
    ],
    ["window sizes", scenarioSizes],
    ["Phase 2 Component Lab tour while signed in", scenarioLab],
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
