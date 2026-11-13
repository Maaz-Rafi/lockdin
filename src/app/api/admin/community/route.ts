import { channelMessages, manageHub } from '@/lib/hub/admin';
export const GET = (request:Request) => new URL(request.url).searchParams.has('channel') ? channelMessages(request) : manageHub(request,true);
export const POST = (request:Request) => manageHub(request,true);
