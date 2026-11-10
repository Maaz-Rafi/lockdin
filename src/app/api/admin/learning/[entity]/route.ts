import { adminCollection } from '@/lib/learning/admin';
type Context = { params: Promise<{ entity: string }> };
async function handle(request: Request, context: Context) {
  return adminCollection(request, (await context.params).entity);
}
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
