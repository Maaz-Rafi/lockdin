import { startGoogleLogin } from '@/lib/auth/oauth';
export async function POST(request: Request) { return startGoogleLogin(request, false); }
