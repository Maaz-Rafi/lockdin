'use client';

import React, { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { MobileNav } from './MobileNav';
import { LaunchBanner } from '@/components/billing/LaunchBanner';
import { SemesterRolloutNotice } from '@/components/updates/SemesterRolloutNotice';
import { FloatingLockieAssistant } from '@/components/guide/FloatingLockieAssistant';
import {
  MembershipIdentityProvider,
  UnlockOverlay,
  useMembershipTier,
} from '@/components/billing/MembershipIdentity';

interface PageShellProps {
  children: React.ReactNode;
  workspace?: boolean;
  /** One screen, edge to edge: the page itself never scrolls, its content does. */
  fill?: boolean;
  /** Scrolls normally, but the page draws right up to the edges. */
  bleed?: boolean;
  /** Only the frame, for while the page is on its way: no requests, no pop-ups. */
  placeholder?: boolean;
}

function PageShellInner({ children, workspace = false, fill = false, bleed = false, placeholder = false }: PageShellProps) {
  const pathname = usePathname();
  const [drawerPath, setDrawerPath] = useState<string>();
  const mobileMenuOpen = drawerPath === pathname;
  const setMobileMenuOpen = (open: boolean) => setDrawerPath(open ? pathname : undefined);
  const { tier } = useMembershipTier();

  return (
    <div data-tier={tier} className={`${fill ? 'h-dvh overflow-hidden' : 'min-h-screen'} bg-[var(--bg)] text-[var(--text)] flex`}>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-[var(--accent)] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-[var(--on-accent)]"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <Sidebar />

      {/* Main content column */}
      <div className="flex-1 flex flex-col min-w-0 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        <Navbar key={pathname} onMobileMenuOpen={() => setMobileMenuOpen(true)} />
        {!placeholder && <SemesterRolloutNotice />}
        {!placeholder && <LaunchBanner />}
        <main
          id="main-content"
          className={
            fill
              ? 'flex min-h-0 flex-1 flex-col'
              : bleed
              ? 'min-w-0 flex-1'
              : workspace
              ? 'flex-1 min-h-0 w-full p-3 md:p-4'
              : 'flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto'
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <MobileNav drawerOpen={mobileMenuOpen} setDrawerOpen={setMobileMenuOpen} />
      {!placeholder && <FloatingLockieAssistant />}
      {!placeholder && <UnlockOverlay />}
    </div>
  );
}

export function PageShell(props: PageShellProps) {
  if (props.placeholder) return <PageShellInner {...props} />;
  return (
    <MembershipIdentityProvider>
      <PageShellInner {...props} />
    </MembershipIdentityProvider>
  );
}
