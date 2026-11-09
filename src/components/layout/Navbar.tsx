'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  Search,
  Sparkles,
  Zap,
  User,
  LogOut,
  Settings,
  ShieldCheck,
  ChevronDown,
} from 'lucide-react';
import { useStudent } from '@/components/auth/StudentProvider';
import { usePracticeXp } from '@/lib/use-practice-xp';

interface NavbarProps {
  onMobileMenuOpen?: () => void;
}

export function Navbar({ onMobileMenuOpen }: NavbarProps) {
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const { profile } = useStudent();
  const [logoutError, setLogoutError] = useState(false);
  const totalXp = usePracticeXp();

  const handleLogout = async () => {
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error();
      window.location.replace('/login');
    } catch { setLogoutError(true); }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-[#111218]/90 backdrop-blur-md border-b border-[#2A2C35] px-4 lg:px-8 flex items-center justify-between">
      {logoutError && <p role="alert" className="text-xs text-[#FF826C]">Sign-out failed. Please retry.</p>}
      {/* Mobile brand & toggle */}
      <div className="flex items-center gap-3 lg:hidden">
        <button
          onClick={onMobileMenuOpen}
          aria-label="Open navigation menu"
          className="p-2 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-[#F1F2F4]"
        >
          <span className="sr-only">Toggle menu</span>
          <div className="w-5 h-4 flex flex-col justify-between">
            <span className="w-full h-0.5 bg-[#F1F2F4] rounded" />
            <span className="w-full h-0.5 bg-[#F1F2F4] rounded" />
            <span className="w-full h-0.5 bg-[#F1F2F4] rounded" />
          </div>
        </button>
        <Link href="/dashboard" className="flex items-center gap-2">
          <div className="w-7 h-7 rounded bg-[#B6F36A] flex items-center justify-center font-black text-black text-xs">
            L
          </div>
          <span className="font-extrabold text-sm tracking-tight text-[#F1F2F4]">LOCKD.IN</span>
        </Link>
      </div>

      {/* Global quick search bar */}
      <div className="hidden sm:flex items-center flex-1 max-w-md mx-4">
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#9B9CAA]" />
          <input
            type="text"
            placeholder="Search notes, formulas, prompts, or questions (Ctrl + K)..."
            className="w-full bg-[#1D1F26] border border-[#2A2C35] focus:border-[#B6F36A] rounded-lg pl-9 pr-4 py-1.5 text-xs text-[#F1F2F4] placeholder-[#9B9CAA] focus:outline-none transition-colors"
          />
        </div>
      </div>

      {/* Right controls */}
      <div className="flex items-center gap-2 sm:gap-4">
        {/* XP pill */}
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#1D1F26] border border-[#2A2C35] text-xs">
          <Zap className="w-3.5 h-3.5 text-[#B6F36A] fill-[#B6F36A]" />
          <span data-testid="navbar-total-xp" className="font-bold text-[#F1F2F4]">{totalXp}</span>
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

        {/* Notification Bell */}
        <button
          aria-label="View announcements"
          className="p-2 rounded-lg bg-[#1D1F26] border border-[#2A2C35] text-[#9B9CAA] hover:text-[#F1F2F4] transition-colors relative"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF826C] animate-ping" />
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#FF826C]" />
        </button>

        {/* Profile Dropdown */}
        <div className="relative">
          <button
            onClick={() => setIsDropdownOpen(!isDropdownOpen)}
            className="flex items-center gap-2 p-1 rounded-lg hover:bg-[#1D1F26] transition-colors"
            aria-expanded={isDropdownOpen}
          >
            <div className="w-8 h-8 rounded-full bg-[#A78BFA]/20 border border-[#A78BFA]/40 flex items-center justify-center font-bold text-xs text-[#A78BFA]">
              {profile.nickname ? profile.nickname[0] : 'S'}
            </div>
            <div className="hidden lg:block text-left">
              <div className="text-xs font-semibold text-[#F1F2F4] leading-none">
                {profile.nickname || profile.full_name || profile.email}
              </div>
              <div className="text-[10px] text-[#9B9CAA] leading-tight">Sem 1 • BBA</div>
            </div>
            <ChevronDown className="w-3 h-3 text-[#9B9CAA] hidden lg:block" />
          </button>

          {isDropdownOpen && (
            <div className="absolute right-0 mt-2 w-52 bg-[#1D1F26] border border-[#2A2C35] rounded-xl shadow-2xl py-2 z-50 text-xs text-[#F1F2F4]">
              <div className="px-3 py-2 border-b border-[#2A2C35]">
                <div className="font-bold text-[#F1F2F4]">{profile.full_name}</div>
                <div className="text-[11px] text-[#9B9CAA] truncate">{profile.email}</div>
                <div className="mt-1 inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-[#4ADE80]/15 text-[#4ADE80] border border-[#4ADE80]/30 font-semibold">
                  <ShieldCheck className="w-3 h-3" />
                  Verified Student
                </div>
              </div>

              <Link
                href="/profile"
                onClick={() => setIsDropdownOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 hover:bg-[#252832] transition-colors"
              >
                <User className="w-4 h-4 text-[#9B9CAA]" />
                <span>My Profile & Stats</span>
              </Link>
              <Link
                href="/settings"
                onClick={() => setIsDropdownOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 hover:bg-[#252832] transition-colors"
              >
                <Settings className="w-4 h-4 text-[#9B9CAA]" />
                <span>Account Settings</span>
              </Link>
              <Link
                href="/admin"
                onClick={() => setIsDropdownOpen(false)}
                className="flex items-center gap-2.5 px-3 py-2 hover:bg-[#252832] text-[#A78BFA] transition-colors"
              >
                <ShieldCheck className="w-4 h-4 text-[#A78BFA]" />
                <span>Admin Console</span>
              </Link>

              <div className="border-t border-[#2A2C35] my-1" />

              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3 py-2 text-[#F87171] hover:bg-[#252832] transition-colors text-left"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

