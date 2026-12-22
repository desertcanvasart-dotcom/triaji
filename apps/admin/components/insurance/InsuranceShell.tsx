'use client';

import { useEffect, useState } from 'react';
import InsuranceSidebar from './InsuranceSidebar';
import TopBar from '../layout/TopBar';
import type { AdminRole } from '@/lib/auth/types';

interface InsuranceShellProps {
  children: React.ReactNode;
  name: string;
  role: AdminRole;
}

export default function InsuranceShell({ children, name, role }: InsuranceShellProps) {
  const [collapsed, setCollapsed] = useState(false);

  // On a phone the open menu covered most of the screen, so start it folded.
  useEffect(() => {
    if (window.matchMedia('(max-width: 767px)').matches) setCollapsed(true);
  }, []);

  return (
    <div className="min-h-screen bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.12),transparent_50%)]">
      <InsuranceSidebar
        role={role}
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
      />
      <TopBar name={name} role={role} sidebarCollapsed={collapsed} />
      <main
        className={`pt-14 transition-all duration-300 ${
          collapsed ? 'ml-16' : 'ml-60'
        }`}
      >
        <div className="p-4 sm:p-6">{children}</div>
      </main>
    </div>
  );
}
