import type { ConnectionStatus } from "../app/connection";
import type { StartupState } from "../app/startup";
import { useWorkingPeriod } from "../app/working-period";
import { ConnectionIndicator } from "../components/ConnectionIndicator";
import { shortDate } from "../books/format";
import { DateInput } from "../ui/DateInput";
import { SelectInput } from "../ui/SelectInput";
import { OrganizationSwitcher } from "./OrganizationSwitcher";
import { UserMenu } from "./UserMenu";

export interface TopBarProps {
  connection: ConnectionStatus;
  startup: StartupState;
}

/** The working period every register, ledger and report defaults to. */
function WorkingPeriodControl() {
  const period = useWorkingPeriod();
  const match = period.periods.find((p) => p.startDate === period.fromDate && p.endDate === period.toDate);
  return (
    <div className="topbar__period" role="group" aria-label="Working period">
      {period.periods.length ? (
        <SelectInput
          label="Accounting period"
          hideLabel
          value={match?.id ?? null}
          placeholder="Custom dates"
          options={period.periods.map((p) => ({ value: p.id, label: `${p.name} (${p.status})` }))}
          onChange={(id) => {
            const chosen = period.periods.find((p) => p.id === id);
            if (chosen) period.setRange({ fromDate: chosen.startDate, toDate: chosen.endDate });
          }}
        />
      ) : null}
      <DateInput label="Period from" hideLabel value={period.fromDate} onChange={(fromDate) => fromDate && period.setRange({ fromDate, toDate: period.toDate < fromDate ? fromDate : period.toDate })} />
      <span className="topbar__meta" aria-hidden="true">to</span>
      <DateInput label="Period to" hideLabel value={period.toDate} onChange={(toDate) => toDate && period.setRange({ fromDate: period.fromDate > toDate ? toDate : period.fromDate, toDate })} />
      <span className="visually-hidden">{`${shortDate(period.fromDate)} to ${shortDate(period.toDate)}`}</span>
    </div>
  );
}

/**
 * ERP application bar: company, working period and user. Connection status only
 * appears when something is wrong; build details live in the user menu.
 */
export function TopBar({ connection, startup }: TopBarProps) {
  return (
    <header className="topbar" role="banner">
      <div className="topbar__context">
        <span className="topbar__title">Accountant</span>
        <span className="topbar__divider" aria-hidden="true" />
        <OrganizationSwitcher />
        <span className="topbar__divider" aria-hidden="true" />
        <WorkingPeriodControl />
      </div>
      <div className="topbar__status">
        {connection !== "connected" ? <ConnectionIndicator status={connection} /> : null}
        <UserMenu about={startup.version ? `Desktop v${startup.version}${startup.environment === "development" ? " · development build" : ""}` : undefined} />
      </div>
    </header>
  );
}
