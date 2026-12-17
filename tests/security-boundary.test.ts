import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { trustedSender } from "../src/main/security";
import { IPC_CHANNELS } from "../src/shared/ipc.types";

const root = join(__dirname, "..");
const read = (relative: string) => readFileSync(join(root, relative), "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

describe("preload bridge", () => {
  const preload = read("src/preload/index.ts");

  it("exposes a fixed bridge: startup, health, identity, master data and the books namespaces only", () => {
    const methods = [...preload.matchAll(/^\s+(\w+): \([^)]*\) =>/gm)].map(
      (match) => match[1],
    );
    const identity = [
      "acceptInvitation",
      "bootstrapStatus",
      "checkHealth",
      "createCompany",
      "getStartupInfo",
      "getState",
      "refresh",
      "selectOrganization",
      "signIn",
      "signOut",
      "subscribe",
    ];
    // Five master-data namespaces: list/get/create each; update only for
    // customers and suppliers (the API defines no other PATCH). The control
    // accounts a company must choose before posting are read and saved here
    // too, through their own fixed channels.
    const masterData = [
      ...["list", "get", "create", "update"],
      ...["list", "get", "create", "update"],
      ...[
        "list",
        "get",
        "create",
        "update",
        "delete",
        "import",
        "chooseImportFile",
        "saveImportTemplate",
      ],
      ...["list", "get", "create", "update"],
      ...["list", "get", "create"],
      ...["list", "get", "create"],
      ...["get", "save"],
      // Company identity, and who may work in this company.
      ...["get", "save"],
      ...[
        "members",
        "roles",
        "updateMember",
        "invite",
        "invitations",
        "revokeInvitation",
        "copyInvitationToken",
      ],
      // Customer-facing documents: named by record, never by content.
      ...["get", "print", "save", "send"],
    ];
    // Books, ledgers and reports: journals, documents, payments, expenses, report.
    const ledger = [
      "list",
      "get",
      "createBatch",
      "postBatch",
      "voidDraft",
      "reverse",
      "list",
      "get",
      "createBatch",
      "postBatch",
      "voidDraft",
      "open",
      "taxOptions",
      "list",
      "record",
      "list",
      "record",
      "report",
    ];
    // Payroll: employees, components, assignments and runs.
    const payroll = [
      "list",
      "create",
      "update",
      "list",
      "create",
      "list",
      "create",
      "end",
      "list",
      "get",
      "create",
      "calculate",
      "approve",
      "post",
      "payslip",
    ];
    const controls = [
      ...["list", "create", "update"],
      ...["list", "get"],
      ...["list", "create", "update"],
      ...["list", "submit", "approve", "reject"],
    ];
    // Bank reconciliation: statements, sessions and matching. Never posts.
    const reconciliation = [
      ...["statements", "statement", "importStatement"],
      ...["list", "start", "get", "candidates"],
      ...["match", "unmatch", "autoMatch", "complete"],
    ];
    // Live updates: one subscription to change notices pushed by main.
    const liveUpdates = ["subscribe"];
    expect(methods.sort()).toEqual(
      [
        ...identity,
        ...masterData,
        ...ledger,
        ...payroll,
        ...controls,
        ...reconciliation,
        ...liveUpdates,
      ].sort(),
    );
    // Frozen: identity, live updates, five master-data namespaces, the
    // control-account namespace, four ledger namespaces, ledger, four payroll
    // namespaces, payroll, controls, reconciliation, the bridge itself.
    expect(preload.match(/Object\.freeze\(/g)).toHaveLength(29);
    // The renderer can never supply the organization: no master-data call
    // carries an organization key (the identity switcher is the only mention).
    expect(preload).not.toMatch(/organizationId\s*[:,}]/);
    expect(preload.match(/organizationId/g)).toHaveLength(2);
    expect(preload.match(/exposeInMainWorld\(/g)).toHaveLength(1);
    expect(preload).toContain('exposeInMainWorld("accountant"');
    const code = preload.replace(/^\s*\/\/.*$/gm, "");
    expect(code).not.toMatch(
      /sessionToken|password|Bearer|authorization|fetch\(/i,
    );
  });

  it("uses only the fixed channels registered by main and no local runtime imports", () => {
    // Every literal in the preload is a channel main registers, and vice versa.
    const literals = [
      ...preload.matchAll(/"([a-z-]+:[a-z-]+)" satisfies IpcChannelName/g),
    ].map((m) => m[1]);
    expect(literals.sort()).toEqual(Object.values(IPC_CHANNELS).sort());
    const invoked = [
      ...preload.matchAll(/ipcRenderer\.invoke\((\w+)(?:,[^)]*)?\)/g),
    ].map((m) => m[1]);
    // All invoke channels plus exactly two push channels (identity:changed
    // and live:change); the renderer can listen, never choose a channel.
    expect(new Set(invoked).size).toBe(Object.values(IPC_CHANNELS).length - 2);
    expect(
      [...preload.matchAll(/ipcRenderer\.on\((\w+)/g)].map((m) => m[1]).sort(),
    ).toEqual(["IDENTITY_CHANGED", "LIVE_CHANGE"]);
    const runtimeImports = [
      ...preload.matchAll(/^import (?!type )[^;]*from "([^"]+)"/gm),
    ].map((m) => m[1]);
    expect(runtimeImports).toEqual(["electron"]);
    expect(preload).not.toMatch(/invoke\([^)]*(channel|name|url|path)/i);
  });
});

describe("renderer isolation", () => {
  const files = walk(join(root, "src/renderer")).filter((f) =>
    /\.(ts|tsx)$/.test(f),
  );

  it("has no direct network, Node or Electron access in renderer sources", () => {
    expect(files.length).toBeGreaterThan(5);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/\bfetch\s*\(/);
      expect(source, file).not.toMatch(/XMLHttpRequest|WebSocket|EventSource/);
      expect(source, file).not.toMatch(
        /ipcRenderer|contextBridge|from "electron"/,
      );
      expect(source, file).not.toMatch(
        /\brequire\s*\(|from "node:|process\.env/,
      );
      expect(source, file).not.toMatch(/http:\/\/|https:\/\//);
      // Session secrets and transport headers are main-process concerns only.
      expect(source, file).not.toMatch(
        /Bearer|authorization|safeStorage|x-organization-id/i,
      );
    }
  });

  it("ships a CSP that denies renderer networking and inline code", () => {
    const html = read("src/renderer/index.html");
    const csp =
      /Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|http:|https:/);
  });
});

describe("main-process sender validation", () => {
  const expected = "file:///app/dist/renderer/index.html";
  const good = {
    knownWindow: true,
    mainFrame: true,
    url: expected,
    argumentCount: 0,
  };

  it("accepts the bundled document, with or without a hash route", () => {
    expect(trustedSender(good, expected)).toBe(true);
    expect(trustedSender({ ...good, url: expected + "#/" }, expected)).toBe(
      true,
    );
  });

  it("rejects unknown windows, subframes, other documents and extra arguments", () => {
    expect(trustedSender({ ...good, knownWindow: false }, expected)).toBe(
      false,
    );
    expect(trustedSender({ ...good, mainFrame: false }, expected)).toBe(false);
    expect(
      trustedSender({ ...good, url: "file:///app/other.html" }, expected),
    ).toBe(false);
    expect(
      trustedSender({ ...good, url: "https://example.invalid/" }, expected),
    ).toBe(false);
    expect(trustedSender({ ...good, argumentCount: 1 }, expected)).toBe(false);
    expect(trustedSender(good, expected, 1)).toBe(false);
  });
});
