// Development-only runtime verification of the built desktop shell.
//
//   node scripts/smoke-electron.cjs [--size=1366x768 ...] [--expect=connected|unavailable]
//
// Launches the built app once per window size with loopback remote debugging,
// waits for the API indicator to settle, checks the shell's structure,
// security posture and overflow, captures a screenshot into .artifacts/, and
// exits non-zero on any failure. Normal dev/start scripts never enable remote
// debugging. This script manages no API process.
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const DEFAULT_SIZES = ["1366x768", "1440x900", "1920x1080"];
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseArgs(argv) {
  const sizes = [];
  let expect = null;
  for (const arg of argv) {
    const size = /^--size=(\d{3,5}x\d{3,5})$/.exec(arg);
    const exp = /^--expect=(connected|unavailable)$/.exec(arg);
    if (size) sizes.push(size[1]);
    else if (exp) expect = exp[1];
    else throw new Error("Unknown argument: " + arg);
  }
  return { sizes: sizes.length ? sizes : DEFAULT_SIZES, expect };
}

async function connect(child, getLogs) {
  let endpoint;
  for (let n = 0; n < 150; n++) {
    endpoint = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(
      getLogs(),
    );
    if (endpoint) break;
    if (child.exitCode !== null)
      throw new Error("Electron exited:\n" + getLogs());
    await pause(100);
  }
  assert(endpoint, "DevTools endpoint unavailable:\n" + getLogs());
  let target;
  for (let n = 0; n < 100; n++) {
    const targets = await (
      await fetch("http://127.0.0.1:" + endpoint[1] + "/json/list")
    ).json();
    target = targets.find(
      (t) => t.type === "page" && t.url.startsWith("file:"),
    );
    if (target) break;
    await pause(100);
  }
  assert(target, "Renderer target unavailable");
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let seq = 0;
  const pending = new Map();
  const events = [];
  ws.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const entry = pending.get(message.id);
      if (!entry) return;
      pending.delete(message.id);
      message.error
        ? entry.reject(new Error(JSON.stringify(message.error)))
        : entry.resolve(message.result);
    } else events.push(message);
  });
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const result = await call("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (result.exceptionDetails)
      throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result?.value;
  };
  return { ws, call, evaluate, events };
}

function consoleProblems(events) {
  return events
    .filter(
      (e) =>
        e.method === "Runtime.exceptionThrown" ||
        (e.method === "Runtime.consoleAPICalled" &&
          ["error", "warning", "assert"].includes(e.params.type)) ||
        (e.method === "Log.entryAdded" &&
          ["error", "warning"].includes(e.params.entry.level)),
    )
    .map((e) =>
      e.method === "Runtime.exceptionThrown"
        ? "exception: " + (e.params.exceptionDetails.text ?? "")
        : e.method === "Log.entryAdded"
          ? e.params.entry.level + ": " + e.params.entry.text
          : e.params.type +
            ": " +
            e.params.args.map((a) => a.value ?? a.description).join(" "),
    );
}

const DIAGNOSTICS = `(() => {
  const indicator = document.querySelector('[data-connection]');
  const root = document.documentElement;
  const workspace = document.getElementById('workspace');
  return {
    connection: indicator ? indicator.dataset.connection : null,
    indicatorText: indicator ? indicator.textContent : null,
    node: typeof require,
    process: typeof process,
    bridge: Object.keys(window.accountant || {}).sort(),
    identity: Object.keys((window.accountant && window.accountant.identity) || {}).sort(),
    authenticated: !!document.querySelector('nav[aria-label="Primary"]'),
    identityScreen: document.querySelector('#identity-title')?.textContent ?? null,
    tabs: [...document.querySelectorAll('[role=tab]')].map((t) => t.textContent),
    viewport: { width: root.clientWidth, height: root.clientHeight },
    documentOverflowX: root.scrollWidth > root.clientWidth,
    workspaceOverflowX: workspace ? workspace.scrollWidth > workspace.clientWidth : null,
    landmarks: {
      banner: !!document.querySelector('header[role="banner"]'),
      navigation: !!document.querySelector('nav[aria-label="Primary"]'),
      main: !!document.querySelector('main#workspace'),
    },
    heading: document.querySelector('main h1')?.textContent ?? null,
    startup: document.body.textContent.includes('Starting Accountant'),
    activeNav: [...document.querySelectorAll('[aria-current="page"]')].map((e) => e.textContent),
    inertNav: [...document.querySelectorAll('[aria-disabled="true"]')].map((e) => e.textContent),
    links: [...document.querySelectorAll('nav a[href]')].map((a) => a.getAttribute('href')),
  };
})()`;

async function runOnce(size, expect) {
  const env = { ...process.env, DESKTOP_WINDOW_SIZE: size };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(require("electron"), [".", "--remote-debugging-port=0"], {
    cwd: path.join(__dirname, ".."),
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => (logs += chunk));
  child.stderr.on("data", (chunk) => (logs += chunk));
  let session;
  try {
    session = await connect(child, () => logs);
    const { call, evaluate, events } = session;
    // Enabling Runtime while the initial document is still loading makes
    // Electron bootstrap its sandbox bundle for a context that has no startup
    // data, which logs an internal error that never occurs in normal launches.
    // Wait for the real document first; buffered console output is still
    // replayed when the domains are enabled.
    for (let n = 0; n < 150; n++) {
      if (
        await evaluate(
          "document.readyState === 'complete' && !!document.querySelector('[data-connection]')",
        )
      )
        break;
      await pause(100);
    }
    await call("Runtime.enable");
    await call("Log.enable");
    await call("Page.enable");
    let state;
    for (let n = 0; n < 150; n++) {
      state = await evaluate(DIAGNOSTICS);
      if (state.connection && state.connection !== "checking" && !state.startup)
        break;
      await pause(100);
    }
    assert(state && state.connection, "Connection indicator never rendered");
    assert.notEqual(
      state.connection,
      "checking",
      "Connection check never settled",
    );
    if (expect) assert.equal(state.connection, expect, JSON.stringify(state));
    assert.equal(state.node, "undefined", "require leaked into renderer");
    assert.equal(state.process, "undefined", "process leaked into renderer");
    // The fixed bridge surface: startup, health, identity, the five master-data
    // namespaces, the ledger, payroll, the fixed branch/approval/audit
    // controls namespace, bank reconciliation and the live-update subscription.
    // Nothing generic, nothing else.
    assert.deepEqual(state.bridge, [
      "access",
      "accountingSettings",
      "accounts",
      "bankAccounts",
      "checkHealth",
      "company",
      "controls",
      "customers",
      "documents",
      "getStartupInfo",
      "identity",
      "ledger",
      "liveUpdates",
      "payroll",
      "periods",
      "productServices",
      "reconciliation",
      "suppliers",
    ]);
    assert.deepEqual(state.identity, [
      "acceptInvitation",
      "bootstrapStatus",
      "createCompany",
      "getState",
      "refresh",
      "selectOrganization",
      "signIn",
      "signOut",
      "subscribe",
    ]);
    assert.equal(
      state.documentOverflowX,
      false,
      "document overflows horizontally",
    );
    if (state.authenticated) {
      assert.equal(
        state.workspaceOverflowX,
        false,
        "workspace overflows horizontally",
      );
      assert.deepEqual(state.landmarks, {
        banner: true,
        navigation: true,
        main: true,
      });
      assert.equal(state.heading, "Dashboard");
      assert.deepEqual(state.activeNav, ["Dashboard"]);
      // Every sidebar entry is a real destination the membership may view; the
      // last one is the development-only UI Lab.
      assert.equal(state.links[0], "#/");
      assert.equal(state.links[state.links.length - 1], "#/lab");
      assert.equal(state.links.length > 2, true, JSON.stringify(state.links));
      assert.equal(
        new Set(state.links).size,
        state.links.length,
        "duplicate sidebar links",
      );
      assert.equal(
        state.inertNav.length,
        0,
        `no inert module entries expected: ${JSON.stringify(state.inertNav)}`,
      );
    } else {
      // No stored session: the focused identity surface, nothing of the shell.
      assert.equal(
        state.identityScreen,
        "Accountant",
        "identity screen expected",
      );
      assert.equal(
        state.landmarks.banner,
        false,
        "no top bar before authentication",
      );
      assert.equal(
        state.landmarks.navigation,
        false,
        "no sidebar before authentication",
      );
      assert.equal(state.tabs.includes("Sign in"), true);
      assert.equal(
        state.inertNav.length,
        0,
        "no module previews before authentication",
      );
    }
    const problems = consoleProblems(events);
    assert.deepEqual(
      problems,
      [],
      "console problems: " + JSON.stringify(problems),
    );
    // Intentional CSP probe after the console audit: renderer networking must be refused.
    const cspBlocked = await evaluate(
      "fetch('https://example.invalid/').then(() => false).catch(() => true)",
    );
    assert.equal(cspBlocked, true, "renderer fetch was not blocked by CSP");
    const image = await call("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(".artifacts", { recursive: true });
    const file = `.artifacts/shell-${size}-${state.connection}.png`;
    fs.writeFileSync(file, Buffer.from(image.data, "base64"));
    return { size, ...state, cspBlocked, screenshot: file };
  } finally {
    if (session) session.ws.close();
    fs.mkdirSync(".artifacts", { recursive: true });
    fs.writeFileSync(`.artifacts/electron-${size}.log`, logs);
    if (child.exitCode === null) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
  }
}

(async () => {
  const { sizes, expect } = parseArgs(process.argv.slice(2));
  const results = [];
  for (const size of sizes) results.push(await runOnce(size, expect));
  fs.writeFileSync(
    ".artifacts/smoke-results.json",
    JSON.stringify(results, null, 2),
  );
  for (const r of results)
    console.log(
      `${r.size}: viewport ${r.viewport.width}x${r.viewport.height}, connection=${r.connection}, ` +
        `${r.authenticated ? "authenticated shell" : "identity screen"}, ` +
        `overflow=${r.documentOverflowX}/${r.workspaceOverflowX}, csp-blocked=${r.cspBlocked}, ${r.screenshot}`,
    );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
