import { afterEach, expect, test } from 'vitest';
import { getUsProducts, safeShopifyProductUrl } from './us-catalog';

afterEach(() => { delete process.env.SMARTBREW_US_PRODUCTS_JSON; });

test('only exact Shopify product pages are buy links', () => {
  expect(safeShopifyProductUrl('https://shop.smartbrew.tech/products/coffee-kit')).toBe('https://shop.smartbrew.tech/products/coffee-kit');
  for (const url of ['javascript:alert(1)', 'https://shop.smartbrew.tech.evil.test/products/a', 'https://shop.smartbrew.tech/collections/a', 'https://user:pass@shop.smartbrew.tech/products/a']) {
    expect(safeShopifyProductUrl(url)).toBeNull();
  }
});

test('US products stay in preview without a valid store link', () => {
  process.env.SMARTBREW_US_PRODUCTS_JSON = JSON.stringify([
    { slug: 'coffee-kit', title: 'Coffee kit', description: 'Demo', published: true, shopifyProductUrl: 'https://evil.test/products/a' },
  ]);
  expect(getUsProducts()).toEqual([{ slug: 'coffee-kit', title: 'Coffee kit', description: 'Demo', published: false, shopifyProductUrl: null, market: 'US' }]);
});
