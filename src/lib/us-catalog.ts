export type UsProduct = {
  slug: string;
  title: string;
  description: string;
  shopifyProductUrl: string | null;
  published: boolean;
  market: 'US';
};

const samples: UsProduct[] = [
  { slug: 'coffee-brewing-kit', title: 'Coffee brewing kit', description: 'Example product for the US preview.', shopifyProductUrl: null, published: false, market: 'US' },
  { slug: 'desk-charging-station', title: 'Desk charging station', description: 'Example product for the US preview.', shopifyProductUrl: null, published: false, market: 'US' },
  { slug: 'smart-home-starter', title: 'Smart home starter', description: 'Example product for the US preview.', shopifyProductUrl: null, published: false, market: 'US' },
];

export function safeShopifyProductUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname !== 'shop.smartbrew.tech' || url.port || url.username || url.password || !/^\/products\/[a-z0-9-]+\/?$/.test(url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function getUsProducts(): UsProduct[] {
  const configured = process.env.SMARTBREW_US_PRODUCTS_JSON;
  if (!configured) return samples;
  try {
    const data: unknown = JSON.parse(configured);
    if (!Array.isArray(data)) return samples;
    const slugs = new Set<string>();
    return data.slice(0, 5).flatMap((item): UsProduct[] => {
      if (!item || typeof item !== 'object') return [];
      const row = item as Record<string, unknown>;
      if (typeof row.slug !== 'string' || !/^[a-z0-9-]+$/.test(row.slug) || slugs.has(row.slug) || typeof row.title !== 'string' || !row.title.trim() || typeof row.description !== 'string') return [];
      slugs.add(row.slug);
      const shopifyProductUrl = safeShopifyProductUrl(row.shopifyProductUrl);
      return [{ slug: row.slug, title: row.title, description: row.description, shopifyProductUrl, published: row.published === true && Boolean(shopifyProductUrl), market: 'US' }];
    });
  } catch {
    return samples;
  }
}
