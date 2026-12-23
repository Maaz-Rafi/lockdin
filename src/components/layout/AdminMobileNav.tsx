'use client';
import { usePathname, useRouter } from 'next/navigation';
import { ADMIN_GROUPS } from './AdminSidebar';

export function AdminMobileNav() {
  const router = useRouter();
  const path = usePathname();
  return (
    <nav className="md:hidden border-b border-[var(--line)] bg-[var(--surface)] px-3 py-3">
      <label className="flex items-center gap-3 text-xs font-medium text-[var(--accent-text)]">
        Admin navigation
        <select
          aria-label="Admin navigation"
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)]"
          value={path}
          onChange={(e) => router.push(e.target.value)}
        >
          {ADMIN_GROUPS.map((group) => (
            <optgroup key={group.label} label={group.label}>
              {group.items.map((item) => (
                <option key={item.href} value={item.href}>
                  {item.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
    </nav>
  );
}
