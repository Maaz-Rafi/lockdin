'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import type { ReportContext } from './FeedbackForm';

const FeedbackDialog = dynamic(() => import('./FeedbackDialog'), { loading: () => <span role="status">Opening report form…</span> });

export function ReportIssue({ context }: { context: ReportContext }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="min-h-11 px-2 text-xs font-medium text-[var(--text-2)] underline underline-offset-4 hover:text-[var(--text)]"
      onClick={() => setOpen(true)}>Report an Issue</button>
    {open && <FeedbackDialog context={context} onClose={() => setOpen(false)} />}
  </>;
}
