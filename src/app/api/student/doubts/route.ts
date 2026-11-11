import { community } from '@/lib/learning/community';
export const GET = (request: Request) => community(request, 'doubt');
export const POST = (request: Request) => community(request, 'doubt');
