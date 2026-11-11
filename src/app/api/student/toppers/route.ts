import { community } from '@/lib/learning/community';
export const GET = (request: Request) => community(request, 'topper');
export const POST = (request: Request) => community(request, 'topper');
