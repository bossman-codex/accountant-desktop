// Development-only interaction tour of the UI Lab in the real Electron build.
//
//   node scripts/lab-tour-electron.cjs [--size=1366x768 ...]
//
// Drives the built app through the Component Lab with real keyboard and mouse
// events over loopback remote debugging, asserts the outcomes, records
// screenshots in .artifacts/, and fails on any console error. Normal dev/start
// scripts never enable remote debugging. Nothing here touches the API.
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const KEYS = {
  Tab: { code: "Tab", keyCode: 9 },
  Enter: { code: "Enter", keyCode: 13, text: "\r" },
  Escape: { code: "Escape", keyCode: 27 },
  ArrowDown: { code: "ArrowDown", keyCode: 40 },
  ArrowUp: { code: "ArrowUp", keyCode: 38 },
  ArrowLeft: { code: "ArrowLeft", keyCode: 37 },
  ArrowRight: { code: "ArrowRight", keyCode: 39 },
  Backspace: { code: "Backspace", keyCode: 8 },
};

async function launch(size) {
  const env = { ...process.env, DESKTOP_WINDOW_SIZE: size };
  delete env.ELECTRON_RUN_AS_NODE;
  const args = [".", "--remote-debugging-port=0"];
  if (env.DESKTOP_DISABLE_GPU === "1") args.push("--disable-gpu");
  const child = spawn(require("electron"), args, {
    cwd: path.join(__dirname, ".."),
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let logs = "";
  child.stdout.on("data", (chunk) => (logs += chunk));
  child.stderr.on("data", (chunk) => (logs += chunk));
  let endpoint;
  for (let n = 0; n < 150 && !endpoint; n++) {
    endpoint = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(logs);
    if (!endpoint) await pause(100);
    if (child.exitCode !== null) throw new Error("Electron exited:\n" + logs);
  }
  assert(endpoint, "DevTools endpoint unavailable");
  let target;
  for (let n = 0; n < 100 && !target; n++) {
    const targets = await (
      await fetch(`http://127.0.0.1:${endpoint[1]}/json/list`)
    ).json();
    target = targets.find(
      (t) => t.type === "page" && t.url.startsWith("file:"),
    );
    if (!target) await pause(100);
  }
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
  for (let n = 0; n < 100; n++) {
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
  if (env.DESKTOP_EMULATE_VIEWPORT === "1") {
    const match = /^(\d+)x(\d+)$/.exec(size);
    assert(match, `Invalid viewport size: ${size}`);
    const width = Number(match[1]);
    const height = Number(match[2]);
    await call("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      screenWidth: width,
      screenHeight: height,
      deviceScaleFactor: 1,
      mobile: false,
    });
  }

  const key = async (name, modifiers = 0) => {
    const spec = KEYS[name];
    await call("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: name,
      code: spec.code,
      windowsVirtualKeyCode: spec.keyCode,
      nativeVirtualKeyCode: spec.keyCode,
      modifiers,
      ...(spec.text ? { text: spec.text } : {}),
    });
    await call("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: name,
      code: spec.code,
      windowsVirtualKeyCode: spec.keyCode,
      nativeVirtualKeyCode: spec.keyCode,
      modifiers,
    });
    await pause(50);
  };
  const typeText = async (text) => {
    for (const char of text) {
      const upper = char.toUpperCase();
      const keyCode = /[0-9]/.test(char)
        ? 48 + Number(char)
        : /[a-z]/i.test(char)
          ? upper.charCodeAt(0)
          : char === " "
            ? 32
            : char === "."
              ? 190
              : char === "-"
                ? 189
                : 0;
      await call("Input.dispatchKeyEvent", {
        type: "keyDown",
        key: char,
        text: char,
        windowsVirtualKeyCode: keyCode,
        nativeVirtualKeyCode: keyCode,
      });
      await call("Input.dispatchKeyEvent", {
        type: "keyUp",
        key: char,
        windowsVirtualKeyCode: keyCode,
        nativeVirtualKeyCode: keyCode,
      });
    }
    await pause(50);
  };
  const selectAll = async () => {
    await call("Input.dispatchKeyEvent", {
      type: "keyDown",
      key: "a",
      code: "KeyA",
      windowsVirtualKeyCode: 65,
      modifiers: 2,
    });
    await call("Input.dispatchKeyEvent", {
      type: "keyUp",
      key: "a",
      code: "KeyA",
      windowsVirtualKeyCode: 65,
      modifiers: 2,
    });
  };
  const rect = async (selector, text) => {
    const point = await evaluate(`(() => {
      const candidates = [...document.querySelectorAll(${JSON.stringify(selector)})];
      const exact = (e) => e.textContent.trim() === ${JSON.stringify(text)} || e.getAttribute('aria-label') === ${JSON.stringify(text)};
      const prefix = (e) => e.textContent.trim().startsWith(${JSON.stringify(text)});
      const element = ${text === undefined ? "candidates[0]" : "candidates.find(exact) ?? candidates.find(prefix)"};
      if (!element) return null;
      element.scrollIntoView({ block: "nearest" });
      const box = element.getBoundingClientRect();
      return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    })()`);
    assert(point, `Element not found: ${selector} ${text ?? ""}`);
    return point;
  };
  const click = async (selector, text, clickCount = 1) => {
    const { x, y } = await rect(selector, text);
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await call("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      clickCount,
    });
    await call("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      clickCount,
    });
    await pause(80);
  };
  /** A real pointer click at an exact point, for testing hit targets. */
  const clickAt = async (x, y) => {
    await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await call("Input.dispatchMouseEvent", {
      type: "mousePressed",
      x,
      y,
      button: "left",
      clickCount: 1,
    });
    await call("Input.dispatchMouseEvent", {
      type: "mouseReleased",
      x,
      y,
      button: "left",
      clickCount: 1,
    });
    await pause(80);
  };
  const focus = (selector, text) =>
    evaluate(`(() => {
    const candidates = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const element = ${text === undefined ? "candidates[0]" : `candidates.find((e) => e.getAttribute('aria-label') === ${JSON.stringify(text)} || e.textContent.trim() === ${JSON.stringify(text)})`};
    if (!element) return false; element.focus(); return true; })()`);
  const active = () =>
    evaluate(
      "(() => { const e = document.activeElement; return e ? { tag: e.tagName, label: e.getAttribute('aria-label') || e.textContent.trim().slice(0, 40) || e.id, value: e.value ?? null } : null; })()",
    );
  const text = (selector) =>
    evaluate(
      `document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`,
    );
  const shot = async (name) => {
    const image = await call("Page.captureScreenshot", { format: "png" });
    fs.mkdirSync(".artifacts", { recursive: true });
    fs.writeFileSync(
      `.artifacts/${name}.png`,
      Buffer.from(image.data, "base64"),
    );
  };
  const problems = () =>
    events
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
          ? "exception: " +
            JSON.stringify(e.params.exceptionDetails).slice(0, 400)
          : e.method === "Log.entryAdded"
            ? e.params.entry.level + ": " + e.params.entry.text
            : e.params.type +
              ": " +
              e.params.args.map((a) => a.value ?? a.description).join(" "),
      );
  const overflow = () =>
    evaluate(
      "({ document: document.documentElement.scrollWidth > document.documentElement.clientWidth, workspace: (() => { const w = document.getElementById('workspace'); return w.scrollWidth > w.clientWidth; })(), viewport: { width: innerWidth, height: innerHeight } })",
    );
  // Close the way a user does (window close -> app quit) so Chromium flushes
  // profile state such as the safeStorage key; kill only if that stalls.
  const close = async () => {
    if (child.exitCode === null) {
      try {
        await evaluate("window.close(); true");
      } catch {
        // renderer already gone
      }
      const exited = await Promise.race([
        once(child, "exit").then(() => true),
        pause(5000).then(() => false),
      ]);
      if (!exited) {
        const exit = once(child, "exit");
        child.kill();
        await exit;
      }
    }
    ws.close();
  };
  const mainLogs = () => logs;
  return {
    call,
    evaluate,
    key,
    typeText,
    selectAll,
    click,
    clickAt,
    focus,
    active,
    text,
    shot,
    problems,
    overflow,
    close,
    mainLogs,
  };
}

async function tour(size, full) {
  const app = await launch(size);
  const tag = size.replace("x", "x");
  try {
    // The Lab lives inside the authenticated shell. Sign in through the bridge
    // when test credentials are supplied; otherwise a stored session is expected.
    if (process.env.LAB_TOUR_EMAIL && process.env.LAB_TOUR_PASSWORD) {
      const credentials = JSON.stringify({
        email: process.env.LAB_TOUR_EMAIL,
        password: process.env.LAB_TOUR_PASSWORD,
      });
      await app.evaluate(
        "window.accountant.identity.signIn(" + credentials + ")",
      );
    }
    for (let n = 0; n < 100; n++) {
      if (
        await app.evaluate(
          "!!document.querySelector('nav[aria-label=Primary]')",
        )
      )
        break;
      await pause(100);
    }
    await app.evaluate("location.hash = '#/lab'");
    await pause(300);
    assert.equal(await app.text("main h1"), "UI Lab");
    await app.shot(`lab-${tag}-01-worklist`);
    const listOverflow = await app.overflow();
    assert.equal(
      listOverflow.document,
      false,
      "document overflow on work list",
    );
    assert.equal(
      listOverflow.workspace,
      false,
      "workspace overflow on work list",
    );

    // 1-2. Work list: click selects, Arrow moves, Enter opens.
    await app.click("tr[data-row] td", "DEMO-002");
    assert.equal(
      await app.evaluate(
        "document.querySelector('tr[aria-selected=true]')?.dataset.row",
      ),
      "rec-002",
    );
    await app.focus("tr[aria-selected=true]");
    await app.key("ArrowDown");
    assert.equal(
      await app.evaluate(
        "document.querySelector('tr[aria-selected=true]')?.dataset.row",
      ),
      "rec-003",
    );
    await app.key("Enter");
    await pause(150);
    assert.equal(await app.text("main h1"), "DEMO-003");
    await app.shot(`lab-${tag}-02-record`);
    const recordOverflow = await app.overflow();
    assert.equal(recordOverflow.document, false, "document overflow on record");
    assert.equal(
      recordOverflow.workspace,
      false,
      "workspace overflow on record",
    );
    if (!full)
      return {
        size,
        viewport: recordOverflow.viewport,
        problems: app.problems(),
      };

    // 4. Tabs on the record: click and arrow keys.
    await app.click("[role=tab]", "Related");
    assert.match(await app.text("[role=tabpanel]"), /Nothing related yet/);
    await app.key("ArrowRight");
    assert.match((await app.active()).label, /^Activity/);
    assert.match(await app.text("[role=tabpanel]"), /Component Lab/);
    await app.key("ArrowLeft");
    await app.click("[role=tab]", "General");

    // 5. A saved record is read, not edited: no inputs anywhere on it.
    assert.equal(
      await app.evaluate(
        "document.querySelectorAll('#workspace input, #workspace textarea').length",
      ),
      0,
      "record view has no inputs",
    );
    assert.equal(
      await app.evaluate(
        "!!document.querySelector('table[aria-label=\"Demo record lines\"]')",
      ),
      true,
    );

    // 6. Edit is explicit and opens the structured form with the record loaded.
    await app.click("button", "Edit");
    await pause(200);
    assert.equal(await app.text("main h1"), "Edit DEMO-003");
    await app.shot(`lab-${tag}-03-form`);
    const formOverflow = await app.overflow();
    assert.equal(formOverflow.document, false, "document overflow on form");
    assert.equal(formOverflow.workspace, false, "workspace overflow on form");

    // 7. Entity picker with the keyboard.
    await app.evaluate(
      "[...document.querySelectorAll('label')].find(l => l.textContent.startsWith('Party')).control.focus()",
    );
    await app.selectAll();
    await app.typeText("party b");
    await pause(120);
    assert.equal(
      await app.evaluate(
        "document.querySelectorAll('[role=listbox] [role=option]').length",
      ),
      1,
    );
    await app.shot(`lab-${tag}-04-picker-open`);
    await app.key("Enter");
    assert.equal((await app.active()).value, "Example Party B");
    assert.equal(
      await app.evaluate("!!document.querySelector('[role=listbox]')"),
      false,
    );

    // 8. Date input typed as segments.
    await app.evaluate(
      "[...document.querySelectorAll('label')].find(l => l.textContent.startsWith('Date')).control.focus()",
    );
    await app.typeText("15092026");
    await pause(120);
    const dateValue = await app.evaluate(
      "document.querySelector('input[type=date]').value",
    );
    assert.match(dateValue, /^2026-\d{2}-\d{2}$/, "date value " + dateValue);

    // 9. Inline error beside the field, never a page-level panel.
    await app.evaluate(
      "[...document.querySelectorAll('label')].find(l => l.textContent.startsWith('Reference')).control.focus()",
    );
    await app.selectAll();
    await app.key("Backspace");
    await app.click("button", "Save changes");
    await pause(150);
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('.field__error')].map(e => e.textContent).includes('Enter a reference.')",
      ),
      true,
    );
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('label')].find(l => l.textContent.startsWith('Reference')).control.getAttribute('aria-invalid')",
      ),
      "true",
    );
    await app.shot(`lab-${tag}-05-inline-error`);
    await app.evaluate(
      "[...document.querySelectorAll('label')].find(l => l.textContent.startsWith('Reference')).control.focus()",
    );
    await app.typeText("DEMO-003");

    // 10. Line items: add one through the structured line-item form.
    const lineRows = () =>
      app.evaluate(
        "document.querySelectorAll('table[aria-label=\"Demo line items\"] tbody tr').length",
      );
    const before = await lineRows();
    await app.evaluate(
      "[...document.querySelectorAll('.line-item-form label')].find(l => l.textContent.startsWith('Description')).control.focus()",
    );
    await app.typeText("Demo line");
    await app.evaluate(
      "[...document.querySelectorAll('.line-item-form label')].find(l => l.textContent.startsWith('Account')).control.focus()",
    );
    await app.typeText("5000");
    await pause(120);
    assert.equal(
      await app.evaluate(
        "document.querySelectorAll('[role=listbox] [role=option]').length",
      ),
      1,
    );
    await app.key("Enter");
    assert.equal((await app.active()).value, "5000 — Demo Costs");
    await app.evaluate(
      "[...document.querySelectorAll('.line-item-form label')].find(l => l.textContent.startsWith('Quantity')).control.focus()",
    );
    await app.selectAll();
    await app.typeText("3");
    await app.evaluate(
      "[...document.querySelectorAll('.line-item-form label')].find(l => l.textContent.startsWith('Rate')).control.focus()",
    );
    await app.typeText("12.5");
    // 11. Money stays exact text and is padded on blur.
    await app.key("Tab");
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('.line-item-form label')].find(l => l.textContent.startsWith('Rate')).control.value",
      ),
      "12.50",
    );
    await app.click("button", "Add item");
    await pause(150);
    assert.equal(
      await lineRows(),
      before + 1,
      "Add item appends one review row",
    );
    assert.match(
      await app.evaluate(
        "[...document.querySelectorAll('table[aria-label=\"Demo line items\"] tbody tr')].at(-1).textContent",
      ),
      /37\.50/,
    );
    await app.shot(`lab-${tag}-06-line-items`);

    // 12. Editing a line loads it back into the form; no cell is editable.
    assert.equal(
      await app.evaluate(
        "document.querySelectorAll('table[aria-label=\"Demo line items\"] input').length",
      ),
      0,
      "line table has no inputs",
    );
    await app.click(
      "table[aria-label='Demo line items'] tbody tr:last-child button",
      "Edit",
    );
    await pause(150);
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('.line-item-form label')].find(l => l.textContent.startsWith('Description')).control.value",
      ),
      "Demo line",
    );
    assert.equal(
      await app.evaluate(
        "!!document.querySelector('.line-item-form--editing')",
      ),
      true,
    );
    await app.evaluate(
      "[...document.querySelectorAll('.line-item-form label')].find(l => l.textContent.startsWith('Description')).control.focus()",
    );
    await app.selectAll();
    await app.typeText("Demo line updated");
    await app.click("button", "Update item");
    await pause(150);
    assert.match(
      await app.evaluate(
        "[...document.querySelectorAll('table[aria-label=\"Demo line items\"] tbody tr')].at(-1).textContent",
      ),
      /Demo line updated/,
    );
    assert.equal(
      await lineRows(),
      before + 1,
      "updating a line does not add one",
    );

    // 13. Removing a line is an explicit row action.
    await app.click(
      "table[aria-label='Demo line items'] tbody tr:last-child button",
      "Remove",
    );
    await pause(150);
    assert.equal(await lineRows(), before, "Remove takes the line out");

    // 14. Leaving a dirty form asks before discarding.
    await app.click("button", "Demo records");
    await pause(150);
    assert.equal(
      await app.evaluate(
        "document.querySelector('[role=dialog] h2')?.textContent",
      ),
      "Discard this demo record?",
    );
    assert.equal(
      (await app.active()).label,
      "Cancel",
      "destructive confirmation focuses Cancel",
    );
    await app.key("Tab");
    assert.equal((await app.active()).label, "Discard");
    await app.key("Escape");
    await pause(100);
    assert.equal(
      await app.evaluate("!!document.querySelector('[role=dialog]')"),
      false,
    );
    assert.equal(await app.text("main h1"), "Edit DEMO-003");
    await app.shot(`lab-${tag}-07-unsaved-guard`);

    // 15. Saving returns to the record view, which shows the saved values.
    await app.click("button", "Save changes");
    await pause(250);
    assert.equal(await app.text("main h1"), "DEMO-003");
    assert.match(await app.text("#workspace"), /Example Party B/);
    await app.click("button", "Demo records");
    await pause(200);
    assert.equal(await app.text("main h1"), "UI Lab");
    assert.equal(
      await app.evaluate(
        "document.querySelector('tr[aria-selected=true]')?.dataset.row",
      ),
      "rec-003",
    );
    await app.shot(`lab-${tag}-08-back-to-list`);

    // 16. Creating a record starts from the table, never a permanent form.
    await app.click("button", "New demo record");
    await pause(200);
    assert.equal(await app.text("main h1"), "New demo record");
    await app.click("button", "Cancel");
    await pause(150);
    assert.equal(
      await app.text("main h1"),
      "UI Lab",
      "a clean form leaves without asking",
    );

    const result = await app.overflow();
    return { size, viewport: result.viewport, problems: app.problems() };
  } finally {
    await app.close();
  }
}

module.exports = { launch, tour };

if (require.main === module)
  (async () => {
    const sizes = process.argv
      .slice(2)
      .map((arg) => /^--size=(\d+x\d+)$/.exec(arg)?.[1])
      .filter(Boolean);
    const list = sizes.length ? sizes : ["1366x768", "1440x900", "1920x1080"];
    const results = [];
    for (const [index, size] of list.entries()) {
      const result = await tour(size, index === 0);
      assert.deepEqual(
        result.problems,
        [],
        "console problems: " + JSON.stringify(result.problems),
      );
      results.push(result);
      console.log(
        `${size}: viewport ${result.viewport.width}x${result.viewport.height}, ${index === 0 ? "full tour" : "record workspace"} ok, no console problems`,
      );
    }
    fs.writeFileSync(
      ".artifacts/lab-tour-results.json",
      JSON.stringify(results, null, 2),
    );
  })().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
