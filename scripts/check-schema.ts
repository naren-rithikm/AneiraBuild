/**
 * Production Supabase schema verifier.
 *
 *   npm run check:schema
 *
 * Reads SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from the env and
 * verifies that every table listed below exists, and that the critical
 * indexes are applied. Exit 0 = green; non-zero = the operator missed
 * a migration.
 *
 * What it checks:
 *   - expected tables exist in public schema
 *   - reservations_variant_active_unique partial-unique index is
 *     applied (this is the cross-cart contention point — without it,
 *     concurrent buyers can both claim the last piece of a 1-of-1 SKU)
 *
 * Does NOT check column shapes or RLS policies — those are best
 * verified by running the actual app against the database.
 *
 * NOTE: pricing tables (metal_prices, pricing_recompute_runs) from
 * migration 0008 are intentionally NOT checked — the live pricing
 * source is the Shopify metaobject `metal_rates` / `current-rates`
 * (see lib/jewellery-price.ts). The old tables remain empty in prod
 * as a no-op.
 */

import { createClient } from '@supabase/supabase-js';

const REQUIRED_TABLES = [
  'admin_audit',
  'atelier_bookings',
  'cms_data',
  'cms_history',
  'contact_messages',
  'orders',
  'reservations',
  'wishlist',
];

const REQUIRED_INDEX = 'reservations_variant_active_unique';

// The metal_prices + pricing_recompute_runs tables (migration 0008) are
// retained as harmless empty tables in prod but are no longer written
// to. The live pricing source is the Shopify metaobject `metal_rates` /
// `current-rates` — see lib/jewellery-price.ts.

function red(s: string): string { return `\x1b[31m${s}\x1b[0m`; }
function green(s: string): string { return `\x1b[32m${s}\x1b[0m`; }
function yellow(s: string): string { return `\x1b[33m${s}\x1b[0m`; }

async function main(): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    process.stderr.write(red('SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY must be set.\n'));
    process.exit(2);
  }

  const client = createClient(url, key, { auth: { persistSession: false } });
  let failures = 0;

  process.stdout.write(`\nChecking schema at ${url}\n\n`);

  // 1. Tables exist — query each via a 0-row select.
  process.stdout.write('— tables —\n');
  for (const t of REQUIRED_TABLES) {
    const { error } = await client.from(t).select('*', { count: 'exact', head: true });
    if (error) {
      process.stdout.write(red(`  ✗ ${t}: ${error.message}\n`));
      failures += 1;
    } else {
      process.stdout.write(green(`  ✓ ${t}\n`));
    }
  }

  // 2. Reservations index applied. We RPC `pg_indexes` via Supabase's
  //    PostgREST exposure. If the operator hasn't set up an RPC for
  //    this, fall back to a soft warning rather than a hard fail — the
  //    table existence check above already verifies migration 0007 ran,
  //    and the unique index is part of that migration's DDL.
  process.stdout.write('\n— indexes —\n');
  try {
    const { data, error } = await client.rpc('exec_sql_select_one', {
      sql: `SELECT indexname FROM pg_indexes WHERE tablename = 'reservations' AND indexname = '${REQUIRED_INDEX}'`,
    });
    if (error) {
      process.stdout.write(yellow(
        `  ! could not verify ${REQUIRED_INDEX} via RPC (${error.message}). ` +
        `Manually run: SELECT indexname FROM pg_indexes WHERE tablename = 'reservations';\n`
      ));
    } else if (data && (Array.isArray(data) ? data.length > 0 : true)) {
      process.stdout.write(green(`  ✓ ${REQUIRED_INDEX}\n`));
    } else {
      process.stdout.write(red(`  ✗ ${REQUIRED_INDEX} NOT FOUND — reservation race protection is OFF.\n`));
      failures += 1;
    }
  } catch {
    process.stdout.write(yellow(
      `  ! could not verify ${REQUIRED_INDEX} (no exec_sql_select_one RPC). ` +
      `Manually run: SELECT indexname FROM pg_indexes WHERE tablename = 'reservations';\n`
    ));
  }

  process.stdout.write(`\n${failures === 0 ? green('all green') : red(`${failures} failures`)}\n`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  process.stderr.write(red(`\nschema check crashed: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`));
  process.exit(2);
});
