'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { MobileNav } from './MobileNav';
import { LaunchBanner } from '@/components/billing/LaunchBanner';

interface PageShellProps {
  children: React.ReactNode;
  workspace?: boolean;
}

export function PageShell({ children, workspace = false }: PageShellProps) {
  const pathname = usePathname();
  const [drawerPath, setDrawerPath] = useState<string>();
  const mobileMenuOpen = drawerPath === pathname;
  const setMobileMenuOpen = (open: boolean) => setDrawerPath(open ? pathname : undefined);
  return (
    <div className="min-h-screen bg-[#111218] text-[#F1F2F4] flex">
      {/* Desktop sidebar */}
      <Sidebar />

      {/* Main content column */}
      <div className="flex-1 flex flex-col min-w-0 pb-[calc(4rem+env(safe-area-inset-bottom))] lg:pb-0">
        <Navbar key={pathname} onMobileMenuOpen={() => setMobileMenuOpen(true)} />
        <LaunchBanner />
        <main className={workspace
          ? 'flex-1 min-h-0 w-full p-3 md:p-4'
          : 'flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto animate-in fade-in duration-300'}>
          {children}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <MobileNav drawerOpen={mobileMenuOpen} setDrawerOpen={setMobileMenuOpen} />
    </div>
  );
}

