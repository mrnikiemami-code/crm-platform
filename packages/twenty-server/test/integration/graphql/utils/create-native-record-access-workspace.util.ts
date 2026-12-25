import { randomUUID } from 'node:crypto';

import gql from 'graphql-tag';
import { activateWorkspace } from 'test/integration/graphql/utils/activate-workspace.util';
import { getAuthTokensFromLoginToken } from 'test/integration/graphql/utils/get-auth-tokens-from-login-token.util';
import { makeGraphqlAPIRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { signUpInNewWorkspace } from 'test/integration/graphql/utils/sign-up-in-new-workspace.util';
import { signUp } from 'test/integration/graphql/utils/sign-up.util';
import { WorkspaceActivationStatus } from 'twenty-shared/workspace';

export const createNativeRecordAccessWorkspace = async () => {
  const email = `access-admin-${randomUUID()}@example.com`;
  const signUpResult = await signUp({
    input: { email, password: `Test!${randomUUID()}` },
  });

  expect(signUpResult.errors).toBeUndefined();

  const workspaceResult = await signUpInNewWorkspace({
    accessToken:
      signUpResult.data.signUp.tokens.accessOrWorkspaceAgnosticToken.token,
    displayName: 'Record Access Integration',
  });

  expect(workspaceResult.errors).toBeUndefined();

  const { loginToken, workspace } = workspaceResult.data.signUpInNewWorkspace;
  const origin = workspace.workspaceUrls?.subdomainUrl;

  expect(origin).toBeTruthy();

  const tokenResult = await getAuthTokensFromLoginToken({
    loginToken: loginToken.token,
    origin,
  });

  expect(tokenResult.errors).toBeUndefined();

  const adminToken =
    tokenResult.data.getAuthTokensFromLoginToken.tokens
      .accessOrWorkspaceAgnosticToken.token;
  const activation = await activateWorkspace({ accessToken: adminToken });

  expect(activation.errors).toBeUndefined();
  expect(activation.data.activateWorkspace).toMatchObject({
    id: workspace.id,
    activationStatus: WorkspaceActivationStatus.ACTIVE,
    inviteHash: expect.any(String),
  });

  const member = await makeGraphqlAPIRequest(
    {
      query: gql`
        query FixtureAdministrator($email: String!) {
          workspaceMember(filter: { userEmail: { eq: $email } }) {
            id
            userEmail
          }
        }
      `,
      variables: { email },
    },
    adminToken,
  );

  expect(member.body.errors).toBeUndefined();
  expect(member.body.data.workspaceMember).toMatchObject({
    id: expect.any(String),
    userEmail: email,
  });

  return {
    workspaceId: workspace.id,
    inviteHash: activation.data.activateWorkspace.inviteHash,
    adminToken,
  };
};
