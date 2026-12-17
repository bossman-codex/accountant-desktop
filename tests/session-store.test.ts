import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  PreferenceStore,
  SessionStore,
  type Encryption,
} from "../src/main/session-store";
import {
  INPUT_INVALID,
  parseAcceptInvitationInput,
  parseCreateCompanyInput,
  parseOrganizationId,
  parseSignInInput,
} from "../src/main/identity-input";

const TOKEN = "s".repeat(43);

/** Reversible stand-in for Electron safeStorage: XOR with a fixed key + marker. */
const fakeEncryption: Encryption = {
  isEncryptionAvailable: () => true,
  encryptString: (text) =>
    Buffer.concat([
      Buffer.from("enc:"),
      Buffer.from(text).map((b) => b ^ 0x5a),
    ]),
  decryptString: (buffer) => {
    if (!buffer.subarray(0, 4).equals(Buffer.from("enc:")))
      throw new Error("not encrypted");
    return Buffer.from(buffer.subarray(4).map((b) => b ^ 0x5a)).toString();
  },
};

let dir: string;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("SessionStore", () => {
  it("persists only an encrypted token and reads it back", () => {
    dir = mkdtempSync(join(tmpdir(), "session-store-"));
    const store = new SessionStore(dir, fakeEncryption);
    store.write(TOKEN);
    const raw = readFileSync(join(dir, "session.bin"));
    expect(raw.toString("utf8")).not.toContain(TOKEN);
    expect(new SessionStore(dir, fakeEncryption).read()).toBe(TOKEN);
    store.clear();
    expect(existsSync(join(dir, "session.bin"))).toBe(false);
    expect(store.read()).toBeNull();
  });

  it("refuses malformed tokens and discards undecryptable files", () => {
    dir = mkdtempSync(join(tmpdir(), "session-store-"));
    const store = new SessionStore(dir, fakeEncryption);
    expect(() => store.write("not a token")).toThrow();
    store.write(TOKEN);
    const broken = new SessionStore(dir, {
      ...fakeEncryption,
      decryptString: () => {
        throw new Error("key changed");
      },
    });
    expect(broken.read()).toBeNull();
    expect(existsSync(join(dir, "session.bin"))).toBe(false);
  });

  it("keeps the session in memory only when OS encryption is unavailable", () => {
    dir = mkdtempSync(join(tmpdir(), "session-store-"));
    const store = new SessionStore(dir, {
      ...fakeEncryption,
      isEncryptionAvailable: () => false,
    });
    store.write(TOKEN);
    expect(existsSync(join(dir, "session.bin"))).toBe(false);
    expect(store.read()).toBeNull();
  });

  it("stores non-secret preferences separately", () => {
    dir = mkdtempSync(join(tmpdir(), "session-store-"));
    const preferences = new PreferenceStore(dir);
    expect(preferences.read()).toEqual({});
    preferences.write({
      activeOrganizationId: "11111111-1111-4111-8111-111111111111",
    });
    expect(new PreferenceStore(dir).read()).toEqual({
      activeOrganizationId: "11111111-1111-4111-8111-111111111111",
    });
    expect(readFileSync(join(dir, "preferences.json"), "utf8")).not.toContain(
      TOKEN,
    );
  });
});

describe("identity IPC input validation", () => {
  it("normalizes sign-in input and rejects bad shapes", () => {
    expect(
      parseSignInInput({ email: " Owner@Example.test ", password: "x" }),
    ).toEqual({
      ok: true,
      data: { email: "owner@example.test", password: "x" },
    });
    expect(parseSignInInput({ email: "a@b.c" })).toEqual({
      ok: false,
      error: INPUT_INVALID,
    });
    expect(parseSignInInput("nope").ok).toBe(false);
    expect(
      parseSignInInput({ email: "a@b.c", password: "p".repeat(129) }).ok,
    ).toBe(false);
  });

  it("validates company creation against the API's field rules", () => {
    const valid = {
      organizationName: " Fictional Co ",
      countryCode: "NG",
      currencyCode: "NGN",
      firstName: "First",
      lastName: "",
      email: "OWNER@example.test",
      password: "correct horse battery",
    };
    const parsed = parseCreateCompanyInput(valid);
    expect(parsed.ok && parsed.data).toEqual({
      organizationName: "Fictional Co",
      countryCode: "NG",
      currencyCode: "NGN",
      firstName: "First",
      email: "owner@example.test",
      password: "correct horse battery",
    });
    expect(parseCreateCompanyInput({ ...valid, password: "short" }).ok).toBe(
      false,
    );
    expect(parseCreateCompanyInput({ ...valid, countryCode: "ng" }).ok).toBe(
      false,
    );
    expect(parseCreateCompanyInput({ ...valid, currencyCode: "NGNX" }).ok).toBe(
      false,
    );
    expect(parseCreateCompanyInput({ ...valid, setupToken: "bad" }).ok).toBe(
      false,
    );
    expect(
      parseCreateCompanyInput({ ...valid, setupToken: "k".repeat(43) }).ok,
    ).toBe(true);
  });

  it("validates invitation acceptance and organization ids", () => {
    expect(parseAcceptInvitationInput({ token: "i".repeat(43) })).toEqual({
      ok: true,
      data: { token: "i".repeat(43) },
    });
    expect(
      parseAcceptInvitationInput({
        token: "i".repeat(43),
        firstName: " A ",
        password: "correct horse battery",
      }),
    ).toEqual({
      ok: true,
      data: {
        token: "i".repeat(43),
        firstName: "A",
        password: "correct horse battery",
      },
    });
    expect(parseAcceptInvitationInput({ token: "short" }).ok).toBe(false);
    expect(
      parseAcceptInvitationInput({ token: "i".repeat(43), password: "short" })
        .ok,
    ).toBe(false);
    expect(parseOrganizationId("11111111-1111-4111-8111-111111111111").ok).toBe(
      true,
    );
    expect(parseOrganizationId("not-a-uuid").ok).toBe(false);
  });
});
