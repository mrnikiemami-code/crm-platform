import { fetchCrmResource } from '~/config/fetchCrmResource';

describe('fetchCrmResource', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it.each(['//remote.example/a', 'https://twenty.com/', 'data:,a'])(
    'refuses %s before dispatch',
    async (url) => {
      await expect(fetchCrmResource(url)).rejects.toThrow('Destination blocked');
      expect(global.fetch).not.toHaveBeenCalled();
    },
  );

  it('prevents redirect following even with caller options', async () => {
    await fetchCrmResource('/client-config', { redirect: 'follow' });
    expect(global.fetch).toHaveBeenCalledWith(
      window.location.origin + '/client-config',
      { redirect: 'error', mode: 'same-origin' },
    );
  });
});
