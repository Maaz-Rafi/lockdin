import { LearningBrowser } from '@/components/learning/LearningBrowser';
export default async function VaultPage({searchParams}:{searchParams:Promise<{subject?:string;resource?:string;item?:string}>}){const query=await searchParams;return <LearningBrowser key={query.resource ?? query.item ?? 'vault'} mode="vault" slug={query.subject} initialResource={query.resource} initialItem={query.item}/>;}
