import { STANDARD_FLAT_AGENT_METADATA_BUILDERS_BY_AGENT_NAME } from 'src/engine/workspace-manager/twenty-standard-application/utils/agent-metadata/create-standard-flat-agent-metadata.util';

describe('standard help assistant', () => {
  it('introduces the local CRM and searches the built-in help centre', () => {
    const { helper } = STANDARD_FLAT_AGENT_METADATA_BUILDERS_BY_AGENT_NAME;
    // The helper builder only consumes identity and timestamp fields.
    const agent = helper({
      workspaceId: '20202020-0000-4000-8000-000000000001',
      twentyStandardApplicationId: '20202020-0000-4000-8000-000000000002',
      now: '2026-01-01T00:00:00.000Z',
    } as Parameters<typeof helper>[0]);

    expect(agent.description).toBe('CRM help assistant');
    expect(agent.prompt).toContain('You are the CRM help assistant.');
    expect(agent.prompt).toContain('search_help_center');
    expect(agent.prompt).not.toMatch(/twenty|twenity/i);
  });
});
