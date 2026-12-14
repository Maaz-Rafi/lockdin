'use client';
import { useState } from 'react';
export function StudentStatusActions() {
  const [error, setError] = useState('');
  return <div className="space-y-3">
    <button onClick={() => window.location.reload()} className="w-full bg-[var(--accent)] text-[var(--on-accent)] p-3 rounded-lg font-bold">Check access</button>
    <button onClick={async () => {
      try { const response = await fetch('/api/auth/logout', { method: 'POST' }); if (!response.ok) throw new Error(); window.location.replace('/login'); }
      catch { setError('Sign-out failed. Please retry.'); }
    }} className="w-full p-3 text-[var(--accent)]">Sign out</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}
