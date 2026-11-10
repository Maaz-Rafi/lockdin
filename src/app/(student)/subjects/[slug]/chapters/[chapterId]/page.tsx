import { LearningBrowser } from '@/components/learning/LearningBrowser';
export default async function ChapterPage({params}:{params:Promise<{slug:string;chapterId:string}>}){const{slug,chapterId}=await params;return <LearningBrowser mode="chapter" slug={slug} chapterId={chapterId}/>;}
