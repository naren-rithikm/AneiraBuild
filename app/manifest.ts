import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Aneira by Lalitha Thanga Maaligai',
    short_name: 'Aneira',
    description: 'A Chennai atelier of fine jewellery since 1986.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAF7F2',
    theme_color: '#334F65',
    orientation: 'portrait',
    categories: ['shopping', 'lifestyle'],
    lang: 'en-IN',
    icons: [
      { src: '/icon', sizes: '32x32', type: 'image/png' },
      { src: '/icon', sizes: '192x192', type: 'image/png' },
      { src: '/icon', sizes: '512x512', type: 'image/png' },
      { src: '/apple-icon', sizes: '180x180', type: 'image/png' },
    ],
  };
}
