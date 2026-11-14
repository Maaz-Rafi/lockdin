
import { failure, json, studentContext } from '@/lib/learning/server';

export async function GET() {
  try {
    const { membership } = await studentContext();
    return json({ trial: membership.trial, premium: membership.premium });
  } catch (error) { return failure(error); }
}
