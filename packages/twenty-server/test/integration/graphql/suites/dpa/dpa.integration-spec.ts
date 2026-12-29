import { randomUUID } from 'node:crypto';
import gql from 'graphql-tag';
import { SEED_APPLE_WORKSPACE_ID } from 'src/engine/workspace-manager/dev-seeder/core/constants/seeder-workspaces.constant';
import { makeGraphqlAPIRequest } from 'test/integration/graphql/utils/make-graphql-api-request.util';

describe('Read-only agreement history', () => {
  const id = randomUUID();
  const history = () =>
    makeGraphqlAPIRequest({
      query: gql`
        query History {
          dpaAgreements {
            id
            type
            templateVersion
            downloadUrl
          }
        }
      `,
    });

  beforeAll(async () => {
    await global.testDataSource.query(
      `INSERT INTO core."dpaAgreement" ("id", "type", "templateVersion", "region", "processorEntity", "acceptedAt", "workspaceId")
       VALUES ($1, 'CLICK_THROUGH', 'fixture-old', 'EU', 'Fixture', NOW(), $2)`,
      [id, SEED_APPLE_WORKSPACE_ID],
    );
  });

  afterAll(async () => {
    await global.testDataSource.query(
      'DELETE FROM core."dpaAgreement" WHERE id = $1',
      [id],
    );
  });

  it('reads the previous record but rejects preview and generation without inserting another one', async () => {
    const before = await history();
    expect(before.body.errors).toBeUndefined();
    expect(before.body.data.dpaAgreements).toContainEqual({
      id,
      type: 'CLICK_THROUGH',
      templateVersion: 'fixture-old',
      downloadUrl: null,
    });
    const preview = await makeGraphqlAPIRequest({
      query: gql`
        query Preview {
          dpaPreview {
            title
          }
        }
      `,
    });
    expect(preview.body.errors?.length).toBeGreaterThan(0);
    expect(preview.body.data?.dpaPreview).toBeFalsy();
    const result = await makeGraphqlAPIRequest({
      query: gql`
        mutation Disabled($input: GenerateSignedDpaInput!) {
          generateSignedDpa(input: $input) {
            downloadUrl
            agreement {
              id
            }
          }
        }
      `,
      variables: {
        input: {
          customerLegalEntityName: 'Fixture Ltd',
          signatoryName: 'Test Person',
          signatoryTitle: 'Director',
        },
      },
    });
    expect(result.body.errors?.length).toBeGreaterThan(0);
    expect(result.body.data?.generateSignedDpa).toBeFalsy();
    expect((await history()).body.data).toEqual(before.body.data);
  });

  it('does not expose history without authentication', async () => {
    const response = await makeGraphqlAPIRequest(
      {
        query: gql`
          query Private {
            dpaAgreements {
              id
            }
          }
        `,
      },
      'invalid',
    );
    expect(response.body.data?.dpaAgreements).toBeFalsy();
    expect(
      response.status === 401 || Boolean(response.body.errors?.length),
    ).toBe(true);
  });
});
