import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { headers } from 'next/headers';
import { portalDb } from './portal';
import { hashSecret } from './portal-crypto';

const limit = 10;
const sharedKey = hashSecret('flow-signup:shared');

async function signupKey() {
  // Only trust client address headers inserted by Vercel's edge. Local or
  // otherwise unverified traffic shares one bucket, even if it forges headers.
  if (process.env.VERCEL !== '1') return sharedKey;
  const incoming = await headers();
  const ip = (incoming.get('x-vercel-forwarded-for') ?? incoming.get('x-forwarded-for') ?? '').trim();
  const family = isIP(ip);
  if (!family || ip.includes('%')) return sharedKey;
  const canonical = family === 6 ? new URL(`http://[${ip}]/`).hostname.slice(1, -1) : ip;
  const value = `flow-signup:${canonical}`;
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= 32 ? createHmac('sha256', secret).update(value).digest('hex') : hashSecret(value);
}

/** Shared across stateless workers, checked before password hashing. */
export async function admitFlowSignup(): Promise<boolean> {
  const key = await signupKey();
  const rows = await portalDb.$queryRaw<Array<{ attempts: number }>>`
    INSERT INTO "FlowSignupLimit" AS limits ("key", "attempts", "windowEnd")
    VALUES (${key}, 1, (statement_timestamp() AT TIME ZONE 'UTC') + INTERVAL '15 minutes')
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN limits."windowEnd" <= (statement_timestamp() AT TIME ZONE 'UTC') THEN 1 ELSE limits."attempts" + 1 END,
      "windowEnd" = CASE WHEN limits."windowEnd" <= (statement_timestamp() AT TIME ZONE 'UTC') THEN EXCLUDED."windowEnd" ELSE limits."windowEnd" END
    WHERE limits."windowEnd" <= (statement_timestamp() AT TIME ZONE 'UTC') OR limits."attempts" < ${limit}
    RETURNING "attempts"
  `;
  return rows.length === 1;
}
