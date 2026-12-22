import { describe, expect, it } from 'vitest';
import { getRedirectUrl, getRewrittenUrl, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import nextConfig from './next.config';

describe('SmartBrew Flow domain routing', () => {
  async function request(url: string) {
    return unstable_getResponseFromNextConfig({
      url,
      nextConfig,
      headers: { host: new URL(url).host },
    });
  }

  it('serves the institutional homepage at the Flow domain root', async () => {
    const response = await request('https://flow.smartbrew.tech/');
    expect(getRewrittenUrl(response)).toBe('https://flow.smartbrew.tech/flow');
    expect(getRedirectUrl(response)).toBeNull();
  });

  it.each(['https://www.smartbrew.tech/', 'https://flow.smartbrew.tech.example.org/', 'https://flow.smartbrew.tech/portal/login', 'https://flow.smartbrew.tech/api/instagram/callback'])('preserves %s', async url => {
    const response = await request(url);
    expect(getRewrittenUrl(response)).toBeNull();
    expect(getRedirectUrl(response)).toBeNull();
  });

  it('keeps administration on the canonical SmartBrew domain', async () => {
    const response = await request('https://flow.smartbrew.tech/admin/instagram');
    expect(getRedirectUrl(response)).toBe('https://www.smartbrew.tech/admin/instagram');
  });
});
