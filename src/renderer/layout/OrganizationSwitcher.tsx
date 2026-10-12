import { useState } from "react";
import { useIdentity } from "../app/identity";
import { MenuButton } from "../ui/MenuButton";

/**
 * Compact company context for the top bar. One membership: the name, no
 * control. Several: a menu of real memberships by business name. Internal
 * organization ids never appear and are never typed by the user.
 */
/** First letters of the company name, for the compact top-bar mark. */
const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");

export function OrganizationSwitcher() {
  const { snapshot, activeMembership, selectOrganization } = useIdentity();
  const [switching, setSwitching] = useState(false);
  const memberships = snapshot?.memberships ?? [];

  if (!activeMembership)
    return <span className="topbar__placeholder">No company access</span>;

  const mark = (
    <span className="topbar__company-mark" aria-hidden="true">
      {initials(activeMembership.name)}
    </span>
  );

  if (memberships.length === 1)
    return (
      <span
        className="topbar__company-block"
        title={`Company: ${activeMembership.name}`}
      >
        {mark}
        <span className="topbar__company">{activeMembership.name}</span>
      </span>
    );

  return (
    <MenuButton
      label={`Company: ${activeMembership.name}. Switch company`}
      ariaLabel={`Company: ${activeMembership.name}. Switch company`}
      variant="ghost"
      size="sm"
      className="topbar__company-switch"
      disabled={switching}
      trigger={
        <span className="topbar__company-block">
          {mark}
          <span className="topbar__company">{activeMembership.name}</span>
        </span>
      }
      items={memberships.map((membership) => ({
        id: membership.id,
        label: membership.name,
        selected: membership.id === activeMembership.id,
        onSelect: () => {
          if (membership.id === activeMembership.id) return;
          setSwitching(true);
          void selectOrganization(membership.id).finally(() =>
            setSwitching(false),
          );
        },
      }))}
    />
  );
}
