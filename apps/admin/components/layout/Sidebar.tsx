'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AdminRole } from '@/lib/auth/types';
import { getRoleBadge, isPlatformAdmin, isIcuHospitalRole } from '@/lib/auth/types';
import { getSupabaseBrowser } from '@/lib/supabase/browser';

interface SidebarProps {
  name: string;
  role: AdminRole;
  collapsed: boolean;
  onToggle: () => void;
}

interface NavItem {
  label: string;
  href: string;
  icon: string;
  platformOnly?: boolean;
  /** Hospital-only pages: the hospital roles that see it (platform admins always do). */
  icuRoles?: AdminRole[];
  /** Menu group heading; none for the dashboard at the top. */
  group?: NavGroup;
}

type NavGroup = 'Daily work' | 'ICU' | 'Facilities & people' | 'Medical content';
const GROUP_ORDER: Array<NavGroup | undefined> = [
  undefined,
  'Daily work',
  'ICU',
  'Facilities & people',
  'Medical content',
];

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: '🏥' },
  { label: 'Doctors', href: '/doctors', icon: '👨‍⚕️', group: 'Daily work' },
  { label: 'Bookings', href: '/bookings', icon: '📅', group: 'Daily work' },
  { label: 'Patient Chats', href: '/chats', icon: '💬', group: 'Daily work', icuRoles: ['tenant_admin', 'tenant_manager'] },
  { label: 'Phone Calls', href: '/calls', icon: '📞', group: 'Daily work' },
  { label: 'Widget Analytics', href: '/analytics', icon: '📊', group: 'Daily work' },
  { label: 'Widget & Embed', href: '/widget', icon: '⚙️', group: 'Daily work' },
  { label: 'ICU Setup', href: '/icu/setup', icon: '🏥', group: 'ICU', icuRoles: ['tenant_admin'] },
  { label: 'ICU Beds', href: '/icu/beds', icon: '🛏️', group: 'ICU', icuRoles: ['tenant_admin', 'tenant_manager', 'icu_coordinator'] },
  { label: 'Transfers', href: '/icu/transfers', icon: '🚑', group: 'ICU', icuRoles: ['tenant_admin', 'tenant_manager', 'icu_coordinator'] },
  { label: 'Tenants', href: '/tenants', icon: '🏢', platformOnly: true, group: 'Facilities & people' },
  { label: 'Provider Approvals', href: '/provider-approvals', icon: '✅', platformOnly: true, group: 'Facilities & people' },
  { label: 'Doctor Verification', href: '/doctor-verification', icon: '🩺', platformOnly: true, group: 'Facilities & people' },
  { label: 'Users', href: '/users', icon: '👥', platformOnly: true, group: 'Facilities & people' },
  { label: 'Knowledge Base', href: '/knowledge-base', icon: '📚', platformOnly: true, group: 'Medical content' },
  { label: 'Emergency Rules', href: '/emergency-rules', icon: '🚨', platformOnly: true, group: 'Medical content' },
  { label: 'Clinical Documents', href: '/clinical-documents', icon: '📄', platformOnly: true, group: 'Medical content' },
];

function canSee(item: NavItem, role: AdminRole): boolean {
  if (isPlatformAdmin(role)) return true;
  if (item.platformOnly) return false;
  if (item.icuRoles) return isIcuHospitalRole(role) && item.icuRoles.includes(role);
  return true;
}

export default function Sidebar({ name, role, collapsed, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const items = NAV_ITEMS.filter((item) => canSee(item, role));

  async function handleSignOut() {
    setSigningOut(true);
    await getSupabaseBrowser().auth.signOut();
    // Clear the httpOnly session cookies server-side (JS can't clear httpOnly).
    await fetch('/api/admin/auth/session', { method: 'DELETE' });
    router.push('/login');
  }

  // The clinic panel's and doctor portal's menu, left to right: a white panel,
  // the brand card with who is signed in, soft teal icon tiles, sign out below.
  return (
    <aside
      className={`fixed top-0 start-0 z-40 flex h-screen flex-col border-e border-gray-100 bg-white shadow-[0_0_32px_-12px_rgb(13_59_58/0.18)] transition-all duration-300 ${
        collapsed ? 'w-16' : 'w-64'
      }`}
    >
      {collapsed ? (
        <button
          type="button"
          onClick={onToggle}
          className="m-2 flex h-12 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-glow"
          aria-label="Expand menu"
          title="Expand menu"
        >
          →
        </button>
      ) : (
        <div className="relative m-3 shrink-0 overflow-hidden rounded-2xl bg-brand-gradient p-5 text-white shadow-glow">
          <div aria-hidden className="pointer-events-none absolute -top-10 end-[-2.5rem] h-28 w-28 rounded-full bg-white/10" />
          <div className="relative">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold text-white/85">DoctorTrio Admin</p>
              <button
                type="button"
                onClick={onToggle}
                className="-mt-1 rounded-md px-1 text-white/85 hover:bg-white/15 hover:text-white"
                aria-label="Collapse menu"
                title="Collapse menu"
              >
                ←
              </button>
            </div>
            <Link
              href="/account"
              className="mt-1 block text-lg font-bold text-white hover:underline"
              title="My account — set the mobile your password-reset codes go to"
            >
              {name}
            </Link>
            <span className="mt-2 inline-flex items-center rounded-full bg-white/20 px-2 py-0.5 text-xs font-medium text-white">
              {getRoleBadge(role).label}
            </span>
          </div>
        </div>
      )}

      <nav className={`flex-1 overflow-y-auto pb-4 pt-1 ${collapsed ? 'px-2' : 'px-3'}`}>
        {GROUP_ORDER.map((group, gi) => {
          const groupItems = items.filter((item) => item.group === group);
          if (groupItems.length === 0) return null;
          return (
            <div key={group ?? 'top'} className={gi === 0 ? 'space-y-0.5' : 'mt-3 space-y-0.5'}>
              {group &&
                (collapsed ? (
                  <div aria-hidden className="mx-2 mb-2 border-t border-gray-100" />
                ) : (
                  <p className="px-3 pb-1 text-xs font-semibold text-gray-500">{group}</p>
                ))}
              {groupItems.map((item) => {
                const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`group flex items-center gap-3 rounded-xl py-2 text-sm font-medium transition-all duration-150 ${
                      collapsed ? 'justify-center px-0' : 'px-3'
                    } ${
                      isActive
                        ? 'bg-teal-50 text-teal-900 shadow-card ring-1 ring-teal-100'
                        : 'text-gray-700 hover:bg-gray-50 hover:text-ink'
                    }`}
                    title={collapsed ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <span
                      aria-hidden
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-base text-teal-700 transition-transform group-hover:scale-105 ${
                        isActive ? 'shadow-sm ring-2 ring-white' : 'opacity-90'
                      }`}
                    >
                      {item.icon}
                    </span>
                    {!collapsed && <span className="flex-1">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className={`border-t border-gray-100 ${collapsed ? 'p-2' : 'p-4'}`}>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-rose-50 px-3 py-2.5 text-sm font-medium text-rose-700 transition-colors hover:bg-rose-100 disabled:opacity-50"
          title="Sign out"
        >
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
          {!collapsed && <span>Sign out</span>}
        </button>
      </div>
    </aside>
  );
}
