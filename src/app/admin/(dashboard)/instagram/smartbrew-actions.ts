'use server';

import { redirect } from 'next/navigation';
import { requireAdmin } from '@/lib/portal';
import { beginSmartBrewInstagramAuthorization } from '@/lib/smartbrew-instagram-oauth';

export async function connectSmartBrewInstagram() {
  await requireAdmin('/admin/instagram');
  let url: string;
  try { url = await beginSmartBrewInstagramAuthorization(); }
  catch { redirect('/admin/instagram?smartbrew=configuration'); }
  redirect(url);
}
