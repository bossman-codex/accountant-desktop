import type { ConnectionStatus } from "../app/connection";
import type { StartupState } from "../app/startup";
import { useWorkingPeriod } from "../app/working-period";
import { useBranches } from "../app/branches";
import { ConnectionIndicator } from "../components/ConnectionIndicator";
import { shortDate } from "../books/format";
import { DateInput } from "../ui/DateInput";
import { SelectInput } from "../ui/SelectInput";
import { OrganizationSwitcher } from "./OrganizationSwitcher";
import { UserMenu } from "./UserMenu";
import { TopNavigation } from "./TopNavigation";
import { Breadcrumbs } from "./Breadcrumbs";
import type { Route } from "../app/router";
import { Icon } from "../components/Icon";

export interface TopBarProps {
  connection: ConnectionStatus;
  startup: StartupState;
  route: Route;
  development: boolean;
  can: (permission: string) => boolean;
}

/** The working period every register, ledger and report defaults to. */
function WorkingPeriodControl() {
  const period = useWorkingPeriod();
  const match = period.periods.find(
    (p) => p.startDate === period.fromDate && p.endDate === period.toDate,
  );
  return (
    <div className="topbar__period" role="group" aria-label="Working period">
      {period.periods.length ? (
        <SelectInput
          label="Accounting period"
          hideLabel
          value={match?.id ?? null}
          placeholder="Custom dates"
          options={period.periods.map((p) => ({
            value: p.id,
            label: `${p.name} (${p.status})`,
          }))}
          onChange={(id) => {
            const chosen = period.periods.find((p) => p.id === id);
            if (chosen)
              period.setRange({
                fromDate: chosen.startDate,
                toDate: chosen.endDate,
              });
          }}
        />
      ) : null}
      <DateInput
        label="Period from"
        hideLabel
        value={period.fromDate}
        onChange={(fromDate) =>
          fromDate &&
          period.setRange({
            fromDate,
            toDate: period.toDate < fromDate ? fromDate : period.toDate,
          })
        }
      />
      <span className="topbar__meta" aria-hidden="true">
        to
      </span>
      <DateInput
        label="Period to"
        hideLabel
        value={period.toDate}
        onChange={(toDate) =>
          toDate &&
          period.setRange({
            fromDate: period.fromDate > toDate ? toDate : period.fromDate,
            toDate,
          })
        }
      />
      <span className="visually-hidden">{`${shortDate(period.fromDate)} to ${shortDate(period.toDate)}`}</span>
    </div>
  );
}

function BranchControl() {
  const { branches, selectedBranchId, setSelectedBranchId, allBranches } =
    useBranches();
  if (branches.length <= 1) return null;
  return (
    <label className="topbar-period">
      <span>Branch</span>
      <select
        aria-label="Working branch"
        value={selectedBranchId ?? ""}
        onChange={(event) => setSelectedBranchId(event.target.value || null)}
      >
        <option value="">
          {allBranches ? "All branches" : "All accessible branches"}
        </option>
        {branches.map((branch) => (
          <option key={branch.id} value={branch.id}>
            {branch.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/**
 * Application bar: the company being worked on, the working period every
 * register and report defaults to, and the signed-in user. Connection status
 * only appears when something is wrong; build details live in the user menu
 * and the navigation footer.
 */
export function TopBar({
  connection,
  startup,
  route,
  development,
  can,
}: TopBarProps) {
  return (
    <header className="topbar" role="banner">
      <a className="topbar__brand" href="#/" aria-label="Go to Home">
        <span className="topbar__brand-mark" aria-hidden="true">
          <Icon name="accounting" />
        </span>
        <span className="topbar__brand-name">Accountant</span>
      </a>
      <TopNavigation
        activeRoute={route.id}
        development={development}
        can={can}
      />
      <div className="topbar__status">
        {connection !== "connected" ? (
          <ConnectionIndicator status={connection} />
        ) : null}
        <OrganizationSwitcher />
        <UserMenu
          activeRoute={route.id}
          about={
            startup.version
              ? `Desktop v${startup.version}${startup.environment === "development" ? " · development build" : ""}`
              : undefined
          }
        />
      </div>
    </header>
  );
}

export function WorkspaceContextBar({ route }: { route: Route }) {
  return (
    <div className="contextbar">
      <Breadcrumbs route={route} />
      <WorkingPeriodControl />
      <BranchControl />
    </div>
  );
}
