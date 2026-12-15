'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  Swords,
  Zap,
  User,
  LogOut,
  Settings,
  ShieldCheck,
  ChevronDown,
  Crown,
  CreditCard,
  Flag,
  FileText,
  Menu,
} from 'lucide-react';
import { studentDisplayName } from '@/lib/auth/display-name';
import { NotificationBell } from '@/components/updates/Inbox';
import { LivePresencePill } from '@/components/updates/StudentPresence';
import { GlobalSearch } from './GlobalSearch';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from '@/components/theme/ThemeProvider';
import { ModeSwitch } from '@/components/guide/ModeSwitch';
import { useMembershipTier } from '@/components/billing/MembershipIdentity';
import { useStudent } from '@/components/auth/StudentProvider';

interface NavbarProps {
  onMobileMenuOpen?: () => void;
}

export function Navbar({ onMobileMenuOpen }: NavbarProps) {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const { profile, xp, effectiveMode, guideEnabled } = useStudent();
  const { tier } = useMembershipTier();
  const pathname = usePathname();
  const account = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isDropdownOpen) return;
    const outside = (event: PointerEvent) => {
      if (!account.current?.contains(event.target as Node)) setIsDropdownOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsDropdownOpen(false);
        accountButton.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [isDropdownOpen]);

  const [logoutError, setLogoutError] = useState(false);

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error();
      window.location.replace('/login');
    } catch {
      setLogoutError(true);
    }
  };

  return (
    <header className="glass-bar sticky top-0 z-30 h-16 border-b border-[var(--line)] px-2 sm:px-4 md:px-6 lg:px-8 flex items-center justify-between gap-1.5 sm:gap-2">
      {logoutError && (
        <p role="alert" className="sr-only sm:not-sr-only text-xs text-[var(--danger-text)]">
          Sign-out failed. Please retry.
        </p>
      )}

      {/* Mobile menu toggle & brand */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 md:hidden">
        <button
          type="button"
          onClick={onMobileMenuOpen}
          aria-label="Open navigation menu"
          className="grid min-h-11 min-w-10 place-items-center rounded-xl border border-[var(--line)] bg-[var(--surface-2)] text-[var(--text)] transition-colors hover:border-[var(--line-strong)]"
        >
          <Menu size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <Link
          href={effectiveMode === 'guide' ? '/guide' : '/dashboard'}
          aria-label="LOCKD.IN home"
          className={guideEnabled ? 'hidden sm:flex items-center gap-2 min-h-11' : 'flex items-center gap-2 min-h-11'}
        >
          <BrandMark size={32} />
          <span className="hidden sm:inline font-display font-extrabold text-sm tracking-tight text-[var(--text)]">
            LOCKD.IN
          </span>
        </Link>
      </div>

      <GlobalSearch />

      {/* Right controls */}
      <div className="flex items-center gap-1 sm:gap-2 lg:gap-2.5 shrink-0">
        <div className="hidden lg:flex">
          <LivePresencePill variant="topbar" />
        </div>
        {/* XP chip (Amber highlight) */}
        <div className="hidden md:flex min-h-9 items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--accent)] text-xs">
          <Zap size={14} strokeWidth={1.75} className="text-[var(--amber-soft-text)]" aria-hidden="true" />
          <span data-testid="navbar-total-xp" className="font-mono font-semibold tabular-nums text-[var(--amber-soft-text)]">
            {xp ?? '—'}
          </span>
          <span className="text-xs text-[var(--amber-soft-text)] font-medium hidden xl:inline">XP</span>
        </div>

        {/* Outlined New battle button */}
        <Link
          href="/arena/create"
          className="hidden xl:inline-flex min-h-11 items-center gap-1.5 px-3.5 rounded-xl border border-[var(--line-strong)] bg-transparent text-[var(--text)] text-xs font-semibold transition-colors hover:border-[var(--blue)] hover:bg-[var(--blue-soft)]"
        >
          <Swords size={16} strokeWidth={1.5} aria-hidden="true" />
          <span>New battle</span>
        </Link>

        <NotificationBell />

        <ModeSwitch compact />

        <ThemeToggle compact />

        {/* Profile Dropdown */}
        <div className="relative" ref={account}>
          <button
            ref={accountButton}
            type="button"
            aria-label="Account menu"
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 px-1.5 rounded-xl hover:bg-[var(--surface-3)] transition-colors"
            aria-expanded={isDropdownOpen}
          >
            <div
              className={
                tier !== 'free'
                  ? 'w-9 h-9 rounded-full p-[2px] flex items-center justify-center'
                  : 'w-8 h-8 rounded-full bg-[var(--blue-soft)] border border-[var(--line-strong)] flex items-center justify-center font-semibold text-xs text-[var(--blue)]'
              }
              style={tier !== 'free' ? { background: 'var(--gold-foil)' } : undefined}
            >
              <div
                className={
                  tier !== 'free'
                    ? 'w-full h-full rounded-full bg-[var(--surface)] flex items-center justify-center font-semibold text-xs text-[var(--gold)]'
                    : ''
                }
              >
                {studentDisplayName(profile)[0]}
              </div>
            </div>
            <div className="hidden lg:block text-left">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text)] leading-none">
                <span className="max-w-[7.5rem] truncate">{studentDisplayName(profile)}</span>
                {tier !== 'free' && (
                  <span
                    style={{ background: 'var(--gold-bg)', color: 'var(--gold)' }}
                    className="rounded-full px-1.5 py-0.5 text-xs font-bold leading-none"
                  >
                    LOCKD+
                  </span>
                )}
              </div>
              <div className="text-xs text-[var(--text-2)] leading-tight">
                Sem {profile.semester} · BBA
              </div>
            </div>
            <ChevronDown size={14} strokeWidth={1.5} className="text-[var(--text-2)] hidden lg:block" aria-hidden="true" />
          </button>

          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 max-h-[70dvh] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto bg-[var(--surface-2)] border border-[var(--line)] rounded-2xl shadow-xl py-2 z-50 text-sm text-[var(--text)]">
              <div className="px-3.5 py-2.5 border-b border-[var(--line)] mb-1.5">
                <div className="font-semibold text-sm text-[var(--text)] truncate">
                  {studentDisplayName(profile)}
                </div>
                <div className="text-xs text-[var(--text-2)] truncate">{profile.email}</div>
                <div className="mt-1.5 inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-[var(--success-soft)] text-[var(--success-text)] font-medium">
                  <ShieldCheck size={14} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                  Verified Student
                </div>
              </div>

              <Link
                href="/profile"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-3)] transition-colors"
              >
                <User size={18} strokeWidth={1.5} className="shrink-0 text-[var(--text-2)]" aria-hidden="true" />
                <span>My Profile &amp; Stats</span>
              </Link>
              <Link
                href="/premium"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[var(--blue)] hover:bg-[var(--surface-3)] transition-colors"
              >
                <Crown size={18} strokeWidth={1.5} className="shrink-0 text-[var(--blue)]" aria-hidden="true" />
                <span>Subscription Plans</span>
              </Link>
              <Link
                href="/my-subscription"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-3)] transition-colors"
              >
                <CreditCard size={18} strokeWidth={1.5} className="shrink-0 text-[var(--text-2)]" aria-hidden="true" />
                <span>My Subscription</span>
              </Link>
              <Link
                href="/settings"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-3)] transition-colors"
              >
                <Settings size={18} strokeWidth={1.5} className="shrink-0 text-[var(--text-2)]" aria-hidden="true" />
                <span>Account Settings</span>
              </Link>

              <div className="border-t border-[var(--line)] my-1.5" />

              <Link
                href={'/feedback?new=1&from=' + encodeURIComponent('/' + pathname.split('/')[1])}
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-3)] transition-colors"
              >
                <Flag size={18} strokeWidth={1.5} className="shrink-0 text-[var(--text-2)]" aria-hidden="true" />
                <span>Report a Problem</span>
              </Link>
              <Link
                href="/feedback"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium hover:bg-[var(--surface-3)] transition-colors"
              >
                <FileText size={18} strokeWidth={1.5} className="shrink-0 text-[var(--text-2)]" aria-hidden="true" />
                <span>My Reports</span>
              </Link>

              <div className="border-t border-[var(--line)] my-1.5" />

              <button
                type="button"
                onClick={handleLogout}
                className="mx-1.5 w-[calc(100%-0.75rem)] flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[var(--danger-text)] hover:bg-[var(--surface-3)] transition-colors text-left"
              >
                <LogOut size={18} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
