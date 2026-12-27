'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { Flag } from 'lucide-react';
import type { ReportContext } from './FeedbackForm';

const FeedbackDialog = dynamic(() => import('./FeedbackDialog'), { loading: () => <span role="status">Opening report form…</span> });

export function ReportIssue({ context, icon = false }: { context: ReportContext; /** Just a flag, for tight toolbars. */ icon?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    {icon ? <button type="button" aria-label="Report an Issue" title="Report an Issue" onClick={() => setOpen(true)}
      className="grid min-h-11 min-w-11 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"><Flag size={18} aria-hidden /></button>
    : <button type="button" className="min-h-11 px-2 text-xs font-medium text-[var(--text-2)] underline underline-offset-4 hover:text-[var(--text)]"
      onClick={() => setOpen(true)}>Report an Issue</button>}
    {open && <FeedbackDialog context={context} onClose={() => setOpen(false)} />}
  </>;
}
