// Development-only visual check of Home against the approved reference
// (docs/design-reference/home-dashboard.png). Signs in to the disposable API
// (scripts/phase3-test-api.cjs) and captures the overview at desktop sizes.
// Fictional data only; nothing here runs against the owner's live service.
//
//   node scripts/home-shots-electron.cjs [--size=1440x900 ...]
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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "accountant-home-"));

async function shoot(size) {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  const app = await launch(size);
  try {
    const waitFor = async (expression, label, tries = 150) => {
      for (let n = 0; n < tries; n++) {
        if (await app.evaluate(expression)) return;
        await pause(100);
      }
      throw new Error(
        `Timed out waiting for ${label}: ${(await app.evaluate("document.body.innerText")).slice(0, 400)}`,
      );
    };
    await waitFor(
      "!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')",
      "app ready",
    );
    if (await app.evaluate("!!document.querySelector('#identity-title')")) {
      await app.evaluate(
        `window.accountant.identity.signIn(${JSON.stringify(OWNER)})`,
      );
    }
    await waitFor(
      "!!document.querySelector('nav[aria-label=Primary]')",
      "signed in",
    );
    await app.evaluate("location.hash = '#/'");
    await waitFor(
      "document.querySelector('main h1')?.textContent === 'Financial overview'",
      "home",
    );
    // Let every summary settle so the screenshot shows figures, not skeletons.
    await waitFor(
      "!document.querySelector('.metric__skeleton')",
      "summaries settled",
    );
    await pause(400);
    await app.shot(`home-${size}`);
    const overflow = await app.overflow();
    assert.equal(overflow.document, false, `${size} document overflow`);
    assert.equal(overflow.workspace, false, `${size} workspace overflow`);
    const problems = app.problems();
    assert.deepEqual(
      problems,
      [],
      `console problems: ${JSON.stringify(problems)}`,
    );
    console.log(
      `${size}: viewport ${overflow.viewport.width}x${overflow.viewport.height} ok · .artifacts/home-${size}.png`,
    );
  } finally {
    await app.close();
  }
}

(async () => {
  const sizes = process.argv
    .slice(2)
    .map((arg) => /^--size=(\d+x\d+)$/.exec(arg)?.[1])
    .filter(Boolean);
  for (const size of sizes.length
    ? sizes
    : ["1440x900", "1920x1080", "1366x768"])
    await shoot(size);
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(profile, { recursive: true, force: true }));
