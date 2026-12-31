'use client';

import { useEffect, useState } from 'react';
import ClinicSidebar from './ClinicSidebar';
import type { AdminRole } from '@/lib/auth/types';

interface ClinicShellProps {
  children: React.ReactNode;
  name: string;
  role: AdminRole;
  bookingMode?: string;
  doctorPortalUrl?: string | null;
}

export default function ClinicShell({ children, name, role, bookingMode, doctorPortalUrl }: ClinicShellProps) {
  const [collapsed, setCollapsed] = useState(false);

  // On a phone the open menu covered most of the screen, so start it folded.
  useEffect(() => {
    if (window.matchMedia('(max-width: 767px)').matches) setCollapsed(true);
  }, []);

  return (
    // The clinic panel is Arabic, so the whole area runs right to left: the
    // menu sits on the right and the page reads from the right.
    <div dir="rtl" lang="ar" className="min-h-screen bg-canvas bg-[radial-gradient(ellipse_at_top,rgb(23_153_143/0.12),transparent_50%)]">
      <ClinicSidebar
        name={name}
        role={role}
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        bookingMode={bookingMode}
        doctorPortalUrl={doctorPortalUrl}
      />
      <main
        className={`transition-all duration-300 ${collapsed ? 'ms-16' : 'ms-64'}`}
      >
        <div className="p-6">{children}</div>
      </main>
    </div>
  );
}
