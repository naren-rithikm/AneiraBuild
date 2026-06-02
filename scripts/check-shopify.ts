/**
 * Smoke-test: query `shop { name }` against the configured Storefront API.
 *
 * Usage: npm run check:shopify
 */

import { fetchShop } from '@/lib/shopify/catalog';

async function main() {
  try {
    const shop = await fetchShop();
    console.log('✓ Shopify connection OK');
    console.log(`  name:     ${shop.name}`);
    console.log(`  domain:   ${shop.primaryDomain.host}`);
    console.log(`  currency: ${shop.paymentSettings.currencyCode}`);
    console.log(`  country:  ${shop.paymentSettings.countryCode}`);
  } catch (err) {
    console.error('✗ Shopify connection FAILED');
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();
