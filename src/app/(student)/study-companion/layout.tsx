import { studentContext, LearningError } from '@/lib/learning/server';
import { PageShell } from '@/components/layout/PageShell';
import { SubscriptionRequired } from '@/components/learning/SubscriptionRequired';
export default async function CompanionLayout({children}:{children:React.ReactNode}){
 try{const access=await studentContext();if(access.paid)return children;return <PageShell><SubscriptionRequired message="AI chat and all Study Studio tools are available to active subscribers."/></PageShell>;}catch(error){return <PageShell><p role="alert" className="text-sm text-[#FF826C]">{error instanceof LearningError?error.message:'AI access could not be verified.'}</p></PageShell>;}
}
