import { LearningBrowser } from '@/components/learning/LearningBrowser';
export default async function SubjectPage({params}:{params:Promise<{slug:string}>}){return <LearningBrowser mode="subject" slug={(await params).slug}/>;}
