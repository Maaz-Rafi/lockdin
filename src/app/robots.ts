import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/privacy'],
        disallow: [
          '/api/',
          '/auth/',
          '/admin',
          '/admin-login',
          '/access-pending',
          '/verify/',
          '/dashboard',
          '/subjects',
          '/vault',
          '/study-companion',
          '/rescue-kit',
          '/toppers',
          '/community',
          '/doubts',
          '/quiz',
          '/arena',
          '/leaderboard',
          '/profile',
          '/settings',
          '/notifications',
          '/feedback',
          '/offline-packs',
          '/premium',
          '/my-subscription',
          '/subscription-required',
          '/prompts',
          '/founder',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
