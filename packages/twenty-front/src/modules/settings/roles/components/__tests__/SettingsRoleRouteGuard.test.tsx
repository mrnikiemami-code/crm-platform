import { render, screen } from '@testing-library/react';
import { createStore, Provider as JotaiProvider } from 'jotai';

import { SettingsRoleRouteGuard } from '@/settings/roles/components/SettingsRoleRouteGuard';
import { hasLoadedRecordAccessRules } from '@/settings/roles/role-permissions/object-level-permissions/record-level-permissions/independent/assertRecordAccessDraftForSave';
import { settingsDraftRoleFamilyState } from '@/settings/roles/states/settingsDraftRoleFamilyState';
import { settingsPersistedRoleFamilyState } from '@/settings/roles/states/settingsPersistedRoleFamilyState';
import { settingsRoleIdsState } from '@/settings/roles/states/settingsRoleIdsState';
import { settingsRolesIsLoadingState } from '@/settings/roles/states/settingsRolesIsLoadingState';
import { type RoleWithPartialMembers } from '@/settings/roles/types/RoleWithPartialMembers';
import {
  WorkspaceSurfaceContext,
  type WorkspaceSurfaceContextValue,
} from '@/ui/layout/contexts/WorkspaceSurfaceContext';
import { useAtomFamilyStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomFamilyStateValue';
import { mockedRoles } from '~/testing/mock-data/generated/metadata/roles/mock-roles-data';

const RecordAccessEditorProbe = () => {
  const settingsDraftRole = useAtomFamilyStateValue(
    settingsDraftRoleFamilyState,
    'role-1',
  );

  return hasLoadedRecordAccessRules('role-1', settingsDraftRole) ? (
    <button>Add filter</button>
  ) : (
    <p>Record access rules are not ready to edit.</p>
  );
};

jest.mock('@/settings/roles/components/SettingsRolesQueryEffect', () => ({
  SettingsRolesQueryEffect: () => null,
}));

jest.mock('@/app/routing/components/WorkspaceRouteUnavailable', () => ({
  WorkspaceRouteUnavailable: () => <div data-testid="route-unavailable" />,
}));

const renderGuard = ({
  surface,
  roleIds,
  persistedRole,
}: {
  surface: WorkspaceSurfaceContextValue['type'];
  roleIds: string[];
  persistedRole?: RoleWithPartialMembers;
}) => {
  const store = createStore();

  store.set(
    settingsPersistedRoleFamilyState.atomFamily('role-1'),
    persistedRole,
  );
  store.set(settingsRoleIdsState.atom, roleIds);
  store.set(settingsRolesIsLoadingState.atom, false);

  render(
    <JotaiProvider store={store}>
      <WorkspaceSurfaceContext.Provider
        value={{
          type: surface,
          instanceId: `${surface}-surface`,
          ownsRouteLocation: true,
        }}
      >
        <SettingsRoleRouteGuard roleId="role-1">
          <div data-testid="role-page" />
          <RecordAccessEditorProbe />
        </SettingsRoleRouteGuard>
      </WorkspaceSurfaceContext.Provider>
    </JotaiProvider>,
  );
};

describe('SettingsRoleRouteGuard', () => {
  it('loads record access rules when opening an object permission route directly', () => {
    renderGuard({
      surface: 'main',
      roleIds: ['role-1'],
      persistedRole: {
        ...mockedRoles[0],
        id: 'role-1',
        rowLevelPermissionPredicates: [],
        rowLevelPermissionPredicateGroups: [],
      },
    });

    expect(screen.getByRole('button', { name: 'Add filter' })).toBeVisible();
  });
  it('contains a missing role in the side panel', () => {
    renderGuard({ surface: 'side-panel', roleIds: [] });

    expect(screen.getByTestId('route-unavailable')).toBeInTheDocument();
    expect(screen.queryByTestId('role-page')).not.toBeInTheDocument();
  });

  it('contains a missing role on the main surface', () => {
    renderGuard({ surface: 'main', roleIds: [] });

    expect(screen.getByTestId('route-unavailable')).toBeInTheDocument();
    expect(screen.queryByTestId('role-page')).not.toBeInTheDocument();
  });
});
