'use client';

import React from 'react';
import Link from 'next/link';
import { DocumentLink } from './DocumentLink';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  Swords,
  Brain,
  Menu,
  X,
  Archive,
  Sparkles,
  LifeBuoy,
  Trophy,
  MessageCircleQuestion,
  Medal,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export function MobileNav({ drawerOpen, setDrawerOpen }: { drawerOpen: boolean; setDrawerOpen: (open: boolean) => void }) {
  const pathname = usePathname();

  const mainTabs = [
    { title: 'Home', href: '/dashboard', icon: LayoutDashboard },
    { title: 'Subjects', href: '/subjects', icon: BookOpen },
    { title: 'Battle', href: '/arena', icon: Swords, badge: 'LIVE' },
    { title: 'Quiz', href: '/quiz', icon: Brain },
  ];

  const drawerLinks = [
    { title: 'The Vault (Notes & Papers)', href: '/vault', icon: Archive },
    { title: 'AI Study Companion', href: '/study-companion', icon: Sparkles },
    { title: 'Rescue Kit', href: '/rescue-kit', icon: LifeBuoy },
    { title: "Topper's Corner", href: '/toppers', icon: Trophy },
    { title: 'Community', href: '/community', icon: MessageCircleQuestion },
    { title: 'Doubt Drop', href: '/doubts', icon: MessageCircleQuestion },
    { title: 'Leaderboard', href: '/leaderboard', icon: Medal },
    { title: 'Admin Control Center', href: '/admin', icon: ShieldAlert, color: '#A78BFA' },
  ];

  return (
    <>
      {/* Slide-over menu for "More" */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Student navigation" onKeyDown={event => { if (event.key === 'Escape') setDrawerOpen(false); }}>
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="fixed bottom-0 left-0 right-0 max-h-[80vh] bg-[#1D1F26] border-t border-[#2A2C35] rounded-t-2xl p-5 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-[#2A2C35]">
              <span className="font-extrabold text-sm text-[#F1F2F4]">All Study Hubs</span>
              <button
                autoFocus aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
                className="p-1 rounded-lg bg-[#111218] text-[#9B9CAA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-4">
              {drawerLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <DocumentLink
                    key={link.href}
                    href={link.href}
                    onClick={() => setDrawerOpen(false)}
                    className="flex flex-col gap-1.5 p-3 rounded-xl bg-[#111218] border border-[#2A2C35] hover:border-[#B6F36A] transition-all"
                  >
                    <Icon className="w-5 h-5" style={{ color: link.color || '#B6F36A' }} />
                    <span className="text-xs font-semibold text-[#F1F2F4]">{link.title}</span>
                  </DocumentLink>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Persistent Bottom Tab Bar */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#111218]/95 backdrop-blur-lg border-t border-[#2A2C35] px-2 py-1.5 flex items-center justify-around safe-area-bottom">
        {mainTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = pathname === tab.href || (tab.href !== '/dashboard' && pathname.startsWith(tab.href));

          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                'flex flex-col items-center justify-center py-1 px-3 rounded-lg text-[10px] font-medium transition-colors relative',
                isActive ? 'text-[#B6F36A]' : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
              )}
            >
              <div className="relative">
                <Icon className="w-5 h-5 mb-0.5" />
                {tab.badge && (
                  <span className="absolute -top-1 -right-2.5 w-2 h-2 rounded-full bg-[#B6F36A] animate-ping" />
                )}
              </div>
              <span>{tab.title}</span>
            </Link>
          );
        })}

        {/* More toggle */}
        <button
          onClick={() => setDrawerOpen(true)}
          className={cn(
            'flex flex-col items-center justify-center py-1 px-3 rounded-lg text-[10px] font-medium transition-colors',
            drawerOpen ? 'text-[#B6F36A]' : 'text-[#9B9CAA] hover:text-[#F1F2F4]'
          )}
        >
          <Menu className="w-5 h-5 mb-0.5" />
          <span>More</span>
        </button>
      </nav>
    </>
  );
}

