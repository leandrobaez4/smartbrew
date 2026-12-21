export const SMARTBREW_ORIGIN = 'https://www.smartbrew.tech';
export const SMARTBREW_FLOW_ORIGIN = 'https://flow.smartbrew.tech';

// Keep the SmartBrew account and existing Meta review on the original origin.
export function instagramPortalOrigin() {
  const configured = new URL(process.env.INSTAGRAM_PORTAL_ORIGIN || SMARTBREW_ORIGIN);
  const localDevelopment = process.env.NODE_ENV !== 'production' &&
    configured.hostname === 'localhost' && (configured.protocol === 'http:' || configured.protocol === 'https:');
  if (configured.origin !== SMARTBREW_ORIGIN && !localDevelopment) throw new Error('Invalid portal origin');
  if (configured.username || configured.password || configured.pathname !== '/' || configured.search || configured.hash) throw new Error('Invalid portal origin');
  return configured.origin;
}

// Enable this origin only after its OAuth redirect URI is registered with Meta.
export function instagramFlowOrigin() {
  return process.env.INSTAGRAM_FLOW_ORIGIN === SMARTBREW_FLOW_ORIGIN ? SMARTBREW_FLOW_ORIGIN : null;
}

export function instagramClientPortalOrigin() {
  return instagramFlowOrigin() ?? instagramPortalOrigin();
}

// Resolve incoming hosts to trusted origins, never construct a redirect from a request host.
export function instagramPortalOriginForHost(host: string | null) {
  const canonical = instagramPortalOrigin();
  const flow = instagramFlowOrigin();
  if (host?.toLowerCase() === new URL(canonical).host) return canonical;
  if (flow && host?.toLowerCase() === new URL(flow).host) return flow;
  return null;
}

export function requireInstagramPortalOrigin(origin: string) {
  if (origin !== instagramPortalOrigin() && origin !== instagramFlowOrigin()) throw new Error('Invalid portal origin');
  return origin;
}
