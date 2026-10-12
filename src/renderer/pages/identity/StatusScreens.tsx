import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import type { StartupState } from "../../app/startup";
import { LoadingState } from "../../ui/states";

/** Shown only until the main process has validated any stored session. */
export function StartupScreen() {
  return (
    <div className="identity-screen identity-screen--quiet">
      <div className="identity-status" role="status" aria-live="polite">
        <LoadingState variant="block" label="Starting Accountant…" />
      </div>
    </div>
  );
}

export interface UnavailableScreenProps {
  reason: string | null;
  startup: StartupState;
  retrying: boolean;
  onRetry: () => void;
}

/**
 * API unreachable before any session could be validated. Distinct from being
 * signed out: a stored session is kept and re-validated on Retry.
 */
export function UnavailableScreen({
  reason,
  startup,
  retrying,
  onRetry,
}: UnavailableScreenProps) {
  return (
    <div className="identity-screen identity-screen--quiet">
      <main className="identity-status" aria-labelledby="unavailable-title">
        <h1 id="unavailable-title" className="identity-status__title">
          Accounting service unavailable
        </h1>
        <p className="identity-status__text">
          {reason ?? "The desktop could not reach the accounting service."}
        </p>
        {startup.environment === "development" && startup.apiBaseUrl ? (
          <p className="identity-status__meta mono">{startup.apiBaseUrl}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={onRetry}
            disabled={retrying}
          >
            {retrying ? "Retrying…" : "Retry"}
          </Button>
        </div>
      </main>
    </div>
  );
}

/** Authenticated user with no active memberships: the shell stays, work cannot start. */
export function NoCompanyAccess() {
  return (
    <div className="page">
      <div className="page-body">
        <EmptyState
          title="No company access"
          text="Your account is not an active member of any company. Ask an administrator for an invitation, then accept it from the user menu."
        />
      </div>
    </div>
  );
}
