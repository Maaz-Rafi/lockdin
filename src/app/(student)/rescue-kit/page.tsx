import Link from 'next/link';
import { PageShell } from '@/components/layout/PageShell';
import { RescueKit } from '@/components/rescue/StudentRescue';
import { LearningError, studentContext } from '@/lib/learning/server';

export const dynamic='force-dynamic';

export default async function RescuePage(){
  try{await studentContext(true);}
  catch(error){
    if(error instanceof LearningError&&error.code==='SUBSCRIPTION_REQUIRED')
      return <PageShell><h1 className="text-xl font-bold">Last-Night Rescue Kit</h1><p className="my-3">An active subscription is required.</p><Link href="/subscription-required">Subscription access</Link></PageShell>;
    throw error;
  }
  return <PageShell><RescueKit/></PageShell>;
}
