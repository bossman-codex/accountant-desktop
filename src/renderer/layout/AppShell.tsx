import type { ReactNode } from "react";

export interface AppShellProps {
  topBar: ReactNode;
  sidebar: ReactNode;
  children: ReactNode;
}

/**
 * Persistent desktop frame: top bar across the full width, sidebar on the
 * left, workspace filling the rest. Only the workspace scrolls.
 */
export function AppShell({ topBar, sidebar, children }: AppShellProps) {
  return (
    <div className="app-shell">
      {topBar}
      {sidebar}
      <main className="workspace" id="workspace" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
