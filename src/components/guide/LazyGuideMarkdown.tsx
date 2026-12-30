'use client';

import dynamic from 'next/dynamic';

/** What draws formulas and tables is heavy, so pages that rarely show an answer load it with the first one. */
export const LazyGuideMarkdown = dynamic(() => import('./GuideMarkdown').then((module) => module.GuideMarkdown), { ssr: false });
