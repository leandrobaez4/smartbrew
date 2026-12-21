import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { instagramClientPortalOrigin, instagramPortalOriginForHost, requireInstagramPortalOrigin, SMARTBREW_FLOW_ORIGIN, SMARTBREW_ORIGIN } from './instagram-portal-origin';

beforeEach(() => {
  vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', SMARTBREW_ORIGIN);
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', '');
});
afterEach(() => vi.unstubAllEnvs());

it('preserves the original portal and rejects unrecognized hosts by default', () => {
  expect(instagramClientPortalOrigin()).toBe(SMARTBREW_ORIGIN);
  expect(instagramPortalOriginForHost('www.smartbrew.tech')).toBe(SMARTBREW_ORIGIN);
  expect(instagramPortalOriginForHost('flow.smartbrew.tech')).toBeNull();
  expect(instagramPortalOriginForHost('www.smartbrew.tech.evil.example')).toBeNull();
  expect(instagramPortalOriginForHost('www.smartbrew.tech,evil.example')).toBeNull();
  expect(instagramPortalOriginForHost(null)).toBeNull();
});

it('enables Flow as a second trusted host and the new customer invitation destination', () => {
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', SMARTBREW_FLOW_ORIGIN);
  expect(instagramClientPortalOrigin()).toBe(SMARTBREW_FLOW_ORIGIN);
  expect(instagramPortalOriginForHost('flow.smartbrew.tech')).toBe(SMARTBREW_FLOW_ORIGIN);
  expect(instagramPortalOriginForHost('www.smartbrew.tech')).toBe(SMARTBREW_ORIGIN);
  expect(() => requireInstagramPortalOrigin('https://flow.smartbrew.tech/path')).toThrow('Invalid portal origin');
  expect(() => requireInstagramPortalOrigin('https://flow.smartbrew.tech.evil.example')).toThrow('Invalid portal origin');
});

it('does not activate a configured untrusted Flow URL', () => {
  vi.stubEnv('INSTAGRAM_FLOW_ORIGIN', 'https://flow.smartbrew.tech.evil.example');
  expect(instagramClientPortalOrigin()).toBe(SMARTBREW_ORIGIN);
  expect(instagramPortalOriginForHost('flow.smartbrew.tech.evil.example')).toBeNull();
});

it('does not use an untrusted configured canonical origin', () => {
  vi.stubEnv('INSTAGRAM_PORTAL_ORIGIN', 'https://evil.example');
  expect(() => instagramPortalOriginForHost('evil.example')).toThrow('Invalid portal origin');
});
