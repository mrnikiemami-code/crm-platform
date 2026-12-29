import { type SecureHttpClientService } from 'src/engine/core-modules/secure-http-client/secure-http-client.service';
import { CalDavClientService } from 'src/modules/calendar/calendar-event-import-manager/drivers/caldav/services/caldav-client.service';

describe('CalDAV connection policy', () => {
  for (const serverUrl of [
    'https://twenty.com/calendar/',
    'https://CAL.TWENTY.DEV.:8443/',
    'https://example.org@twenty-help-search.com/',
  ]) {
    it(`rejects ${serverUrl} before preparing login`, async () => {
      let initialized = false;
      const service = new CalDavClientService({
        createSsrfSafeFetch: () => {
          initialized = true;
          throw new Error('Unexpected transport initialization');
        },
      } as unknown as SecureHttpClientService);

      await expect(
        service.getClient({ serverUrl, username: 'test', password: 'test' }),
      ).rejects.toThrow('Destination blocked by outbound policy');
      expect(initialized).toBe(false);
    });
  }
});
