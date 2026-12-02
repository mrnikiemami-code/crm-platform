// Proves the member token can create a role, which the API key cannot.
const { mint } = require('./crm129-mint-user-token.cjs');

(async () => {
  const token = await mint(process.argv[2] ?? 'pilot.b@local.test', process.argv[3] ?? 'PilotPass123!');
  const answer = await fetch('http://localhost:3002/metadata', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      query: `mutation($input: CreateRoleInput!) { createOneRole(createRoleInput: $input) { id label } }`,
      variables: {
        input: {
          label: `probe-role-${Date.now()}`,
          description: 'probe',
          canUpdateAllSettings: false,
          canAccessAllTools: false,
          canReadAllObjectRecords: true,
          canUpdateAllObjectRecords: false,
          canSoftDeleteAllObjectRecords: false,
          canDestroyAllObjectRecords: false,
          canBeAssignedToUsers: true,
          canBeAssignedToApiKeys: true,
          canBeAssignedToAgents: false,
        },
      },
    }),
  }).then((response) => response.json());
  console.log(JSON.stringify(answer).slice(0, 400));
  const id = answer.data?.createOneRole?.id;
  if (id) {
    await fetch('http://localhost:3002/metadata', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        query: `mutation($id: UUID!) { deleteOneRole(roleIdToDelete: $id) }`,
        variables: { id },
      }),
    });
    console.log('CLEANED');
  }
})().catch((error) => {
  console.error('PROBE_FAIL', String(error).slice(0, 300));
  process.exit(1);
});
