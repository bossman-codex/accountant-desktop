import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

/** Subset of Electron's safeStorage used here, so tests can substitute one. */
export interface Encryption {
  isEncryptionAvailable(): boolean;
  encryptString(plainText: string): Buffer;
  decryptString(encrypted: Buffer): string;
}

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Persists the opaque API session token between launches, encrypted at rest
 * with the operating system's user-scoped store (Electron safeStorage: DPAPI
 * on Windows). Only the main process reads it; the renderer never receives
 * the token. Without OS encryption the token is kept in memory only.
 */
export class SessionStore {
  private readonly file: string;

  constructor(
    userDataDir: string,
    private readonly encryption: Encryption,
  ) {
    this.file = join(userDataDir, "session.bin");
  }

  get persistent(): boolean {
    return this.encryption.isEncryptionAvailable();
  }

  read(): string | null {
    if (!this.persistent || !existsSync(this.file)) return null;
    try {
      const token = this.encryption.decryptString(readFileSync(this.file));
      if (TOKEN_PATTERN.test(token)) return token;
    } catch {
      // Undecryptable or corrupt: treat as no session, and remove it.
      console.error("Stored session could not be read and was removed.");
    }
    this.clear();
    return null;
  }

  write(token: string): void {
    if (!TOKEN_PATTERN.test(token))
      throw new Error("Refusing to store a malformed session token.");
    if (!this.persistent) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, this.encryption.encryptString(token), {
      mode: 0o600,
    });
  }

  clear(): void {
    try {
      rmSync(this.file, { force: true });
    } catch {
      // Nothing to clear.
    }
  }
}

/** Non-secret desktop preferences, e.g. the last active organization id. */
export interface Preferences {
  activeOrganizationId?: string;
}

export class PreferenceStore {
  private readonly file: string;

  constructor(userDataDir: string) {
    this.file = join(userDataDir, "preferences.json");
  }

  read(): Preferences {
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.file, "utf8"));
      if (typeof parsed !== "object" || parsed === null) return {};
      const value = parsed as Record<string, unknown>;
      return typeof value.activeOrganizationId === "string"
        ? { activeOrganizationId: value.activeOrganizationId }
        : {};
    } catch {
      return {};
    }
  }

  write(preferences: Preferences): void {
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      writeFileSync(this.file, JSON.stringify(preferences), "utf8");
    } catch {
      // Preferences are a convenience; failing to persist them is not an error.
    }
  }
}
