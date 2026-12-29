import { ApplicationRegistrationClaimService } from 'src/engine/core-modules/application/application-registration/application-registration-claim.service';
import { ApplicationRegistrationExceptionCode } from 'src/engine/core-modules/application/application-registration/application-registration.exception';
import { ApplicationRegistrationSourceType } from 'src/engine/core-modules/application/application-registration/enums/application-registration-source-type.enum';
import { hashClaimStateNonce } from 'src/engine/core-modules/application/application-registration/utils/hash-claim-state-nonce.util';
import { type ApplicationRegistrationGithubClaimStateJwtPayload } from 'src/engine/core-modules/auth/types/application-registration-github-claim-state-jwt-payload.type';
import { JwtTokenTypeEnum } from 'src/engine/core-modules/auth/types/jwt-token-type.enum';

describe('ApplicationRegistrationClaimService outbound transport', () => {
  const registry = 'https://registry.example.invalid/npm';
  const packageName = '@publisher-org/demo';
  const version = '1.0.0';
  const nonce = 'synthetic-browser-nonce';
  const githubCode = 'synthetic-github-code';
  const githubToken = 'synthetic-github-token';
  const registrationId = 'registration-id';
  const workspaceId = 'workspace-id';
  const publisher = 'publisher-org';
  const latestUrl = registry + '/%40publisher-org%2Fdemo/latest';
  const attestationUrl =
    registry + '/-/npm/v1/attestations/@publisher-org%2Fdemo@1.0.0';
  const githubUserUrl = 'https://api.github.com/user';
  const githubMembershipUrl =
    'https://api.github.com/user/memberships/orgs/' + publisher;
  const githubTokenUrl = 'https://github.com/login/oauth/access_token';
  const statePayload: ApplicationRegistrationGithubClaimStateJwtPayload = {
    sub: registrationId,
    type: JwtTokenTypeEnum.APPLICATION_REGISTRATION_GITHUB_CLAIM_STATE,
    applicationRegistrationId: registrationId,
    workspaceId,
    userId: null,
    nonceHash: hashClaimStateNonce({ nonce }),
  };

  const attestation = {
    attestations: [
      {
        predicateType: 'https://slsa.dev/provenance/v1',
        bundle: {
          dsseEnvelope: {
            payload: Buffer.from(JSON.stringify({
              predicate: {
                buildDefinition: {
                  externalParameters: {
                    workflow: {
                      repository: 'https://github.com/' + publisher + '/demo',
                    },
                  },
                },
              },
            })).toString('base64'),
          },
        },
      },
    ],
  };

  const fixture = ({
    registryUrl = registry,
    latestAvailableVersion = null,
    login = publisher,
    membership = { state: 'active', role: 'admin' },
  }: {
    registryUrl?: string;
    latestAvailableVersion?: string | null;
    login?: string;
    membership?: { state: string; role: string };
  } = {}) => {
    const values = {
      APP_REGISTRY_URL: registryUrl,
      APP_CLAIM_GITHUB_CLIENT_ID: 'synthetic-client-id',
      APP_CLAIM_GITHUB_CLIENT_SECRET: 'synthetic-client-secret',
    };
    const registration = {
      id: registrationId,
      ownerWorkspaceId: null,
      sourceType: ApplicationRegistrationSourceType.NPM,
      sourcePackage: packageName,
      latestAvailableVersion,
    };
    const get = jest.fn(async (url: string) => {
      switch (url) {
        case latestUrl:
          return { data: { version } };
        case attestationUrl:
          return { data: attestation };
        case githubUserUrl:
          return { data: { login } };
        case githubMembershipUrl:
          return { data: membership };
        default:
          throw new Error('Unexpected fixture GET');
      }
    });
    const post = jest.fn(async (url: string) => {
      if (url !== githubTokenUrl) {
        throw new Error('Unexpected fixture POST');
      }

      return { data: { access_token: githubToken } };
    });
    const getHttpClient = jest.fn((_options: unknown) => ({ get, post }));
    const findOneByIdGlobal = jest.fn().mockResolvedValue(registration);
    const claimOwnership = jest.fn().mockResolvedValue(registration);
    const service = new ApplicationRegistrationClaimService(
      ...([
        {},
        { findOneByIdGlobal, claimOwnership },
        {},
        { get: (key: keyof typeof values) => values[key] },
        {},
        { getHttpClient },
      ] as unknown as ConstructorParameters<typeof ApplicationRegistrationClaimService>),
    );

    return {
      get,
      post,
      getHttpClient,
      findOneByIdGlobal,
      claimOwnership,
      complete: (stateNonce = nonce) =>
        service.completeGithubClaim({
          statePayload,
          code: githubCode,
          stateNonce,
        }),
    };
  };

  it('uses the shared CRM client for latest, attestations, OAuth and direct ownership', async () => {
    const { get, post, getHttpClient, claimOwnership, complete } = fixture({
      login: publisher.toUpperCase(),
    });

    await complete();

    expect(get).toHaveBeenNthCalledWith(1, latestUrl);
    expect(get).toHaveBeenNthCalledWith(2, attestationUrl);
    expect(post).toHaveBeenCalledWith(
      githubTokenUrl,
      {
        client_id: 'synthetic-client-id',
        client_secret: 'synthetic-client-secret',
        code: githubCode,
      },
      { headers: { Accept: 'application/json' } },
    );
    expect(get).toHaveBeenNthCalledWith(3, githubUserUrl, {
      headers: {
        Authorization: 'Bearer ' + githubToken,
        Accept: 'application/vnd.github+json',
      },
    });
    expect(get).toHaveBeenCalledTimes(3);
    expect(getHttpClient).toHaveBeenCalledTimes(4);
    for (const [options] of getHttpClient.mock.calls) {
      expect(options).toEqual({
        headers: { 'User-Agent': 'CRM-Marketplace' },
        maxRedirects: 0,
        timeout: 10_000,
      });
    }
    expect(claimOwnership).toHaveBeenCalledWith({
      applicationRegistrationId: registrationId,
      claimingWorkspaceId: workspaceId,
    });
  });

  it('still allows an active organization administrator', async () => {
    const { get, claimOwnership, complete } = fixture({ login: 'maintainer' });

    await complete();

    expect(get).toHaveBeenLastCalledWith(githubMembershipUrl, {
      headers: {
        Authorization: 'Bearer ' + githubToken,
        Accept: 'application/vnd.github+json',
      },
    });
    expect(claimOwnership).toHaveBeenCalledTimes(1);
  });

  it.each([
    { state: 'active', role: 'member' },
    { state: 'pending', role: 'admin' },
  ])('still rejects non-owner membership %j', async (membership) => {
    const { claimOwnership, complete } = fixture({
      login: 'maintainer',
      membership,
    });

    await expect(complete()).rejects.toMatchObject({
      code: ApplicationRegistrationExceptionCode.GITHUB_ORG_OWNERSHIP_REQUIRED,
    });
    expect(claimOwnership).not.toHaveBeenCalled();
  });

  it('rejects a mismatched browser nonce before lookup or transport', async () => {
    const { findOneByIdGlobal, getHttpClient, claimOwnership, complete } =
      fixture();

    await expect(complete('another-browser')).rejects.toMatchObject({
      code: ApplicationRegistrationExceptionCode.CLAIM_STATE_MISMATCH,
    });
    expect(findOneByIdGlobal).not.toHaveBeenCalled();
    expect(getHttpClient).not.toHaveBeenCalled();
    expect(claimOwnership).not.toHaveBeenCalled();
  });

  it.each([
    'https://api.twenty.com/npm',
    'https://user:synthetic-secret@registry.example.invalid/npm',
    'https://registry.example.invalid/npm?secret=synthetic-secret',
  ])('rejects invalid registry configuration before dispatch', async (registryUrl) => {
    const { get, post, claimOwnership, complete } = fixture({ registryUrl });

    await expect(complete()).rejects.toMatchObject({
      code: ApplicationRegistrationExceptionCode.PROVENANCE_CHECK_UNAVAILABLE,
    });
    expect(get).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(claimOwnership).not.toHaveBeenCalled();
  });

  it('preserves the provenance-not-found error on a registry 404', async () => {
    const { get, post, claimOwnership, complete } = fixture({
      latestAvailableVersion: version,
    });
    get.mockRejectedValueOnce(
      Object.assign(new Error('fixture 404'), {
        isAxiosError: true,
        response: { status: 404 },
      }),
    );

    await expect(complete()).rejects.toMatchObject({
      code: ApplicationRegistrationExceptionCode.PROVENANCE_NOT_FOUND,
    });
    expect(post).not.toHaveBeenCalled();
    expect(claimOwnership).not.toHaveBeenCalled();
  });

  it('does not proceed to GitHub identity lookup when OAuth transport fails', async () => {
    const { get, post, claimOwnership, complete } = fixture({
      latestAvailableVersion: version,
    });
    post.mockRejectedValueOnce(new Error('fixture redirect refused'));

    await expect(complete()).rejects.toMatchObject({
      code: ApplicationRegistrationExceptionCode.GITHUB_AUTH_FAILED,
    });
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(attestationUrl);
    expect(claimOwnership).not.toHaveBeenCalled();
  });
});
