import { LearningBrowser } from '@/components/learning/LearningBrowser';
export default async function VaultPage({searchParams}:{searchParams:Promise<{subject?:string;resource?:string}>}){const query=await searchParams;return <LearningBrowser mode="vault" slug={query.subject} initialResource={query.resource}/>;}
