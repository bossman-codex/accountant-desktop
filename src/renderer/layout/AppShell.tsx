import type { ReactNode } from "react";

export interface AppShellProps {
  topBar: ReactNode;
  contextBar: ReactNode;
  children: ReactNode;
}

/**
 * Persistent desktop frame: primary navigation, compact location/context row,
 * and the full-width workspace. Only the workspace scrolls.
 */
export function AppShell({ topBar, contextBar, children }: AppShellProps) {
  return (
    <div className="app-shell">
      {topBar}
      {contextBar}
      <main className="workspace" id="workspace" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
