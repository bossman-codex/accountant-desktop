import { app, BrowserWindow } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { secureWebPreferences } from "./security";

export const rendererUrl = pathToFileURL(
  join(__dirname, "../renderer/index.html"),
).href;

const DEFAULT_SIZE = { width: 1440, height: 900 };
const MIN_SIZE = { width: 800, height: 560 };

/** Development/smoke only: `DESKTOP_WINDOW_SIZE=1366x768` opens at that size. */
function initialSize(): { width: number; height: number } {
  if (app.isPackaged) return DEFAULT_SIZE;
  const match = /^(\d{3,5})x(\d{3,5})$/.exec(
    process.env.DESKTOP_WINDOW_SIZE ?? "",
  );
  if (!match) return DEFAULT_SIZE;
  return {
    width: Math.max(MIN_SIZE.width, Number(match[1])),
    height: Math.max(MIN_SIZE.height, Number(match[2])),
  };
}

export function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    ...initialSize(),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    // Matches --color-workspace-bg so the first paint does not flash white.
    backgroundColor: "#f4f5f3",
    webPreferences: {
      ...secureWebPreferences,
      preload: join(__dirname, "../preload/index.js"),
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-attach-webview", (event) =>
    event.preventDefault(),
  );
  window.webContents.on("render-process-gone", () => {
    console.error("Desktop renderer stopped.");
  });
  window.once("ready-to-show", () => window.show());
  void window
    .loadURL(rendererUrl)
    .catch(() => console.error("Failed to load desktop renderer."));
  return window;
}
