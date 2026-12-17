// Real owner-environment acceptance for Products & Services.
// Uses API :3000 and the DATABASE_URL supplied to this process. Financial data
// is read for before/after comparison only. Catalogue records created through
// the UI are intentionally retained; temporary verification identities and the
// isolation organization are disabled or removed in finally.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { Workbook } = require("exceljs");
const { launch } = require("./lab-tour-electron.cjs");

const API = "http://127.0.0.1:3000/api/v1";
const API_PROJECT = path.resolve(__dirname, "../../accountant-api/api");
const { Client } = require(path.join(API_PROJECT, "node_modules/pg"));
const { hashPassword } = require(
  path.join(API_PROJECT, "dist/src/modules/identity/identity.crypto.js"),
);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const runId = `${Date.now()}-${randomUUID().slice(0, 8)}`;
const profile = fs.mkdtempSync(
  path.join(os.tmpdir(), "accountant-products-services-"),
);
const files = fs.mkdtempSync(
  path.join(os.tmpdir(), "accountant-products-import-"),
);
const csvPath = path.join(files, "products-services.csv");
const xlsxPath = path.join(files, "products-services.xlsx");
const formulaPath = path.join(files, "products-services-formula.xlsx");
const templatePath = path.join(
  files,
  "downloaded-products-services-template.csv",
);
const owner = {
  id: randomUUID(),
  email: `catalogue.acceptance.${runId}@example.test`,
  password: `Catalogue acceptance ${runId}!`,
};
const auditor = {
  id: randomUUID(),
  email: `catalogue.auditor.${runId}@example.test`,
  password: `Catalogue auditor ${runId}!`,
};
const otherOrganizationId = randomUUID();
const temporaryProductIds = [];
let organizationId = null;
let organizationName = null;
let ownerToken = null;
let db = null;

async function api(pathname, init = {}, token = ownerToken) {
  const response = await fetch(API + pathname, {
    ...init,
    headers: {
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = await response.json();
  return { status: response.status, body };
}

async function prepareFiles() {
  fs.writeFileSync(
    csvPath,
    [
      "Item Name,Item Type,Details,Unit Price,Active Status",
      "SEO Audit,Service,Search performance review,45000,Active",
      "Bookkeeping Support,Service,Monthly bookkeeping support,120000,Active",
      "Cotton Fabric,Product,Cotton fabric material,12500,Active",
      "Branded Mug,Product,Printed company mug,6500,Active",
      "Website Design,Service,Duplicate should be skipped,999999,Active",
    ].join("\r\n"),
    "utf8",
  );
  const workbook = new Workbook();
  const sheet = workbook.addWorksheet("Products & Services");
  sheet.addRow([
    "Name",
    "Type",
    "Description",
    "Default Selling Price",
    "Status",
  ]);
  sheet.addRow([
    "Training Session",
    "Service",
    "On-site training",
    75000,
    "Active",
  ]);
  sheet.addRow([
    "Starter Pack",
    "Product",
    "New customer starter pack",
    15000,
    "Active",
  ]);
  sheet.addRow([
    "SEO Audit",
    "Service",
    "Duplicate should be skipped",
    1,
    "Active",
  ]);
  await workbook.xlsx.writeFile(xlsxPath);
  const formula = new Workbook();
  const formulaSheet = formula.addWorksheet("Products & Services");
  formulaSheet.addRow([
    "Name",
    "Type",
    "Description",
    "Default Selling Price",
    "Status",
  ]);
  formulaSheet.addRow([
    { formula: 'CONCAT("Unsafe"," Formula")', result: "Unsafe Formula" },
    "Service",
    "Formula must be refused",
    1,
    "Active",
  ]);
  await formula.xlsx.writeFile(formulaPath);
}

async function setup() {
  assert(
    process.env.DATABASE_URL,
    "DATABASE_URL must be supplied to the acceptance process",
  );
  db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const database = (await db.query("SELECT current_database() AS name")).rows[0]
    .name;
  assert.equal(
    database,
    "accountant",
    "acceptance must target database accountant",
  );
  const selected = (
    await db.query(`
      SELECT o.id,o.name
      FROM organizations o
      ORDER BY (SELECT count(*) FROM journal_entries j WHERE j.organization_id=o.id) DESC,
               (SELECT count(*) FROM invoices i WHERE i.organization_id=o.id) DESC,
               o.name
      LIMIT 1
    `)
  ).rows[0];
  assert(selected, "an existing organization is required");
  organizationId = selected.id;
  organizationName = selected.name;
  const [ownerHash, auditorHash] = await Promise.all([
    hashPassword(owner.password),
    hashPassword(auditor.password),
  ]);
  await db.query("BEGIN");
  try {
    await db.query(
      "INSERT INTO users(id,email,first_name,last_name,password_hash,password_changed_at) VALUES($1,$2,'Catalogue','Acceptance',$3,now())",
      [owner.id, owner.email, ownerHash],
    );
    await db.query(
      "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'owner')",
      [organizationId, owner.id],
    );
    await db.query(
      "INSERT INTO users(id,email,first_name,last_name,password_hash,password_changed_at) VALUES($1,$2,'Catalogue','Auditor',$3,now())",
      [auditor.id, auditor.email, auditorHash],
    );
    await db.query(
      "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'auditor')",
      [organizationId, auditor.id],
    );
    await db.query(
      "INSERT INTO organizations(id,name,country_code,currency_code) VALUES($1,$2,'NG','NGN')",
      [otherOrganizationId, `Catalogue Isolation ${runId}`],
    );
    await db.query(
      "INSERT INTO organization_members(organization_id,user_id,role) VALUES($1,$2,'owner')",
      [otherOrganizationId, owner.id],
    );
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

async function login(email, password) {
  const response = await api(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    },
    null,
  );
  assert.equal(response.status, 200, `login ${email}`);
  return response.body.data.token;
}

async function financialSnapshot() {
  const result = await db.query(
    `
    SELECT
      (SELECT count(*)::int FROM journal_entries WHERE organization_id=$1) journals,
      (SELECT count(*)::int FROM journal_lines WHERE organization_id=$1) journal_lines,
      (SELECT count(*)::int FROM invoices WHERE organization_id=$1) invoices,
      (SELECT COALESCE(sum(total),0)::text FROM invoices WHERE organization_id=$1) invoice_total,
      (SELECT count(*)::int FROM bills WHERE organization_id=$1) bills,
      (SELECT COALESCE(sum(total),0)::text FROM bills WHERE organization_id=$1) bill_total,
      (SELECT count(*)::int FROM payments WHERE organization_id=$1) payments,
      (SELECT COALESCE(sum(amount),0)::text FROM payments WHERE organization_id=$1) payment_total
  `,
    [organizationId],
  );
  return result.rows[0];
}

async function verifyLiveApi() {
  assert.equal((await api("/health", {}, null)).status, 200);
  ownerToken = await login(owner.email, owner.password);
  const auditorToken = await login(auditor.email, auditor.password);
  const scope = `organizationId=${organizationId}`;
  assert.equal((await api(`/products-services?${scope}`)).status, 200);
  assert.equal(
    (await api(`/products-services?${scope}`, {}, auditorToken)).status,
    200,
  );
  const denied = await api(
    "/products-services",
    {
      method: "POST",
      body: JSON.stringify({ organizationId, nonsense: true }),
    },
    auditorToken,
  );
  assert.equal(denied.status, 403, "authorization must precede validation");

  for (const price of [
    "0",
    "0.01",
    "19.99",
    "999999.99",
    "9999999999999999.9999",
  ]) {
    const created = await api("/products-services", {
      method: "POST",
      body: JSON.stringify({
        organizationId,
        name: `Acceptance price ${price} ${runId}`,
        type: "service",
        description: null,
        defaultSellingPrice: price,
        isActive: true,
      }),
    });
    assert.equal(created.status, 201, `create exact price ${price}`);
    assert.equal(
      created.body.data.defaultSellingPrice,
      `${price.includes(".") ? price : price + ".0000"}`.replace(
        /\.(\d{1,3})$/,
        (_, digits) => `.${digits.padEnd(4, "0")}`,
      ),
    );
    assert.deepEqual(Object.keys(created.body.data).sort(), [
      "defaultSellingPrice",
      "description",
      "id",
      "isActive",
      "name",
      "type",
    ]);
    temporaryProductIds.push(created.body.data.id);
  }

  const isolated = await api("/products-services", {
    method: "POST",
    body: JSON.stringify({
      organizationId,
      name: `Isolation Item ${runId}`,
      type: "product",
      defaultSellingPrice: "1",
    }),
  });
  assert.equal(isolated.status, 201);
  temporaryProductIds.push(isolated.body.data.id);
  assert.equal(
    (
      await api(
        `/products-services/${isolated.body.data.id}?organizationId=${otherOrganizationId}`,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await api(`/products-services/${isolated.body.data.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          organizationId: otherOrganizationId,
          isActive: false,
        }),
      })
    ).status,
    404,
  );
  const otherList = await api(
    `/products-services?organizationId=${otherOrganizationId}`,
  );
  assert.equal(otherList.status, 200);
  assert.equal(otherList.body.data.productServices.length, 0);
  const otherImport = await api("/products-services/import", {
    method: "POST",
    body: JSON.stringify({
      organizationId: otherOrganizationId,
      rows: [
        {
          name: `Isolation Item ${runId}`,
          type: "Product",
          defaultSellingPrice: "1",
          status: "Active",
        },
      ],
    }),
  });
  assert.equal(otherImport.status, 201);
  assert.equal(
    otherImport.body.data.created,
    1,
    "same name is allowed in a different organization",
  );
  const tooMany = await api("/products-services/import", {
    method: "POST",
    body: JSON.stringify({
      organizationId,
      rows: Array.from({ length: 501 }, (_, index) => ({
        name: `Bound ${index}`,
        type: "service",
        defaultSellingPrice: "1",
      })),
    }),
  });
  assert.equal(tooMany.status, 400);
}

async function openDesktop(size, importFile, templateFile) {
  process.env.DESKTOP_USER_DATA_DIR = profile;
  process.env.DESKTOP_API_BASE_URL = API;
  process.env.DESKTOP_EMULATE_VIEWPORT = "1";
  if (importFile) process.env.DESKTOP_PRODUCT_IMPORT_FILE = importFile;
  else delete process.env.DESKTOP_PRODUCT_IMPORT_FILE;
  if (templateFile) process.env.DESKTOP_PRODUCT_TEMPLATE_PATH = templateFile;
  else delete process.env.DESKTOP_PRODUCT_TEMPLATE_PATH;
  const app = await launch(size);
  const waitFor = async (expression, label, tries = 120) => {
    for (let index = 0; index < tries; index += 1) {
      if (await app.evaluate(expression)) return;
      await pause(100);
    }
    throw new Error(
      `Timed out waiting for ${label}\n${(await app.evaluate("document.body.innerText")).slice(0, 1200)}`,
    );
  };
  const setField = async (label, value, rootSelector = "document") => {
    const focused = await app.evaluate(`(() => {
      const root = ${rootSelector === "document" ? "document" : `document.querySelector(${JSON.stringify(rootSelector)})`};
      const label = [...root.querySelectorAll('label')].find((candidate) => candidate.textContent.replace('*','').trim() === ${JSON.stringify(label)});
      if (!label?.control) return false; label.control.focus(); return true;
    })()`);
    assert(focused, `field ${label}`);
    await app.selectAll();
    await app.key("Backspace");
    if (value) await app.typeText(value);
  };
  const select = async (label, value, rootSelector = "[role=dialog]") => {
    const changed = await app.evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(rootSelector)}) ?? document;
      const label = [...root.querySelectorAll('label')].find((candidate) => candidate.textContent.replace('*','').trim() === ${JSON.stringify(label)});
      const control = label?.control; if (!control) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set;
      setter.call(control, ${JSON.stringify(value)}); control.dispatchEvent(new Event('change', { bubbles: true })); return true;
    })()`);
    assert(changed, `select ${label}`);
    await pause(100);
  };
  const navigateTo = async () => {
    const expanded = await app.evaluate(
      `[...document.querySelectorAll('nav button.nav-item--section')].find((button) => button.textContent.trim() === 'Sales')?.getAttribute('aria-expanded') === 'true'`,
    );
    if (!expanded) await app.click("nav button.nav-item--section", "Sales");
    await app.click(
      "ul.nav-children:not([hidden]) a.nav-item--child",
      "Products & Services",
    );
    await waitFor(
      "document.querySelector('main h1')?.textContent === 'Products & Services'",
      "catalogue page",
    );
  };
  const signIn = async () => {
    await waitFor(
      "!!document.querySelector('#identity-title') || !!document.querySelector('nav[aria-label=Primary]')",
      "desktop ready",
    );
    if (
      !(await app.evaluate(
        "!!document.querySelector('nav[aria-label=Primary]')",
      ))
    ) {
      await setField("Email", owner.email);
      await setField("Password", owner.password);
      await app.key("Enter");
      await waitFor(
        "!!document.querySelector('nav[aria-label=Primary]')",
        "signed in",
      );
    }
    if (
      (await app.evaluate(
        "document.querySelector('.topbar__company')?.textContent",
      )) !== organizationName
    ) {
      await app.click("button.topbar__company-switch");
      await waitFor("!!document.querySelector('[role=menu]')", "company menu");
      await app.click("[role=menuitemradio]", organizationName);
      await waitFor(
        `document.querySelector('.topbar__company')?.textContent === ${JSON.stringify(organizationName)}`,
        "company switch",
      );
    }
  };
  const selectRightEdge = async (label, rootSelector = "[role=dialog]") => {
    const point = await app.evaluate(`(() => {
      const root = document.querySelector(${JSON.stringify(rootSelector)}) ?? document;
      const label = [...root.querySelectorAll('label')].find((candidate) => candidate.textContent.replace('*','').trim() === ${JSON.stringify(label)});
      const control = label?.control; if (!control) return null;
      control.scrollIntoView({ block: 'nearest' }); const box = control.getBoundingClientRect();
      return { x: box.right - 3, y: box.top + box.height / 2, before: control.value };
    })()`);
    assert(point, `right edge ${label}`);
    await app.clickAt(point.x, point.y);
    assert.equal(
      (await app.active()).tag,
      "SELECT",
      `${label} right edge focuses the select`,
    );
    await app.key("Escape");
    return point.before;
  };
  return {
    ...app,
    waitFor,
    setField,
    select,
    navigateTo,
    signIn,
    selectRightEdge,
  };
}

async function createItem(app, values) {
  const alreadyExists = await app.evaluate(
    `[...document.querySelectorAll('tr[data-row] strong')].some((node) => node.textContent.trim() === ${JSON.stringify(values.name)})`,
  );
  if (!alreadyExists) {
    await app.click("button", "New Product or Service");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "catalogue editor",
    );
    await app.setField("Name", values.name, "[role=dialog]");
    await app.selectRightEdge("Type");
    await app.select("Type", values.type);
    await app.setField("Description", values.description, "[role=dialog]");
    await app.setField("Default selling price", values.price, "[role=dialog]");
    const editorText = await app.evaluate(
      "document.querySelector('[role=dialog]').innerText",
    );
    for (const forbidden of [
      "Quantity",
      "Discount %",
      "Discount Amount",
      "Tax",
      "Revenue Account",
      "Account Code",
      "Stock Level",
    ])
      assert(
        !editorText.includes(forbidden),
        `${forbidden} must not be in the catalogue editor`,
      );
    await app.click(
      "[role=dialog] button[type=submit]",
      "Save Product or Service",
    );
    await app.waitFor(
      `[...document.querySelectorAll('tr[data-row] strong')].some((node) => node.textContent.trim() === ${JSON.stringify(values.name)})`,
      `created ${values.name}`,
    );
  }
  await app.click("tr[data-row] strong", values.name);
  await app.waitFor(
    `document.querySelector('main h1')?.textContent === ${JSON.stringify(values.name)}`,
    `opened ${values.name}`,
  );
}

async function verifyLayout(app, size, shot) {
  const overflow = await app.overflow();
  assert.equal(`${overflow.viewport.width}x${overflow.viewport.height}`, size);
  assert.equal(overflow.document, false, `${size} document overflow`);
  assert.equal(overflow.workspace, false, `${size} workspace overflow`);
  assert.equal(
    await app.evaluate("!!document.querySelector('table[role=grid]')"),
    true,
    `${size} remains a table`,
  );
  await app.shot(shot);
}

async function csvElectronFlow() {
  const app = await openDesktop("1440x900", csvPath, templatePath);
  try {
    await app.signIn();
    assert.equal(
      await app.evaluate(
        "document.querySelector('.topbar__company')?.textContent",
      ),
      organizationName,
    );
    await app.navigateTo();
    assert.equal(
      await app.evaluate(
        "document.querySelector('main .worklist__description')?.textContent",
      ),
      "Manage the products and services you sell and their standard prices.",
    );
    assert.equal(
      await app.evaluate(
        "[...document.querySelectorAll('nav a')].some((a) => a.textContent.trim() === 'Products & Services')",
      ),
      true,
    );
    await verifyLayout(app, "1440x900", "products-services-live-1440-list");

    await createItem(app, {
      name: "Website Design",
      type: "service",
      description: "Website design and development",
      price: "250000",
    });
    await app.click("button", "Edit");
    await app.waitFor(
      "!!document.querySelector('[role=dialog]')",
      "edit dialog",
    );
    await app.setField("Default selling price", "300000", "[role=dialog]");
    await app.click("[role=dialog] button[type=submit]", "Save changes");
    await app.waitFor(
      "[...document.querySelectorAll('.detail-list__row')].some((row) => row.textContent.includes('300,000.00'))",
      "updated price",
    );
    await app.click("button", "Products & Services");
    await app.waitFor(
      "!!document.querySelector('table[role=grid]')",
      "catalogue list",
    );
    await createItem(app, {
      name: "Premium Fabric",
      type: "product",
      description: "Premium fabric material",
      price: "18000",
    });
    await app.click("button", "Deactivate");
    await app.waitFor(
      "[...document.querySelectorAll('.badge')].some((badge) => badge.textContent === 'Inactive')",
      "inactive detail",
    );
    await app.click("button", "Products & Services");
    await app.waitFor(
      "!!document.querySelector('table[role=grid]')",
      "active list",
    );
    await app.selectRightEdge("Status", "#workspace");
    await app.select("Status", "inactive", "#workspace");
    await app.waitFor(
      "[...document.querySelectorAll('tr[data-row]')].some((row) => row.textContent.includes('Premium Fabric'))",
      "inactive filter",
    );
    await app.click("tr[data-row] td", "Premium Fabric");
    await app.waitFor(
      "document.querySelector('main h1')?.textContent === 'Premium Fabric'",
      "inactive record",
    );
    await app.click("button", "Reactivate");
    await app.waitFor(
      "[...document.querySelectorAll('.badge')].some((badge) => badge.textContent === 'Active')",
      "reactivated",
    );
    await app.click("button", "Products & Services");
    await app.waitFor(
      "!!document.querySelector('table[role=grid]')",
      "catalogue list",
    );
    await app.select("Status", "active", "#workspace");
    await app.setField("Search products and services", "Website");
    await app.waitFor(
      "document.querySelectorAll('tr[data-row]').length === 1",
      "search result",
    );
    assert(
      (
        await app.evaluate(
          "document.querySelector('tr[data-row]')?.textContent",
        )
      ).includes("Website Design"),
    );
    await app.setField("Search products and services", "");
    await app.click("[role=tab]", "Products");
    await app.waitFor(
      "[...document.querySelectorAll('tr[data-row]')].every((row) => row.textContent.includes('Product'))",
      "products filter",
    );
    await app.click("[role=tab]", "Services");
    await app.waitFor(
      "[...document.querySelectorAll('tr[data-row]')].every((row) => row.textContent.includes('Service'))",
      "services filter",
    );
    await app.click("[role=tab]", "All");

    await app.click("button", "Import");
    await app.waitFor(
      "document.querySelector('[role=dialog]')?.getAttribute('aria-labelledby')",
      "import dialog",
    );
    await app.click("[role=dialog] button", "Download template");
    for (let index = 0; index < 30 && !fs.existsSync(templatePath); index += 1)
      await pause(100);
    assert(
      fs.existsSync(templatePath),
      "CSV template saved through fixed main-process path",
    );
    assert.match(
      fs.readFileSync(templatePath, "utf8"),
      /Name.*Type.*Default Selling Price.*Status/,
    );
    await app.click("[role=dialog] button", "Choose CSV or Excel file");
    await app.waitFor(
      "document.querySelector('.catalogue-import__summary')?.textContent.includes('4 ready · 1 skipped · 0 invalid')",
      "CSV preview",
    );
    assert(
      (
        await app.evaluate(
          "document.querySelector('[aria-label=\"Import preview\"]')?.innerText",
        )
      ).includes("A product or service with this name already exists."),
    );
    const mapPoint = await app.evaluate(
      `(() => { const control=document.querySelector('.catalogue-mapping select'); const box=control.getBoundingClientRect(); return {x:box.right-3,y:box.top+box.height/2,value:control.value}; })()`,
    );
    await app.clickAt(mapPoint.x, mapPoint.y);
    assert.equal(
      (await app.active()).tag,
      "SELECT",
      "mapping select right edge is live",
    );
    await app.key("Escape");
    assert.equal(
      await app.evaluate(
        "document.querySelector('.catalogue-mapping select').value",
      ),
      mapPoint.value,
    );
    await app.click("[role=dialog] button", "Import 4");
    await app.waitFor(
      "document.querySelector('#import-results-title')?.textContent === 'Import complete'",
      "CSV summary",
    );
    assert.match(
      await app.evaluate(
        "document.querySelector('.catalogue-import__totals').textContent",
      ),
      /4 created.*1 skipped.*0 failed/,
    );
    await app.shot("products-services-live-1440-import-summary");
    await app.click("[role=dialog] button", "View Products & Services");
    await app.waitFor(
      "[...document.querySelectorAll('tr[data-row]')].some((row) => row.textContent.includes('SEO Audit'))",
      "imported catalogue rows",
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function xlsxElectronFlow() {
  const app = await openDesktop("1366x768", xlsxPath, null);
  try {
    await app.signIn();
    await app.navigateTo();
    await app.waitFor(
      "[...document.querySelectorAll('tr[data-row]')].some((row) => row.textContent.includes('Website Design'))",
      "records restored after restart",
    );
    await verifyLayout(app, "1366x768", "products-services-live-1366-restored");
    await app.click("button", "Import");
    await app.click("[role=dialog] button", "Choose CSV or Excel file");
    await app.waitFor(
      "document.querySelector('.catalogue-import__summary')?.textContent.includes('2 ready · 1 skipped · 0 invalid')",
      "XLSX preview",
    );
    await app.click("[role=dialog] button", "Import 2");
    await app.waitFor(
      "document.querySelector('#import-results-title')?.textContent === 'Import complete'",
      "XLSX summary",
    );
    assert.match(
      await app.evaluate(
        "document.querySelector('.catalogue-import__totals').textContent",
      ),
      /2 created.*1 skipped.*0 failed/,
    );
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function formulaAndLargeScreenFlow() {
  const app = await openDesktop("1920x1080", formulaPath, null);
  try {
    await app.signIn();
    await app.navigateTo();
    await app.waitFor(
      "[...document.querySelectorAll('tr[data-row]')].some((row) => row.textContent.includes('Training Session'))",
      "XLSX records persisted after restart",
    );
    await verifyLayout(
      app,
      "1920x1080",
      "products-services-live-1920-restored",
    );
    await app.click("button", "Import");
    await app.click("[role=dialog] button", "Choose CSV or Excel file");
    await app.waitFor(
      "document.querySelector('.notice--danger')?.textContent.includes('Formula cells are not accepted')",
      "formula refusal",
    );
    assert.equal(
      await app.evaluate(
        "!!document.querySelector('[aria-label=\"Import preview\"]')",
      ),
      false,
    );
    await app.shot("products-services-live-1920-formula-refused");
    assert.deepEqual(app.problems(), []);
  } finally {
    await app.close();
  }
}

async function verifyDatabaseAfter(before) {
  const after = await financialSnapshot();
  assert.deepEqual(
    after,
    before,
    "catalogue work must not change journals, invoices, bills or payments",
  );
  const rows = (
    await db.query(
      "SELECT name,type,description,default_selling_price::text price,is_active FROM product_services WHERE organization_id=$1 AND name=ANY($2) ORDER BY name",
      [
        organizationId,
        [
          "Website Design",
          "Premium Fabric",
          "SEO Audit",
          "Bookkeeping Support",
          "Cotton Fabric",
          "Branded Mug",
          "Training Session",
          "Starter Pack",
        ],
      ],
    )
  ).rows;
  assert.equal(rows.length, 8);
  assert.deepEqual(
    rows.find((row) => row.name === "Website Design"),
    {
      name: "Website Design",
      type: "service",
      description: "Website design and development",
      price: "300000.0000",
      is_active: true,
    },
  );
  assert.deepEqual(
    rows.find((row) => row.name === "Premium Fabric"),
    {
      name: "Premium Fabric",
      type: "product",
      description: "Premium fabric material",
      price: "18000.0000",
      is_active: true,
    },
  );
  const duplicates = await db.query(
    "SELECT lower(btrim(name)) name,count(*)::int count FROM product_services WHERE organization_id=$1 GROUP BY lower(btrim(name)) HAVING count(*)>1",
    [organizationId],
  );
  assert.equal(duplicates.rows.length, 0);
  const audit = (
    await db.query(
      "SELECT metadata::text metadata,user_id FROM audit_logs WHERE organization_id=$1 AND entity_type='product_service_import' ORDER BY created_at DESC LIMIT 2",
      [organizationId],
    )
  ).rows;
  assert.equal(audit.length, 2);
  assert(
    audit.every(
      (row) => !/Website Design|SEO Audit|Training Session/.test(row.metadata),
    ),
    "import audit excludes row contents",
  );
  return { after, rows: rows.length, imports: audit.length };
}

async function cleanup() {
  if (!db) return;
  try {
    await db.query("BEGIN");
    if (temporaryProductIds.length)
      await db.query(
        "DELETE FROM product_services WHERE organization_id=$1 AND id=ANY($2::uuid[])",
        [organizationId, temporaryProductIds],
      );
    await db.query("DELETE FROM product_services WHERE organization_id=$1", [
      otherOrganizationId,
    ]);
    await db.query("DELETE FROM audit_logs WHERE organization_id=$1", [
      otherOrganizationId,
    ]);
    await db.query("DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])", [
      [owner.id, auditor.id],
    ]);
    await db.query(
      "DELETE FROM organization_members WHERE user_id=ANY($1::uuid[])",
      [[owner.id, auditor.id]],
    );
    await db.query("DELETE FROM organizations WHERE id=$1", [
      otherOrganizationId,
    ]);
    // The import audit and authorization records may reference their real actors.
    // Keep the identities for audit integrity, but remove credentials and access.
    await db.query(
      "UPDATE users SET status='inactive',password_hash=NULL,email='disabled.' || email,updated_at=now() WHERE id=ANY($1::uuid[])",
      [[owner.id, auditor.id]],
    );
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    await db.end();
    assert(
      path.resolve(path.dirname(profile)).toLowerCase() ===
        path.resolve(os.tmpdir()).toLowerCase() &&
        path.basename(profile).startsWith("accountant-products-services-"),
    );
    assert(
      path.resolve(path.dirname(files)).toLowerCase() ===
        path.resolve(os.tmpdir()).toLowerCase() &&
        path.basename(files).startsWith("accountant-products-import-"),
    );
    fs.rmSync(profile, { recursive: true, force: true });
    fs.rmSync(files, { recursive: true, force: true });
  }
}

(async () => {
  try {
    await prepareFiles();
    await setup();
    const before = await financialSnapshot();
    await verifyLiveApi();
    await csvElectronFlow();
    await xlsxElectronFlow();
    await formulaAndLargeScreenFlow();
    const verified = await verifyDatabaseAfter(before);
    console.log(
      JSON.stringify({
        api: API,
        database: "accountant",
        organization: organizationName,
        screenSizes: ["1366x768", "1440x900", "1920x1080"],
        catalogueRecordsVerified: verified.rows,
        importAuditsVerified: verified.imports,
        accountingSnapshot: verified.after,
        status: "passed",
      }),
    );
  } finally {
    await cleanup();
  }
})().catch((error) => {
  console.error(error?.stack ?? String(error));
  process.exitCode = 1;
});
