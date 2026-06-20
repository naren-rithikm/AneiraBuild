'use client';

import { useState, useTransition } from 'react';
import { refreshPublicPricesAction } from '@/actions/admin';

/**
 * Admin button that force-revalidates every public page so a metal-rate change
 * made in the Shopify `metal_rates` metaobject shows up on product prices right
 * away (rather than after the 60s ISR window).
 */
export default function RefreshPricesButton() {
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState(false);

  return (
    <div style={{ marginTop: 20 }}>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setDone(false);
            await refreshPublicPricesAction();
            setDone(true);
          })
        }
        style={{
          padding: '10px 18px',
          fontSize: 14,
          fontWeight: 600,
          color: '#fff',
          background: pending ? '#888' : '#243949',
          border: 'none',
          borderRadius: 4,
          cursor: pending ? 'default' : 'pointer',
        }}
      >
        {pending ? 'Refreshing…' : 'Refresh prices now'}
      </button>
      {done && !pending && (
        <span style={{ marginLeft: 12, color: '#2e7d4f', fontSize: 14 }}>
          ✓ Prices refreshed — hard-refresh the storefront to see them.
        </span>
      )}
    </div>
  );
}
