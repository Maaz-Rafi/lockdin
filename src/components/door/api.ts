export class DoorError extends Error {
  constructor(message: string, readonly code = '') { super(message); }
}

export async function knock<T = { to: string }>(input: Record<string, unknown>, url = '/api/auth/student/door'): Promise<T> {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
    .catch(() => { throw new DoorError('No internet? The door did not hear you. Try again.'); });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new DoorError(data?.error || 'Something jammed at the door. Please try again.', data?.code);
  return data as T;
}
export const problem = (error: unknown) => (error instanceof Error ? error.message : 'Something jammed at the door. Please try again.');
