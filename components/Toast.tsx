'use client';

import { useStore } from './StoreProvider';

export default function Toast() {
  const { toastMessage } = useStore();
  const msg = toastMessage?.msg ?? null;
  const tone = toastMessage?.tone ?? 'success';
  return (
    <div
      className={
        'toast' +
        (msg ? ' show' : '') +
        (tone === 'error' ? ' toast--error' : '')
      }
      id="toast"
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      aria-atomic="true"
    >
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
        {tone === 'error' ? (
          <path
            d="M7 3v5M7 10.5v.5"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        ) : (
          <path d="m3 7 3 3 5-6" stroke="currentColor" strokeWidth="1.5" />
        )}
      </svg>
      <span id="toast-text">{msg ?? 'Added to cart'}</span>
    </div>
  );
}