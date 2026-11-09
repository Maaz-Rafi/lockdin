'use client';

import React from 'react';
import { useLayoutPreference } from './use-layout-preference';
import styles from './Sidebar.module.css';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  Archive,
  Sparkles,
  LifeBuoy,
  Trophy,
  MessageCircleQuestion,
  Brain,
  Swords,
  Medal,
  Download,
  ShieldAlert,
  ChevronRight,
  Flame,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { APP_NAME } from '@/lib/constants';

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
  highlight?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { title: 'Subjects', href: '/subjects', icon: BookOpen },
  { title: 'The Vault', href: '/vault', icon: Archive },
  { title: 'AI Study Companion', href: '/study-companion', icon: Sparkles },
  { title: 'Rescue Kit', href: '/rescue-kit', icon: LifeBuoy, highlight: true },
  { title: "Topper's Corner", href: '/toppers', icon: Trophy },
  { title: 'Doubt Drop', href: '/doubts', icon: MessageCircleQuestion },
  { title: 'Quiz Arena', href: '/quiz', icon: Brain },
  { title: 'Battle Arena', href: '/arena', icon: Swords, badge: 'LIVE', highlight: true },
  { title: 'Leaderboard', href: '/leaderboard', icon: Medal },
  { title: 'Offline Packs', href: '/offline-packs', icon: Download },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useLayoutPreference('lockdin.sidebar.v1', false, (value): value is boolean => typeof value === 'boolean');
  const toggleSidebar = () => setCollapsed(previous => !previous);

  return (
    <aside data-testid="main-sidebar" data-collapsed={collapsed} className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} hidden lg:flex flex-col bg-[#111218] border-r border-[#2A2C35] h-dvh sticky top-0 z-40 select-none`}>
      {/* Brand Header */}
      <div className={`${styles.brand} border-b border-[#2A2C35]`}>
        <Link href="/dashboard" aria-label="LOCKD.IN dashboard" className="flex items-center gap-2.5 group">
          <div className="w-8 h-8 rounded-lg bg-[#B6F36A] flex items-center justify-center font-black text-black text-sm tracking-wider group-hover:shadow-[0_0_15px_rgba(182,243,106,0.4)] transition-all">
            L
          </div>
          {!collapsed && <div>
            <span className="font-extrabold text-base tracking-tight text-[#F1F2F4] group-hover:text-[#B6F36A] transition-colors">
              {APP_NAME}
            </span>
            <div className="text-[10px] text-[#9B9CAA] uppercase tracking-widest font-semibold flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#B6F36A] animate-pulse" />
              TAPMI BBA &apos;26
            </div>
          </div>}
        </Link>
        <button className={styles.toggle} onClick={toggleSidebar} aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'} aria-expanded={!collapsed} aria-controls="student-navigation" title={collapsed ? 'Expand navigation' : 'Collapse navigation'}>
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      {/* Nav list */}
      <nav id="student-navigation" aria-label="Main navigation" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        <div hidden={collapsed} className="px-3 pb-2 text-[10px] font-bold text-[#9B9CAA] uppercase tracking-wider">
          Study Zone
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-label={item.title}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium transition-all group',
                isActive
                  ? 'bg-[#1D1F26] text-[#B6F36A] shadow-sm border border-[#2A2C35]'
                  : 'text-[#9B9CAA] hover:text-[#F1F2F4] hover:bg-[#1D1F26]/60'
              )}
            >
              <div className="flex items-center gap-3">
                <Icon
                  className={cn(
                    'w-4 h-4 transition-colors',
                    isActive ? 'text-[#B6F36A]' : 'text-[#9B9CAA] group-hover:text-[#F1F2F4]'
                  )}
                />
                {!collapsed && <span>{item.title}</span>}
              </div>

              {collapsed && <span className={styles.tooltip} aria-hidden="true">{item.title}</span>}
              {!collapsed && item.badge && (
                <span className="text-[10px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded bg-[#B6F36A]/15 text-[#B6F36A] border border-[#B6F36A]/30">
                  {item.badge}
                </span>
              )}

              {!collapsed && item.highlight && !item.badge && (
                <Flame className="w-3.5 h-3.5 text-[#FF826C] opacity-70 group-hover:opacity-100 transition-opacity" />
              )}
            </Link>
          );
        })}

        {/* Admin Link shortcut */}
        <div className="pt-4 border-t border-[#2A2C35] mt-4">
          <Link
            href="/admin"
            aria-label="Admin Control Center"
            className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-[#A78BFA] hover:bg-[#1D1F26] transition-colors"
          >
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-3.5 h-3.5" />
              {!collapsed && <span>Admin Control Center</span>}
            </div>
            {collapsed ? <span className={styles.tooltip} aria-hidden="true">Admin Control Center</span> : <ChevronRight className="w-3 h-3 text-[#A78BFA]" />}
          </Link>
        </div>
      </nav>

      {/* Streak / Lock-in Status Footer */}
      <div hidden={collapsed} className="p-3 m-3 rounded-xl bg-[#1D1F26] border border-[#2A2C35]">
        <div className="flex items-center justify-between text-xs mb-1">
          <span className="text-[#9B9CAA] font-medium">Daily Focus</span>
          <span className="text-[#B6F36A] font-bold">LOCKED IN</span>
        </div>
        <div className="w-full h-1.5 bg-[#111218] rounded-full overflow-hidden">
          <div className="h-full bg-[#B6F36A] rounded-full w-3/4" />
        </div>
        <div className="flex justify-between items-center mt-2 text-[10px] text-[#9B9CAA]">
          <span>Sem 1 Survival</span>
          <span className="text-[#F1F2F4]">75% complete</span>
        </div>
      </div>
    </aside>
  );
}

