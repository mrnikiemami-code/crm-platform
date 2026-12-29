import { WEBSITE_ROUTE_LIST } from './website-route-list';

describe('retired historical legal routes', () => {
  it('does not advertise archived upstream agreements in the route registry', () => {
    const paths = WEBSITE_ROUTE_LIST.map((route) => route.path);

    expect(paths).not.toContain('/privacy-policy');
    expect(paths).not.toContain('/terms');
    expect(paths).not.toContain('/legal/privacy');
    expect(paths).not.toContain('/legal/terms');
    expect(paths).not.toContain('/legal/dpa');
    expect(paths).toContain('/');
    expect(paths).toContain('/product');
    expect(paths).toContain('/pricing');
  });
});
