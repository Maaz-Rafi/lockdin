import { ManageSavedSources } from '@/components/study/ManageSavedSources';
import { studentContext, LearningError } from '@/lib/learning/server';
import { PageShell } from '@/components/layout/PageShell';
import { SubscriptionRequired } from '@/components/learning/SubscriptionRequired';

export default async function CompanionLayout({children}:{children:React.ReactNode}){
  const access=await studentContext().then(
    ({paid})=>({paid,error:null}),
    (error:unknown)=>({paid:false,error:error instanceof LearningError?error.message:'AI access could not be verified.'}),
  );
  if(access.paid)return children;
  if(access.error)return <PageShell><p role="alert" className="text-sm text-[#FF826C]">{access.error}</p></PageShell>;
  return <PageShell>
    <SubscriptionRequired message="AI chat and all Study Studio tools are available to active subscribers."/>
    <ManageSavedSources/>
  </PageShell>;
}
