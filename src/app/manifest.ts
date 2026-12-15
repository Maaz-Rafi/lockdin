import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'LOCKD.IN — Your study zone',
    short_name: 'LOCKD.IN',
    description: 'Academic study workspace and Lockie Session tutor for TAPMI Bengaluru BBA students.',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#151D25',
    theme_color: '#FF9F1C',
    icons: [
      {
        src: '/lockdin-logo.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/lockdin-logo.webp',
        sizes: '512x512',
        type: 'image/webp',
      },
    ],
  };
}
