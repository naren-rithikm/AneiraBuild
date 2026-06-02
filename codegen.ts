import { ApiType, shopifyApiTypes } from '@shopify/api-codegen-preset';
import type { CodegenConfig } from '@graphql-codegen/cli';

const apiVersion = process.env.SHOPIFY_STOREFRONT_API_VERSION ?? '2026-04';

const config: CodegenConfig = {
  overwrite: true,
  generates: {
    ...shopifyApiTypes({
      apiType: ApiType.Storefront,
      apiVersion,
      documents: [
        'lib/shopify/queries.ts',
        'lib/shopify/fragments.ts',
        '!node_modules/**',
      ],
      outputDir: 'lib/shopify/generated',
    }),
  },
};

export default config;
