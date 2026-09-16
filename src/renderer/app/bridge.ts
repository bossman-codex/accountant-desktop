import type { DesktopBridge } from "../../shared/ipc.types";

declare global {
  interface Window {
    /** Installed by the preload script. Absent only if the preload failed. */
    accountant?: Readonly<DesktopBridge>;
  }
}

/** The only path from the renderer to the outside world. */
export function getBridge(): DesktopBridge | null {
  return window.accountant ?? null;
}
