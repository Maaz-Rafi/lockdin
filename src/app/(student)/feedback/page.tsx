import { Suspense } from 'react';
import { Shimmer } from '@/components/ui/Shimmer';
import { PageShell } from '@/components/layout/PageShell';
import MyReports from '@/components/experience/MyReports';

export default function FeedbackPage() {
  return <PageShell><Suspense fallback={<Shimmer label="Loading feedback…" />}><MyReports /></Suspense></PageShell>;
}
