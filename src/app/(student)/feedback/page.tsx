import { Suspense } from 'react';
import { PageShell } from '@/components/layout/PageShell';
import MyReports from '@/components/experience/MyReports';

export default function FeedbackPage() {
  return <PageShell><Suspense fallback={<p role="status">Loading feedback…</p>}><MyReports /></Suspense></PageShell>;
}
