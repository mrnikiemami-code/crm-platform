import { type ReactNode } from 'react';

import { WorkspaceRouteUnavailable } from '@/app/routing/components/WorkspaceRouteUnavailable';
import { SettingsSkeletonLoader } from '@/settings/components/SettingsSkeletonLoader';
import { SettingsRolesQueryEffect } from '@/settings/roles/components/SettingsRolesQueryEffect';
import { SettingsRoleEditEffect } from '@/settings/roles/role/components/SettingsRoleEditEffect';
import { settingsRoleIdsState } from '@/settings/roles/states/settingsRoleIdsState';
import { settingsRolesIsLoadingState } from '@/settings/roles/states/settingsRolesIsLoadingState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';

export const SettingsRoleRouteGuard = ({
  roleId,
  children,
}: {
  roleId: string;
  children: ReactNode;
}) => {
  const settingsRoleIds = useAtomStateValue(settingsRoleIdsState);
  const settingsRolesIsLoading = useAtomStateValue(settingsRolesIsLoadingState);

  const guardedChildren = settingsRolesIsLoading ? (
    <SettingsSkeletonLoader />
  ) : settingsRoleIds.includes(roleId) ? (
    <>
      <SettingsRoleEditEffect roleId={roleId} />
      {children}
    </>
  ) : (
    <WorkspaceRouteUnavailable />
  );

  return (
    <>
      <SettingsRolesQueryEffect />
      {guardedChildren}
    </>
  );
};
