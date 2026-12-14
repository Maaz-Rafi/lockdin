import Link from 'next/link';
import { PageShell } from '@/components/layout/PageShell';
import { RescueKit } from '@/components/rescue/StudentRescue';
import { LearningError, studentContext } from '@/lib/learning/server';

export const dynamic='force-dynamic';

export default async function RescuePage(){
  try{await studentContext(true);}
  catch(error){
    if(error instanceof LearningError&&error.code==='SUBSCRIPTION_REQUIRED')
      return (
        <PageShell>
          <section className="mx-auto max-w-xl rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 space-y-4">
            <h1 className="type-page-title text-[var(--text)]">Last-Night Rescue Kit</h1>
            <p className="text-base text-[var(--text-2)]">An active subscription is required to access Rescue Kit materials.</p>
            <Link
              href="/subscription-required"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--on-accent)] hover:opacity-90"
            >
              Subscription access
            </Link>
          </section>
        </PageShell>
      );
    throw error;
  }
  return <PageShell><RescueKit/></PageShell>;
}
