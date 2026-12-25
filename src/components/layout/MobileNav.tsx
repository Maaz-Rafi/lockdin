'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  Archive,
  Swords,
  Menu,
  X,
  Crown,
  Compass,
  Presentation,
} from 'lucide-react';
import { DocumentLink } from './DocumentLink';
import { NAV_GROUPS } from './Sidebar';
import { useMembershipTier } from '@/components/billing/MembershipIdentity';
import { useStudent } from '@/components/auth/StudentProvider';
import { ModeSwitch } from '@/components/guide/ModeSwitch';
import { BrandMark } from './BrandMark';
import { cn } from '@/lib/utils';
import { APP_NAME } from '@/lib/constants';

export function MobileNav({
  drawerOpen,
  setDrawerOpen,
}: {
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
}) {
  const pathname = usePathname();
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    closeButtonRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, setDrawerOpen]);

  const { effectiveMode, guideEnabled } = useStudent();
  const groups = React.useMemo(() => {
    if (!guideEnabled || effectiveMode !== 'guide') return NAV_GROUPS;
    return NAV_GROUPS.map((group, idx) =>
      idx === 0
        ? {
            ...group,
            items: [{ title: 'Guide Home', href: '/guide', icon: Compass }, { title: 'AI Tutor', href: '/ai-tutor', icon: Presentation }, ...group.items],
          }
        : group,
    );
  }, [guideEnabled, effectiveMode]);

  const mainTabs = [
    guideEnabled && effectiveMode === 'guide'
      ? { title: 'Guide', href: '/guide', icon: Compass }
      : { title: 'Home', href: '/dashboard', icon: LayoutDashboard },
    { title: 'Subjects', href: '/subjects', icon: BookOpen },
    { title: 'Vault', href: '/vault', icon: Archive },
    { title: 'Arena', href: '/arena', icon: Swords },
  ];

  const lockdActive = pathname === '/premium' || pathname === '/my-subscription';
  const { tier } = useMembershipTier();
  const showLockdUpgrade = tier === 'free';

  return (
    <>
      {/* Left drawer for mobile (< 768px) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Student navigation"
          className="fixed inset-0 z-50 flex md:hidden"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 flex h-dvh w-[min(82vw,18.5rem)] flex-col border-r border-[var(--line)] bg-[var(--surface)] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-[var(--line)] px-4">
              <Link
                href="/dashboard"
                onClick={() => setDrawerOpen(false)}
                className="flex items-center gap-2.5 min-h-11"
              >
                <BrandMark size={32} />
                <span className="font-display font-extrabold text-base text-[var(--text)]">
                  {APP_NAME}
                </span>
              </Link>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
                className="grid min-h-11 min-w-11 place-items-center rounded-xl text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]"
              >
                <X size={20} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>

            {guideEnabled && (
              <div className="border-b border-[var(--line)] px-4 py-3 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--text-2)]">Study Mode</span>
                <ModeSwitch compact />
              </div>
            )}

            <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {groups.map((group) => {
                const isAmberHeading = group.label === 'Play' || group.label === 'Together';
                return (
                <div key={group.label} className="space-y-1">
                  <div
                    className={cn(
                      'px-3 pb-1 text-[11px] font-bold uppercase tracking-wider',
                      isAmberHeading ? 'text-[var(--accent)]' : 'text-[var(--text-3)]',
                    )}
                  >
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive =
                      pathname === item.href ||
                      (item.href !== '/dashboard' && pathname.startsWith(item.href));
                    return (
                      <DocumentLink
                        key={item.href}
                        href={item.href}
                        onClick={() => setDrawerOpen(false)}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-medium transition-colors',
                          isActive
                            ? 'bg-[var(--accent-soft)] font-semibold text-[var(--amber-soft-text)]'
                            : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]',
                        )}
                      >
                        <Icon
                          size={20}
                          strokeWidth={1.5}
                          aria-hidden="true"
                          className={cn(
                            'shrink-0',
                            isActive ? 'text-[var(--accent-text)]' : 'text-[var(--text-2)]',
                          )}
                        />
                        <span>{item.title}</span>
                      </DocumentLink>
                    );
                  })}
                </div>
                );
              })}
            </nav>

            {showLockdUpgrade && (
              <div className="px-3 pb-3">
                <DocumentLink
                  href="/premium"
                  onClick={() => setDrawerOpen(false)}
                  aria-current={lockdActive ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-semibold transition-colors',
                    lockdActive
                      ? 'bg-[var(--accent-soft)] font-semibold text-[var(--amber-soft-text)]'
                      : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]',
                  )}
                >
                  <Crown size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-[var(--accent)]" />
                  <span>LOCKD+</span>
                </DocumentLink>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Persistent Bottom Tab Bar (< 768px, 64px + safe-area inset) */}
      <nav
        aria-label="Bottom navigation"
        className="glass-bar md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[calc(4rem+env(safe-area-inset-bottom))] border-t border-[var(--line)] px-2 pt-1.5 flex items-center justify-around safe-area-bottom"
      >
        {mainTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive =
            pathname === tab.href ||
            (tab.href !== '/dashboard' && pathname.startsWith(tab.href));

          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center min-h-11 min-w-11 py-1 px-2.5 rounded-xl text-xs font-medium transition-colors',
                isActive ? 'text-[var(--accent-text)]' : 'text-[var(--text-2)] hover:text-[var(--text)]',
              )}
            >
              <Icon size={20} strokeWidth={1.5} className="mb-0.5" aria-hidden="true" />
              <span>{tab.title}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-expanded={drawerOpen}
          aria-label="More navigation"
          className={cn(
            'flex flex-col items-center justify-center min-h-11 min-w-11 py-1 px-2.5 rounded-xl text-xs font-medium transition-colors',
            drawerOpen ? 'text-[var(--accent-text)]' : 'text-[var(--text-2)] hover:text-[var(--text)]',
          )}
        >
          <Menu size={20} strokeWidth={1.5} className="mb-0.5" aria-hidden="true" />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}
