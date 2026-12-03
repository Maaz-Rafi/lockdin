'use client';
import { studentDisplayName } from '@/lib/auth/display-name';
import { NotificationBell } from '@/components/updates/Inbox';
import { GlobalSearch } from './GlobalSearch';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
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
} from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';

interface NavbarProps {
  onMobileMenuOpen?: () => void;
}

export function Navbar({ onMobileMenuOpen }: NavbarProps) {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const { profile, xp } = useStudent();
  const pathname = usePathname();
  const account = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!isDropdownOpen) return;
    const outside = (event: PointerEvent) => { if (!account.current?.contains(event.target as Node)) setIsDropdownOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setIsDropdownOpen(false); accountButton.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [isDropdownOpen]);
  const [logoutError, setLogoutError] = useState(false);

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error();
      window.location.replace('/login');
    } catch { setLogoutError(true); }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-[#111218]/90 backdrop-blur-md border-b border-[#2A2C35] px-2 sm:px-4 lg:px-8 flex items-center justify-between gap-1">
      {logoutError && <p role="alert" className="text-xs text-[#FF826C]">Sign-out failed. Please retry.</p>}
      {/* Mobile brand & toggle */}
      <div className="flex shrink-0 items-center gap-1 sm:gap-3 lg:hidden">
        <button
          onClick={onMobileMenuOpen}
          aria-label="Open navigation menu"
          className="grid min-h-11 min-w-11 place-items-center rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-[#F1F2F4]"
        >
          <span className="sr-only">Toggle menu</span>
          <div className="w-5 h-4 flex flex-col justify-between">
            <span className="w-full h-0.5 bg-[#F1F2F4] rounded" />
            <span className="w-full h-0.5 bg-[#F1F2F4] rounded" />
            <span className="w-full h-0.5 bg-[#F1F2F4] rounded" />
          </div>
        </button>
        <Link href="/dashboard" className="flex items-center gap-2">
          <BrandMark size={32} />
          <span className="hidden min-[390px]:inline font-extrabold text-sm tracking-tight text-[#F1F2F4]">LOCKD.IN</span>
        </Link>
      </div>

      <GlobalSearch />

      {/* Right controls */}
      <div className="flex items-center gap-2 sm:gap-4">
        <ThemeToggle />
        {/* XP badge */}
        <div className="hidden min-[390px]:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-xs">
          <Zap className="w-3.5 h-3.5 text-[#B6F36A] fill-[#B6F36A]" />
          <span data-testid="navbar-total-xp" className="font-bold text-[#F1F2F4]">{xp ?? '--'}</span>
          <span className="text-[10px] text-[#9B9CAA] font-medium hidden sm:inline">XP</span>
        </div>

        {/* Quick Battle CTA */}
        <Link
          href="/arena/create"
          className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#B6F36A] hover:bg-[#B6F36A]/90 text-black text-xs font-bold transition-all shadow-[0_0_12px_rgba(182,243,106,0.2)]"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>New Battle</span>
        </Link>

        <NotificationBell/>

        {/* Profile Dropdown */}
        <div className="relative" ref={account}>
          <button
            ref={accountButton}
            aria-label="Account menu"
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex min-h-11 min-w-11 items-center justify-center gap-2 p-1 rounded-lg hover:bg-[#1D1F26] transition-colors"
            aria-expanded={isDropdownOpen}
          >
            <div className="w-8 h-8 rounded-full bg-[#A78BFA]/20 border border-[#A78BFA]/40 flex items-center justify-center font-bold text-xs text-[#A78BFA]">
              {studentDisplayName(profile)[0]}
            </div>
            <div className="hidden lg:block text-left">
              <div className="text-xs font-semibold text-[#F1F2F4] leading-none">
                {studentDisplayName(profile)}
              </div>
              <div className="text-[10px] text-[#9B9CAA] leading-tight">Sem 1 • BBA</div>
            </div>
            <ChevronDown className="w-3 h-3 text-[#9B9CAA] hidden lg:block" />
          </button>

          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 max-h-[70dvh] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto bg-[#1D1F26] border border-[#2A2C35] rounded-xl shadow-2xl py-2 z-50 text-xs text-[#F1F2F4]">
              <div className="px-3.5 py-2.5 border-b border-[#2A2C35] mb-1.5">
                <div className="font-bold text-[#F1F2F4] truncate">{studentDisplayName(profile)}</div>
                <div className="text-[11px] text-[#9B9CAA] truncate">{profile.email}</div>
                <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30 font-semibold">
                  <ShieldCheck className="w-3 h-3 shrink-0" />
                  Verified Student
                </div>
              </div>

              <Link
                href="/profile"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium hover:bg-[#252832] transition-colors"
              >
                <User className="w-4 h-4 shrink-0 text-[#9B9CAA]" />
                <span>My Profile & Stats</span>
              </Link>
              <Link
                href="/premium"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium text-[#B6F36A] hover:bg-[#252832] transition-colors"
              >
                <Crown className="w-4 h-4 shrink-0 text-[#B6F36A]" />
                <span>Subscription Plans</span>
              </Link>
              <Link
                href="/my-subscription"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium hover:bg-[#252832] transition-colors"
              >
                <CreditCard className="w-4 h-4 shrink-0 text-[#9B9CAA]" />
                <span>My Subscription</span>
              </Link>
              <Link
                href="/settings"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium hover:bg-[#252832] transition-colors"
              >
                <Settings className="w-4 h-4 shrink-0 text-[#9B9CAA]" />
                <span>Account Settings</span>
              </Link>

              <div className="border-t border-[#2A2C35] my-1.5" />

              <Link
                href={'/feedback?new=1&from=' + encodeURIComponent('/' + pathname.split('/')[1])}
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium hover:bg-[#252832] transition-colors"
              >
                <Flag className="w-4 h-4 shrink-0 text-[#9B9CAA]" />
                <span>Report a Problem</span>
              </Link>
              <Link
                href="/feedback"
                onClick={() => setIsDropdownOpen(false)}
                className="mx-1.5 flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium hover:bg-[#252832] transition-colors"
              >
                <FileText className="w-4 h-4 shrink-0 text-[#9B9CAA]" />
                <span>My Reports</span>
              </Link>

              <div className="border-t border-[#2A2C35] my-1.5" />

              <button
                onClick={handleLogout}
                className="mx-1.5 w-[calc(100%-0.75rem)] flex items-center gap-2.5 rounded-lg px-3 py-2 font-medium text-[#F87171] hover:bg-[#252832] transition-colors text-left"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

