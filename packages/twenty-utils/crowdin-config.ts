export const crowdinConfig = (env: NodeJS.ProcessEnv) => {
  const organization = env.CROWDIN_ORGANIZATION?.trim().toLowerCase();
  const project = env.CROWDIN_PROJECT_ID;
  if (
    !organization ||
    organization === 'twenty' ||
    organization === 'twentyhq' ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(organization) ||
    !project ||
    !/^[1-9][0-9]*$/.test(project) ||
    !Number.isSafeInteger(Number(project))
  ) {
    throw new Error('Set independent CROWDIN_ORGANIZATION and numeric CROWDIN_PROJECT_ID');
  }

  return {
    CROWDIN_BASE_URL: `https://${organization}.api.crowdin.com/api/v2`,
    CROWDIN_PROJECT_ID: Number(project),
    consoleUrl: `https://${organization}.crowdin.com`,
  };
};
