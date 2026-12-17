// Development-only harness: a disposable database plus a second, unmodified
// accountant-api instance on port 3001, so first-run, invitation, multi-org
// and session-expiry scenarios can be exercised without touching the
// developer's real books. Reads the API's own .env only to reuse its
// PostgreSQL connection; credentials are never printed.
//
//   node scripts/phase3-test-api.cjs reset    # (re)create + migrate the database
//   node scripts/phase3-test-api.cjs start    # run the API on :3001 (foreground)
//   node scripts/phase3-test-api.cjs sql "<statement>"   # run SQL against the test db
const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const API_DIR = path.resolve(__dirname, "../../accountant-api/api");
const TEST_DB = "accountant_phase3";
const TEST_PORT = "3001";

function apiEnv() {
  const raw = fs.readFileSync(path.join(API_DIR, ".env"), "utf8");
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    env[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return env;
}

function testDatabaseUrl() {
  const url = new URL(apiEnv().DATABASE_URL);
  url.pathname = "/" + TEST_DB;
  return url.toString();
}

function adminDatabaseUrl() {
  const url = new URL(apiEnv().DATABASE_URL);
  url.pathname = "/postgres";
  return url.toString();
}

const { Pool } = require(path.join(API_DIR, "node_modules/pg"));

async function withPool(connectionString, work) {
  const pool = new Pool({ connectionString });
  try {
    return await work(pool);
  } finally {
    await pool.end();
  }
}

async function reset() {
  await withPool(adminDatabaseUrl(), async (pool) => {
    await pool.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname=$1 AND pid<>pg_backend_pid()",
      [TEST_DB],
    );
    await pool.query(`DROP DATABASE IF EXISTS ${TEST_DB}`);
    await pool.query(`CREATE DATABASE ${TEST_DB}`);
  });
  const result = spawnSync("npm", ["run", "db:migrate"], {
    cwd: API_DIR,
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl(),
      NODE_ENV: "development",
    },
    shell: true,
    stdio: "inherit",
  });
  if (result.status !== 0) throw new Error("Migration failed");
  console.log(`Disposable database ${TEST_DB} ready.`);
}

function start() {
  const child = spawn("node", ["--import", "tsx", "src/server.ts"], {
    cwd: API_DIR,
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl(),
      API_PORT: TEST_PORT,
      NODE_ENV: "development",
      DEPLOYMENT_MODE: process.env.PHASE3_DEPLOYMENT_MODE ?? "single_pc",
      API_BIND_HOST: "127.0.0.1",
      AUTH_SESSION_HOURS: "8",
      AUTH_INVITATION_HOURS: "48",
      AI_ENABLED: "false",
    },
    stdio: "inherit",
    shell: true,
  });
  child.on("exit", (code) => process.exit(code ?? 0));
  process.on("SIGINT", () => child.kill());
  process.on("SIGTERM", () => child.kill());
}

async function sql(statement, params = []) {
  return withPool(
    testDatabaseUrl(),
    async (pool) => (await pool.query(statement, params)).rows,
  );
}

module.exports = {
  reset,
  start,
  sql,
  TEST_PORT,
  TEST_DB,
  testDatabaseUrl,
  API_DIR,
};

if (require.main === module) {
  const [command, ...rest] = process.argv.slice(2);
  (async () => {
    if (command === "reset") await reset();
    else if (command === "start") start();
    else if (command === "sql")
      console.log(JSON.stringify(await sql(rest.join(" ")), null, 1));
    else throw new Error("Usage: reset | start | sql <statement>");
  })().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
