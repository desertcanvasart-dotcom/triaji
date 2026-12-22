'use client';

import { useEffect, useState } from 'react';
import Sidebar from './Sidebar';
import type { AdminRole } from '@/lib/auth/types';

interface AdminShellProps {
  children: React.ReactNode;
  name: string;
  role: AdminRole;
}

export default function AdminShell({ children, name, role }: AdminShellProps) {
  const [collapsed, setCollapsed] = useState(false);

  // On a phone the open menu covered most of the screen, so start it folded.
  useEffect(() => {
    if (window.matchMedia('(max-width: 767px)').matches) setCollapsed(true);
  }, []);

  return (
    <div className="min-h-screen bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.12),transparent_50%)]">
      <Sidebar name={name} role={role} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      <main className={`transition-all duration-300 ${collapsed ? 'ms-16' : 'ms-64'}`}>
        <div className="p-4 sm:p-6">{children}</div>
      </main>
    </div>
  );
}
