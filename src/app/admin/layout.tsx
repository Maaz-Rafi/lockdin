import type { Metadata } from 'next';
import React from 'react';
import { AdminMobileNav } from '@/components/layout/AdminMobileNav';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { BrandMark } from '@/components/layout/BrandMark';
import { requireAdmin } from '@/lib/auth/admin';
import { AdminLogout } from '@/components/auth/AdminLogout';
import { AdminSemesterProvider, AdminSemesterSelector } from '@/components/admin/AdminSemesterContext';
import { BillReminders } from '@/components/admin/BillReminders';
import { ThemeToggle } from '@/components/theme/ThemeProvider';

export const metadata: Metadata = {
  title: 'Admin Console | LOCKD.IN',
  robots: { index: false, follow: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const access = await requireAdmin();
  return (
    <AdminSemesterProvider>
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex">
        {/* Dedicated Admin Sidebar */}
        <AdminSidebar />

        {/* Main Admin Content Column */}
        <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
          <header className="glass-bar min-h-16 flex-wrap gap-2 py-2 border-b border-[var(--line)] px-3 md:px-6 flex items-center justify-between sticky top-0 z-30">
            <div className="text-xs font-semibold text-[var(--accent-text)] flex items-center gap-2">
              <div className="md:hidden"><BrandMark size={32} /></div>
              <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
              <span>Administrator Security Session Active</span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-2)]">
              <AdminSemesterSelector />
              <ThemeToggle compact />
              <span>
                Signed in as <span className="text-[var(--text)] font-semibold">{access.email} ({access.method})</span>
              </span>
              <AdminLogout />
            </div>
          </header>

          <AdminMobileNav />
          <BillReminders />
          <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        </div>
      </div>
    </AdminSemesterProvider>
  );
}

