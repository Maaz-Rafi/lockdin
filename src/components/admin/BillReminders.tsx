'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AlertTriangle, BellRing } from 'lucide-react';
import { adminBills, BILLS_EVENT, type Alert } from './bills';

/** Sits on top of every Admin page while something needs paying. It leaves on its own once it is paid. */
export function BillReminders() {
  const [alerts, setAlerts] = useState<Alert[]>([]);

  useEffect(() => {
    const update = (event: Event) => setAlerts((event as CustomEvent<Alert[]>).detail);
    // Without the newest database file there is simply no bar; the Bills page says what to do.
    const check = () => { if (!document.hidden) void adminBills().catch(() => {}); };
    window.addEventListener(BILLS_EVENT, update);
    check();
    const timer = window.setInterval(check, 5 * 60_000);
    return () => {
      window.removeEventListener(BILLS_EVENT, update);
      window.clearInterval(timer);
    };
  }, []);

  if (!alerts.length) return null;
  const urgent = alerts[0].level === 'urgent';
  return (
    <aside role={urgent ? 'alert' : 'status'} data-testid="bill-reminders"
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-3 py-2.5 text-sm md:px-6 ${urgent ? 'border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--danger-text)]' : 'border-[var(--line)] bg-[var(--accent-soft)] text-[var(--on-accent-soft)]'}`}>
      {urgent ? <AlertTriangle size={18} aria-hidden="true" /> : <BellRing size={18} aria-hidden="true" />}
      <ul className="min-w-0 flex-1 basis-64 space-y-1">{alerts.map((alert) => <li key={alert.text} className={alert.level === 'urgent' ? 'font-semibold' : ''}>{alert.text}</li>)}</ul>
      <Link href="/admin/bills" className="font-semibold underline">Open Bills</Link>
    </aside>
  );
}
