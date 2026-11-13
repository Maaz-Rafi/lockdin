import { manageHub } from '@/lib/hub/admin';
export const GET = (request:Request) => manageHub(request,false);
export const POST = (request:Request) => manageHub(request,false);
