'use client';
import { useState } from 'react';

export function AdminLogout() {
  const [error, setError] = useState(false);
  return <div>
    <button className="ml-3 text-[var(--accent-text)] hover:underline" onClick={async () => {
      try {
        const response = await fetch('/api/auth/admin/logout', { method: 'POST' });
        if (!response.ok) throw new Error();
        window.location.replace('/admin-login');
      } catch { setError(true); }
    }}>Sign out</button>
    {error && <span role="alert">Sign-out failed. Please retry.</span>}
  </div>;
}
