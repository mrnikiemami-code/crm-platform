import * as Sentry from '@sentry/node';
import { isLocalReportingEndpoint } from 'twenty-shared/utils';

type WorkspaceSentryFields = {
  workspaceId: string;
  userWorkspaceId?: string;
};

export const applyWorkspaceSentryFields = (
  fields: WorkspaceSentryFields,
): void => {
  // Check the active client before attaching identifiers to a scope.
  const options = Sentry.getClient()?.getOptions();
  const installation = process.env.SERVER_URL;

  if (
    !options ||
    options.enabled === false ||
    typeof options.dsn !== 'string' ||
    !isLocalReportingEndpoint(options.dsn, installation) ||
    (options.tunnel !== undefined &&
      !isLocalReportingEndpoint(options.tunnel, installation))
  ) {
    return;
  }

  Sentry.setUser({
    id: fields.userWorkspaceId ?? fields.workspaceId,
  });

  Sentry.setTag('crm.workspace.id', fields.workspaceId);
  if (fields.userWorkspaceId) {
    Sentry.setTag('crm.user_workspace.id', fields.userWorkspaceId);
  }

  Sentry.setContext('crm', {
    workspace_id: fields.workspaceId,
    ...(fields.userWorkspaceId && {
      user_workspace_id: fields.userWorkspaceId,
    }),
  });
};
