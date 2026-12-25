'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Calendar,
  BookOpen,
  Archive,
  Sparkles,
  Trophy,
  Brain,
  Swords,
  Users,
  FileText,
  Settings,
  ScrollText,
  ArrowLeft,
  Compass,
  Presentation,
  Wallet,
} from 'lucide-react';
import { BrandMark } from './BrandMark';
import { cn } from '@/lib/utils';

export const ADMIN_GROUPS = [
  {
    label: 'Content',
    items: [
      { title: 'Overview', href: '/admin', icon: LayoutDashboard },
      { title: 'Academic Semesters', href: '/admin/semesters', icon: Calendar },
      { title: 'Subjects & Chapters', href: '/admin/subjects', icon: BookOpen },
      { title: 'Exam Syllabus', href: '/admin/syllabus', icon: BookOpen },
      { title: 'Exam Calendar', href: '/admin/exams', icon: ScrollText },
      { title: 'Rescue Kit', href: '/admin/rescue-kit', icon: FileText },
      { title: 'Notes & Materials', href: '/admin/resources', icon: Archive },
      { title: "Topper's Advice", href: '/admin/toppers', icon: Trophy },
      { title: 'Notification Management', href: '/admin/content', icon: FileText },
    ],
  },
  {
    label: 'People',
    items: [
      { title: 'Student Access', href: '/admin/users', icon: Users },
      { title: 'Community Management', href: '/admin/community', icon: Users },
      { title: 'Student Feedback', href: '/admin/student-feedback', icon: FileText },
    ],
  },
  {
    label: 'Money',
    items: [
      { title: 'Memberships & Billing', href: '/admin/memberships', icon: FileText },
      { title: 'Bills & Balances', href: '/admin/bills', icon: Wallet },
    ],
  },
  {
    label: 'AI',
    items: [
      { title: 'AI Management', href: '/admin/ai-management', icon: Sparkles },
      { title: 'AI Study Companion', href: '/admin/study-companion', icon: Sparkles },
      { title: 'AI Tutor Lessons', href: '/admin/ai-tutor', icon: Presentation },
      { title: 'Guide Mode & Lockie', href: '/admin/guide', icon: Compass },
      { title: 'AI Questions Bank', href: '/admin/questions', icon: Brain },
      { title: 'Battle Room Controls', href: '/admin/battles', icon: Swords },
    ],
  },
  {
    label: 'System',
    items: [
      { title: 'System Settings', href: '/admin/settings', icon: Settings },
      { title: 'Audit Logs', href: '/admin/audit-logs', icon: ScrollText },
    ],
  },
];

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 shrink-0 bg-[var(--surface)] border-r border-[var(--line)] h-screen sticky top-0 hidden md:flex flex-col z-40 select-none">
      {/* Admin Header */}
      <div className="p-4 border-b border-[var(--line)]">
        <Link
          href="/dashboard"
          className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-[var(--text-2)] hover:text-[var(--accent-text)] transition-colors mb-2"
        >
          <ArrowLeft size={16} strokeWidth={1.5} />
          <span>Back to Student App</span>
        </Link>
        <div className="flex items-center gap-2.5">
          <BrandMark size={36} />
          <div>
            <div className="font-display font-bold text-sm text-[var(--text)] leading-tight">
              Admin Console
            </div>
            <div className="text-xs text-[var(--accent-text)] font-medium">Authoritative Mode</div>
          </div>
        </div>
      </div>

      {/* Grouped Nav List (14px text, 40px rows) */}
      <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto p-3 space-y-4">
        {ADMIN_GROUPS.map((group) => (
          <div key={group.label} className="space-y-0.5">
            <div className="px-3 pb-1 text-xs font-semibold text-[var(--text-3)]">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex min-h-10 items-center gap-2.5 px-3 rounded-xl text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-[var(--accent-soft)] font-semibold text-[var(--amber-soft-text)]'
                      : 'text-[var(--text-2)] hover:text-[var(--text)] hover:bg-[var(--surface-3)]',
                  )}
                >
                  <Icon
                    size={18}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className={cn('shrink-0', isActive ? 'text-[var(--accent-text)]' : 'text-[var(--text-2)]')}
                  />
                  <span className="truncate">{item.title}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
}
