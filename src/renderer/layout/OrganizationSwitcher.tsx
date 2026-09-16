import { useState } from "react";
import { useIdentity } from "../app/identity";
import { MenuButton } from "../ui/MenuButton";

/**
 * Compact company context for the top bar. One membership: the name, no
 * control. Several: a menu of real memberships by business name. Internal
 * organization ids never appear and are never typed by the user.
 */
export function OrganizationSwitcher() {
  const { snapshot, activeMembership, selectOrganization } = useIdentity();
  const [switching, setSwitching] = useState(false);
  const memberships = snapshot?.memberships ?? [];

  if (!activeMembership)
    return <span className="topbar__placeholder">No company access</span>;

  if (memberships.length === 1)
    return (
      <span className="topbar__company" title={`Company: ${activeMembership.name}`}>
        {activeMembership.name}
      </span>
    );

  return (
    <MenuButton
      label={`Company: ${activeMembership.name}. Switch company`}
      variant="ghost"
      size="sm"
      className="topbar__company-switch"
      disabled={switching}
      trigger={<span className="topbar__company">{activeMembership.name}</span>}
      items={memberships.map((membership) => ({
        id: membership.id,
        label: membership.name,
        selected: membership.id === activeMembership.id,
        onSelect: () => {
          if (membership.id === activeMembership.id) return;
          setSwitching(true);
          void selectOrganization(membership.id).finally(() => setSwitching(false));
        },
      }))}
    />
  );
}
