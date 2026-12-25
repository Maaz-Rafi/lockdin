'use client';

import React from 'react';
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
  Users,
  Brain,
  Swords,
  Medal,
  Crown,
  Compass,
  Presentation,
  PanelLeftClose,
  PanelLeftOpen,
  BrainCircuit,
  PlayCircle,
} from 'lucide-react';
import { useMembershipTier } from '@/components/billing/MembershipIdentity';
import { useStudent } from '@/components/auth/StudentProvider';
import { useLayoutPreference } from './use-layout-preference';
import styles from './Sidebar.module.css';
import { DocumentLink } from './DocumentLink';
import { BrandMark } from './BrandMark';
import { cn } from '@/lib/utils';
import { APP_NAME } from '@/lib/constants';

export interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Learn',
    items: [
      { title: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { title: 'Subjects', href: '/subjects', icon: BookOpen },
      { title: 'The Vault', href: '/vault', icon: Archive },
      { title: 'Rescue Kit', href: '/rescue-kit', icon: LifeBuoy },
      { title: 'AI Study Companion', href: '/study-companion', icon: Sparkles },
      { title: 'Memory Lab', href: '/memory-lab', icon: BrainCircuit },
      { title: 'Watch It Instead', href: '/watch', icon: PlayCircle },
    ],
  },
  {
    label: 'Play',
    items: [
      { title: 'Quiz Arena', href: '/quiz', icon: Brain },
      { title: 'Battle Arena', href: '/arena', icon: Swords },
      { title: 'Leaderboard', href: '/leaderboard', icon: Medal },
    ],
  },
  {
    label: 'Together',
    items: [
      { title: 'Community', href: '/community', icon: Users },
      { title: 'Doubt Drop', href: '/doubts', icon: MessageCircleQuestion },
      { title: "Topper's Corner", href: '/toppers', icon: Trophy },
    ],
  },
];

export function Sidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useLayoutPreference(
    'lockdin.sidebar.v1',
    false,
    (value): value is boolean => typeof value === 'boolean',
  );
  const toggleSidebar = () => setCollapsed((previous) => !previous);
  const { tier } = useMembershipTier();
  const { effectiveMode, guideEnabled } = useStudent();
  const lockdActive = pathname === '/premium' || pathname === '/my-subscription';
  const showLockdUpgrade = tier === 'free';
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

  return (
    <aside
      data-testid="main-sidebar"
      data-collapsed={collapsed}
      className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} hidden md:flex flex-col bg-[var(--surface)] border-r border-[var(--line)] h-dvh sticky top-0 z-40 select-none`}
    >
      {/* Brand Header */}
      <div className={`${styles.brand} border-b border-[var(--line)]`}>
        <Link href="/dashboard" aria-label="LOCKD.IN dashboard" className="flex items-center gap-2.5 group">
          <BrandMark />
          {!collapsed && (
            <div className="min-w-0">
              <span className="font-display font-extrabold text-base tracking-tight text-[var(--text)] group-hover:text-[var(--accent-text)] transition-colors">
                {APP_NAME}
              </span>
              <div className="text-xs text-[var(--text-3)] font-medium truncate">
                TAPMI BBA &apos;26
              </div>
            </div>
          )}
        </Link>
        <button
          type="button"
          className={styles.toggle}
          onClick={toggleSidebar}
          aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'}
          aria-expanded={!collapsed}
          aria-controls="student-navigation"
          title={collapsed ? 'Expand navigation' : 'Collapse navigation'}
        >
          {collapsed ? (
            <PanelLeftOpen size={20} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={20} strokeWidth={1.5} aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Grouped Nav List */}
      <nav
        id="student-navigation"
        aria-label="Main navigation"
        className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
      >
        {groups.map((group) => {
          const isAmberHeading = group.label === 'Play' || group.label === 'Together';
          return (
          <div key={group.label} className="space-y-1">
            {!collapsed && (
              <div
                className={cn(
                  'px-3 pb-1 text-[11px] font-bold uppercase tracking-wider',
                  isAmberHeading ? 'text-[var(--accent)]' : 'text-[var(--text-3)]',
                )}
              >
                {group.label}
              </div>
            )}
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                pathname === item.href ||
                (item.href !== '/dashboard' && pathname.startsWith(item.href));

              return (
                <DocumentLink
                  key={item.href}
                  href={item.href}
                  aria-label={item.title}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-medium transition-colors group',
                    isActive
                      ? 'bg-[var(--accent-soft)] font-semibold text-[var(--amber-soft-text)]'
                      : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]',
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      size={20}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className={cn(
                        'shrink-0 transition-colors',
                        isActive ? 'text-[var(--accent-text)]' : 'text-[var(--text-2)] group-hover:text-[var(--text)]',
                      )}
                    />
                    {!collapsed && <span className="truncate">{item.title}</span>}
                  </div>
                  {collapsed && (
                    <span className={styles.tooltip} aria-hidden="true">
                      {item.title}
                    </span>
                  )}
                </DocumentLink>
              );
            })}
          </div>
          );
        })}
      </nav>

      {/* LOCKD+ entry for free-tier students */}
      {showLockdUpgrade && (
        <div className="px-3 pb-3">
          <DocumentLink
            href="/premium"
            aria-label="LOCKD+"
            aria-current={lockdActive ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 px-3 min-h-11 rounded-xl text-sm font-semibold transition-colors group',
              collapsed && 'justify-center px-0',
              lockdActive
                ? 'bg-[var(--accent-soft)] font-semibold text-[var(--amber-soft-text)]'
                : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]',
            )}
          >
            <Crown
              size={20}
              strokeWidth={1.5}
              aria-hidden="true"
              className={cn('shrink-0', lockdActive ? 'text-[var(--accent-text)]' : 'text-[var(--accent)]')}
            />
            {!collapsed && <span>LOCKD+</span>}
            {collapsed && (
              <span className={styles.tooltip} aria-hidden="true">
                LOCKD+
              </span>
            )}
          </DocumentLink>
        </div>
      )}
    </aside>
  );
}
