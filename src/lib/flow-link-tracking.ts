import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { portalDb } from './portal';
import { instagramClientPortalOrigin } from './instagram-portal-origin';
import { validInstagramButtonUrl, type InstagramUrlButton } from './instagram-message-buttons';

type TrackableButton = InstagramUrlButton & { trackClicks?: boolean };

export function validTrackedDestination(value: string) {
  if (!validInstagramButtonUrl(value)) return false;
  const target = new URL(value);
  const host = target.hostname.toLowerCase();
  if (isIP(host.replace(/^\[|\]$/g, '')) || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || !host.includes('.')) return false;
  // The short-link route must never act as its own destination.
  return !(['flow.smartbrew.tech', 'www.smartbrew.tech', 'smartbrew.tech'].includes(host) && /^\/r(?:\/|$)/.test(target.pathname));
}

export function clickDay(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export async function trackFlowButtons(connectionId: string, automationId: string, authorizationAt: Date, buttons: readonly TrackableButton[]): Promise<InstagramUrlButton[]> {
  if (!buttons.some(button => button.trackClicks)) return buttons.map(({ title, url }) => ({ title, url }));
  try {
    const origin = instagramClientPortalOrigin();
    if (!origin.startsWith('https://')) throw Error('Invalid tracking origin');
    const automation = await portalDb.flowAutomation.findFirst({ where: { id: automationId, connectionId, connection: { authorizedAt: authorizationAt, member: { disabled: false } } }, select: { id: true } });
    if (!automation) throw Error('Automation unavailable');
    return await Promise.all(buttons.map(async ({ title, url, trackClicks }) => {
      if (!trackClicks || !validTrackedDestination(url)) return { title, url };
      const destination = new URL(url).toString();
      const destinationHash = createHash('sha256').update(destination).digest('hex');
      const where = { automationId_authorizationAt_destinationHash: { automationId, authorizationAt, destinationHash } };
      const link = await portalDb.flowTrackedLink.upsert({ where, update: {}, create: { id: randomBytes(24).toString('hex'), automationId, authorizationAt, destination, destinationHash }, select: { id: true, destination: true } });
      return { title, url: link.destination === destination ? `${origin}/r/${link.id}` : url };
    }));
  } catch {
    // Sending the actual configured destination is preferable to dropping a
    // reply because link tracking is temporarily unavailable.
    return buttons.map(({ title, url }) => ({ title, url }));
  }
}

/** Resolve only a stored destination and count aggregate requests (including automated previews). */
export async function resolveTrackedLink(id: string, now = new Date()) {
  if (!/^[a-f0-9]{48}$/.test(id)) return null;
  const link = await portalDb.flowTrackedLink.findUnique({ where: { id }, select: { destination: true, authorizationAt: true, automation: { select: { connection: { select: { authorizedAt: true, member: { select: { disabled: true, reviewExpiresAt: true, reviewTokenHash: true } } } } } } } });
  if (!link || !validTrackedDestination(link.destination)) return null;
  const { connection } = link.automation;
  if (link.authorizationAt.getTime() !== connection.authorizedAt.getTime() || connection.member.disabled || (connection.member.reviewExpiresAt && (!connection.member.reviewTokenHash || connection.member.reviewExpiresAt <= now))) return null;
  const day = clickDay(now);
  try {
    await portalDb.flowLinkClickDay.upsert({ where: { linkId_day: { linkId: id, day } }, update: { count: { increment: 1 } }, create: { linkId: id, day, count: 1 } });
  } catch {
    // A click must still reach its stored destination when only the counter fails.
  }
  return link.destination;
}
