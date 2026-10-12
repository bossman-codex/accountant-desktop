import type { ConnectionState } from "../app/connection";
import type { StartupState } from "../app/startup";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { InlineNotice } from "../components/InlineNotice";
import { PageHeader } from "../layout/PageHeader";
import { StyleReference } from "./StyleReference";

export interface HomePageProps {
  connection: ConnectionState;
  startup: StartupState;
  onCheckConnection: () => void;
}

function formatTime(value: Date | null): string {
  return value
    ? value.toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "—";
}

/**
 * Minimal Home used to judge the shell: header, toolbar, empty state, and a
 * restrained notice when the API cannot be reached. No accounting content.
 */
export function HomePage({
  connection,
  startup,
  onCheckConnection,
}: HomePageProps) {
  const checking = connection.status === "checking";
  const development = startup.environment === "development";
  return (
    <div className="page">
      <PageHeader
        title="Home"
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={onCheckConnection}
            disabled={checking}
          >
            {checking ? "Checking…" : "Check connection"}
          </Button>
        }
      />
      <div className="page-body">
        {connection.status === "unavailable" ||
        connection.status === "configuration" ||
        connection.status === "error" ? (
          <InlineNotice
            tone={connection.status === "error" ? "danger" : "warning"}
            title={
              connection.status === "configuration"
                ? "API configuration needed"
                : "Accounting service unavailable"
            }
            actions={
              <Button variant="ghost" size="sm" onClick={onCheckConnection}>
                Retry
              </Button>
            }
          >
            {connection.detail}
          </InlineNotice>
        ) : null}

        <EmptyState
          title="Your accounting workspace will appear here."
          text="Modules are introduced in later phases."
        />

        {development ? (
          <section className="panel" aria-labelledby="connection-heading">
            <h2 id="connection-heading" className="section-heading">
              Connection
            </h2>
            <dl className="meta-list">
              <dt>API address</dt>
              <dd className="mono">{startup.apiBaseUrl ?? "Not configured"}</dd>
              <dt>Environment</dt>
              <dd>{startup.environment}</dd>
              <dt>Last checked</dt>
              <dd className="mono">{formatTime(connection.checkedAt)}</dd>
            </dl>
          </section>
        ) : null}

        {development ? <StyleReference /> : null}
      </div>
    </div>
  );
}
