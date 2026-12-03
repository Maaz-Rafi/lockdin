import type { Metadata } from 'next';
import React from 'react';
import { AdminMobileNav } from '@/components/layout/AdminMobileNav';
import { AdminSidebar } from '@/components/layout/AdminSidebar';
import { BrandMark } from '@/components/layout/BrandMark';
import { requireAdmin } from '@/lib/auth/admin';
import { AdminLogout } from '@/components/auth/AdminLogout';
import { ThemeToggle } from '@/components/layout/ThemeToggle';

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
    <div className="min-h-screen bg-[#111218] text-[#F1F2F4] flex">
      {/* Dedicated Admin Sidebar */}
      <AdminSidebar />

      {/* Main Admin Content Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <header className="min-h-14 flex-wrap gap-2 py-2 border-b border-[#2A2C35] bg-[#111218]/90 backdrop-blur-md px-3 md:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="text-xs font-bold text-[#A78BFA] flex items-center gap-2">
            <div className="md:hidden"><BrandMark size={32} /></div>
            <span className="w-2 h-2 rounded-sm bg-[#A78BFA]" />
            <span>Administrator Security Session Active</span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[#9B9CAA]">
            <ThemeToggle />
            <div>
              Signed in as <span className="text-[#F1F2F4] font-semibold">{access.email} ({access.method})</span>
              <AdminLogout />
            </div>
          </div>
        </header>

        <AdminMobileNav />
        <main className="flex-1 p-3 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

