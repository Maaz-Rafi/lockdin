'use client';

import { useState } from 'react';

export type Allowance = {
  expiresAt: string;
  override: { spend_inr: number | null } | null;
};

export function StudentAllowance({
  allowance,
  busy,
  onSave,
}: {
  allowance: Allowance;
  busy: boolean;
  onSave: (value: object | null) => void;
}) {
  const [limit, setLimit] = useState(String(allowance.override?.spend_inr ?? ''));
  const expiry = new Date(allowance.expiresAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  return (
    <form
      className="space-y-3 border-t border-[var(--line)] pt-3"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(
          limit === ''
            ? null
            : { ordinary: null, grades: null, spendInr: Number(limit), bonusCredits: 0, bonusTokens: 0 },
        );
      }}
    >
      <h2 className="font-semibold">AI limit for this student</h2>
      <p className="text-sm text-[var(--text-2)]">
        Leave it empty to use the limit everyone has. A different amount lasts until {expiry} IST, when this
        student&apos;s month resets.
      </p>
      <label className="grid max-w-xs gap-1 text-sm">
        Limit this month (₹)
        <input
          className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] p-2"
          type="number"
          min={0}
          max={1000}
          step="0.01"
          value={limit}
          onChange={(event) => setLimit(event.target.value)}
        />
      </label>
      <button
        className="rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)]"
        disabled={busy}
      >
        Save limit
      </button>
    </form>
  );
}
