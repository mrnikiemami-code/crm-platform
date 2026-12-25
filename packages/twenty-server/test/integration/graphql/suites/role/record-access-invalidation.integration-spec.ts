import { randomUUID } from 'node:crypto';

import gql from 'graphql-tag';
import { createNativeRecordAccessWorkspace } from 'test/integration/graphql/utils/create-native-record-access-workspace.util';
import { createRoleOperation } from 'test/integration/graphql/utils/create-custom-role-operation-factory.util';
import { createOneOperationFactory } from 'test/integration/graphql/utils/create-one-operation-factory.util';
import { deleteOneOperationFactory } from 'test/integration/graphql/utils/delete-one-operation-factory.util';
import { destroyOneOperationFactory } from 'test/integration/graphql/utils/destroy-one-operation-factory.util';
import { getAuthTokensFromLoginToken } from 'test/integration/graphql/utils/get-auth-tokens-from-login-token.util';
import { makeGraphqlAPIRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';
import { signUpInWorkspaceOperationFactory } from 'test/integration/graphql/utils/sign-up-in-workspace-operation-factory.util';
import { createUpsertObjectPermissionsOperation } from 'test/integration/graphql/utils/upsert-object-permission-operation-factory.util';
import { updateOneRoleQueryFactory } from 'test/integration/metadata/suites/role/utils/update-one-role-query-factory.util';
import { updateWorkspaceMemberRole } from 'test/integration/metadata/suites/role/utils/update-workspace-member-role.util';
import { makeMetadataAPIRequest } from 'test/integration/metadata/suites/utils/make-metadata-api-request.util';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { type RecordAccessPolicy } from 'twenty-shared/types';

import { ErrorCode } from 'src/engine/core-modules/graphql/utils/graphql-errors.util';

describe('A09/R10: record access on the next authenticated request', () => {
  let fixture: Awaited<ReturnType<typeof createNativeRecordAccessWorkspace>>;

  beforeAll(async () => {
    fixture = await createNativeRecordAccessWorkspace();
  });

  const requestAsAdmin = (
    operation: Parameters<typeof makeGraphqlAPIRequest>[0],
  ) => makeGraphqlAPIRequest(operation, fixture.adminToken);
  const requestMetadataAsAdmin = (
    operation: Parameters<typeof makeMetadataAPIRequest>[0],
  ) => makeMetadataAPIRequest(operation, fixture.adminToken);

  const memberIds = new Set<string>();
  const roleIds: string[] = [];
  const recordIds: string[] = [];
  const activePoliciesByRole = new Map<string, string>();

  const removeMember = async (memberId: string) => {
    expect(memberIds.has(memberId)).toBe(true);
    const response = await requestMetadataAsAdmin({
      query: gql`
        mutation RemoveMember($memberId: String!) {
          deleteUserFromWorkspace(workspaceMemberIdToDelete: $memberId) {
            id
          }
        }
      `,
      variables: { memberId },
    });
    expect(response.body.errors).toBeUndefined();
    expect(response.body.data.deleteUserFromWorkspace.id).toBeTruthy();
    memberIds.delete(memberId);
  };

  afterAll(async () => {
    const failures: string[] = [];
    const attempt = async (label: string, action: () => Promise<void>) => {
      try {
        await action();
      } catch {
        failures.push(label);
      }
    };

    for (const recordId of recordIds) {
      await attempt(`delete opportunity ${recordId}`, async () => {
        const operation = {
          objectMetadataSingularName: 'opportunity',
          gqlFields: 'id',
          recordId,
        };
        const deleted = await requestAsAdmin(
          deleteOneOperationFactory(operation),
        );
        expect(deleted.body.errors).toBeUndefined();
        expect(deleted.body.data.deleteOpportunity.id).toBe(recordId);
        const destroyed = await requestAsAdmin(
          destroyOneOperationFactory(operation),
        );
        expect(destroyed.body.errors).toBeUndefined();
        expect(destroyed.body.data.destroyOpportunity.id).toBe(recordId);
      });
    }
    for (const memberId of memberIds) {
      await attempt(`remove workspace member ${memberId}`, () =>
        removeMember(memberId),
      );
    }
    for (const roleId of roleIds) {
      const objectMetadataId = activePoliciesByRole.get(roleId);

      if (objectMetadataId !== undefined) {
        await attempt(`clear policy for role ${roleId}`, async () => {
          const cleared = await requestMetadataAsAdmin(
            createUpsertObjectPermissionsOperation(
              roleId,
              [{ objectMetadataId, recordAccessPolicy: null }],
              ['objectMetadataId', 'recordAccessPolicyState'],
            ),
          );
          expect(cleared.body.errors).toBeUndefined();
          expect(cleared.body.data.upsertObjectPermissions).toContainEqual({
            objectMetadataId,
            recordAccessPolicyState: 'cleared',
          });
        });
      }
      await attempt(`delete role ${roleId}`, async () => {
        const response = await requestMetadataAsAdmin({
          query: gql`
            mutation DeleteFixtureRole($roleId: UUID!) {
              deleteOneRole(roleId: $roleId)
            }
          `,
          variables: { roleId },
        });
        expect(response.body.errors).toBeUndefined();
        expect(response.body.data.deleteOneRole).toBe(roleId);
      });
    }
    expect(failures).toEqual([]);
  });

  it('applies policy, role, assignment and membership changes without renewing credentials', async () => {
    const objects = await requestMetadataAsAdmin({
      query: gql`
        query {
          objects(paging: { first: 1000 }) {
            edges {
              node {
                id
                nameSingular
              }
            }
          }
        }
      `,
    });
    expect(objects.body.errors).toBeUndefined();
    const objectMetadataId: string = objects.body.data.objects.edges.find(
      ({ node }: { node: { nameSingular: string } }) =>
        node.nameSingular === 'opportunity',
    ).node.id;

    const createRole = async (canReadAllObjectRecords: boolean) => {
      const response = await requestMetadataAsAdmin(
        createRoleOperation({
          label: `Access ${randomUUID().slice(0, 12)}`,
          description: 'Disposable record access role',
          canUpdateAllSettings: false,
          canReadAllObjectRecords,
          canUpdateAllObjectRecords: false,
          canSoftDeleteAllObjectRecords: false,
          canDestroyAllObjectRecords: false,
        }),
      );
      expect(response.body.errors).toBeUndefined();
      const roleId: string = response.body.data.createOneRole.id;
      expect(roleId).toBeTruthy();
      roleIds.push(roleId);
      return roleId;
    };
    const policyRole = await createRole(false);
    const mutableRole = await createRole(false);
    const controlRole = await createRole(true);

    const assign = async (workspaceMemberId: string, roleId: string) => {
      const { data, errors } = await updateWorkspaceMemberRole({
        input: { workspaceMemberId, roleId },
        gqlFields: 'id roles { id }',
        token: fixture.adminToken,
      });
      expect(errors).toBeUndefined();
      expect(data.updateWorkspaceMemberRole).toMatchObject({
        id: workspaceMemberId,
        roles: [{ id: roleId }],
      });
    };
    const join = async (roleId: string) => {
      const email = `access-${randomUUID()}@example.com`;
      const response = await makeMetadataAPIRequest(
        signUpInWorkspaceOperationFactory({
          email,
          workspaceId: fixture.workspaceId,
          workspaceInviteHash: fixture.inviteHash,
        }),
        null,
      );
      expect(response.body.errors).toBeUndefined();
      const { workspace, loginToken } = response.body.data.signUpInWorkspace;
      expect(workspace.id).toBe(fixture.workspaceId);
      const lookup = await requestAsAdmin({
        query: gql`
          query Member($email: String!) {
            workspaceMember(filter: { userEmail: { eq: $email } }) {
              id
              userEmail
            }
          }
        `,
        variables: { email },
      });
      expect(lookup.body.errors).toBeUndefined();
      expect(lookup.body.data.workspaceMember.userEmail).toBe(email);
      const memberId: string = lookup.body.data.workspaceMember.id;
      expect(memberId).toBeTruthy();
      memberIds.add(memberId);
      await assign(memberId, roleId);
      const { data, errors } = await getAuthTokensFromLoginToken({
        loginToken: loginToken.token,
        origin: workspace.workspaceUrls?.subdomainUrl,
      });
      expect(errors).toBeUndefined();
      const token =
        data.getAuthTokensFromLoginToken.tokens.accessOrWorkspaceAgnosticToken
          .token;
      expect(token).toBeTruthy();
      return { memberId, token };
    };
    const subject = await join(policyRole);
    const control = await join(controlRole);
    expect(subject.memberId).not.toBe(control.memberId);
    for (const ownerId of [subject.memberId, control.memberId]) {
      const created = await requestAsAdmin(
        createOneOperationFactory({
          objectMetadataSingularName: 'opportunity',
          gqlFields: 'id ownerId',
          data: { name: `Access ${randomUUID()}`, ownerId },
        }),
      );
      expect(created.body.errors).toBeUndefined();
      const record = created.body.data.createOpportunity;
      recordIds.push(record.id);
      expect(record.ownerId).toBe(ownerId);
    }
    const operation = {
      query: gql`
        query VisibleOpportunities($ids: [UUID!]!) {
          opportunities(filter: { id: { in: $ids } }) {
            edges {
              node {
                id
              }
            }
          }
        }
      `,
      variables: { ids: recordIds },
    };
    const both = [...recordIds].sort();
    const check = async (
      expected: string[] | ErrorCode.FORBIDDEN | ErrorCode.UNAUTHENTICATED,
    ) => {
      for (const identity of [subject, control]) {
        const allowed = identity === control ? both : expected;
        const response = await makeGraphqlAPIRequest(operation, identity.token);
        if (Array.isArray(allowed)) {
          expect(response.body.errors).toBeUndefined();
          expect(
            response.body.data.opportunities.edges
              .map(({ node }: { node: { id: string } }) => node.id)
              .sort(),
          ).toEqual(allowed);
        } else {
          expect(response.body.data?.opportunities).toBeFalsy();
          expect(response.body.errors).toEqual([
            expect.objectContaining({
              extensions: expect.objectContaining({ code: allowed }),
            }),
          ]);
        }
      }
    };
    const changePolicy = async (
      recordAccessPolicy: RecordAccessPolicy | null,
      expected: string[],
    ) => {
      const response = await requestMetadataAsAdmin(
        createUpsertObjectPermissionsOperation(
          policyRole,
          [
            {
              objectMetadataId,
              canReadObjectRecords: true,
              recordAccessPolicy,
            },
          ],
          ['objectMetadataId', 'recordAccessPolicyState'],
        ),
      );
      expect(response.body.errors).toBeUndefined();
      if (recordAccessPolicy === null) {
        activePoliciesByRole.delete(policyRole);
      } else {
        activePoliciesByRole.set(policyRole, objectMetadataId);
      }
      expect(response.body.data.upsertObjectPermissions).toContainEqual({
        objectMetadataId,
        recordAccessPolicyState:
          recordAccessPolicy === null ? 'cleared' : 'active',
      });
      await check(expected);
    };
    const ownerPolicy: RecordAccessPolicy = {
      version: 1,
      read: {
        match: 'any',
        rules: [
          {
            kind: 'member',
            path: [
              {
                fieldUniversalIdentifier:
                  STANDARD_OBJECTS.opportunity.fields.owner.universalIdentifier,
              },
            ],
          },
        ],
      },
    };
    await check(ErrorCode.FORBIDDEN);
    await changePolicy(ownerPolicy, [recordIds[0]]);
    await changePolicy(null, both);
    await changePolicy(ownerPolicy, [recordIds[0]]);
    await assign(subject.memberId, mutableRole);
    await check(ErrorCode.FORBIDDEN);
    for (const canReadAllObjectRecords of [true, false]) {
      const response = await requestMetadataAsAdmin(
        updateOneRoleQueryFactory({
          input: {
            idToUpdate: mutableRole,
            updatePayload: { canReadAllObjectRecords },
          },
          gqlFields: 'id canReadAllObjectRecords',
        }),
      );
      expect(response.body.errors).toBeUndefined();
      expect(response.body.data.updateOneRole).toMatchObject({
        id: mutableRole,
        canReadAllObjectRecords,
      });
      await check(canReadAllObjectRecords ? both : ErrorCode.FORBIDDEN);
    }
    await assign(subject.memberId, policyRole);
    await check([recordIds[0]]);
    await assign(subject.memberId, mutableRole);
    await check(ErrorCode.FORBIDDEN);
    await assign(subject.memberId, policyRole);
    await check([recordIds[0]]);
    await removeMember(subject.memberId);
    await check(ErrorCode.UNAUTHENTICATED);
    const removedMember = await requestAsAdmin({
      query: gql`
        query RemovedFixtureMember($id: UUID!) {
          workspaceMembers(filter: { id: { eq: $id } }) {
            edges {
              node {
                id
              }
            }
          }
        }
      `,
      variables: { id: subject.memberId },
    });
    expect(removedMember.body.errors).toBeUndefined();
    expect(removedMember.body.data.workspaceMembers.edges).toEqual([]);
  });
});
